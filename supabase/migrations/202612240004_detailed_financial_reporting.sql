-- Detailed financial reporting: principal, interest, expenses, cash and PAR.
-- Legacy loan_repayment rows are treated as principal reductions because their
-- historical principal/interest split was not recorded. New repayments are split.
begin;

alter table public.rabai_ledger_entries
  drop constraint if exists rabai_ledger_entries_entry_type_check;
alter table public.rabai_ledger_entries
  add constraint rabai_ledger_entries_entry_type_check
  check (entry_type in (
    'contribution','withdrawal','loan_disbursement','loan_repayment',
    'loan_principal_repayment','loan_interest_income','expense',
    'adjustment','reversal'
  ));

create or replace function public.rabai_post_loan_repayment(
  p_loan_id uuid,
  p_amount numeric,
  p_method text default 'other',
  p_reference text default null
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan public.rabai_loans%rowtype;
  v_paid_principal numeric(14,2);
  v_paid_interest numeric(14,2);
  v_interest_due numeric(14,2);
  v_principal_due numeric(14,2);
  v_interest_part numeric(14,2);
  v_principal_part numeric(14,2);
  v_remaining numeric(14,2);
  v_ref text := nullif(trim(p_reference),'');
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a repayment greater than zero'; end if;
  if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid payment method'; end if;

  select * into v_loan from public.rabai_loans
   where id=p_loan_id and status='active' and not is_demo for update;
  if not found then raise exception 'Select an active live loan'; end if;
  if v_loan.interest_method <> 'flat' then
    raise exception 'Only flat-rate loans are supported by this repayment allocation';
  end if;

  select
    coalesce(sum(amount) filter (where entry_type in ('loan_principal_repayment','loan_repayment')),0),
    coalesce(sum(amount) filter (where entry_type='loan_interest_income'),0)
    into v_paid_principal,v_paid_interest
  from public.rabai_ledger_entries
  where loan_id=p_loan_id and direction='credit' and not is_demo;

  v_interest_due := greatest(round(v_loan.principal*v_loan.interest_rate/100,2)-v_paid_interest,0);
  v_principal_due := greatest(v_loan.principal-v_paid_principal,0);
  if p_amount > v_interest_due+v_principal_due then
    raise exception 'Repayment exceeds outstanding balance of KSh %',v_interest_due+v_principal_due;
  end if;

  -- Interest-first allocation makes recognised interest explicit and auditable.
  v_interest_part := least(p_amount,v_interest_due);
  v_principal_part := p_amount-v_interest_part;

  if v_interest_part > 0 then
    insert into public.rabai_ledger_entries
      (entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
    values
      ('INT-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
       v_loan.member_id,v_loan.id,'loan_interest_income','credit',v_interest_part,
       p_method,v_ref,'Interest portion of loan repayment',auth.uid(),false);
  end if;
  if v_principal_part > 0 then
    insert into public.rabai_ledger_entries
      (entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
    values
      ('PRN-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
       v_loan.member_id,v_loan.id,'loan_principal_repayment','credit',v_principal_part,
       p_method,case when v_interest_part=0 then v_ref else null end,
       'Principal portion of loan repayment',auth.uid(),false);
  end if;

  v_remaining := greatest(v_interest_due+v_principal_due-p_amount,0);
  if v_remaining=0 then
    update public.rabai_loans set status='cleared' where id=p_loan_id;
  end if;
  return v_remaining;
end;
$$;

create or replace view public.rabai_financial_summary
with (security_invoker = true)
as
with ledger as (
  select
    coalesce(sum(amount) filter (where entry_type='contribution' and direction='credit'),0) as contributions,
    coalesce(sum(amount) filter (where entry_type='withdrawal' and direction='debit'),0) as withdrawals,
    coalesce(sum(amount) filter (where entry_type in ('loan_repayment','loan_principal_repayment','loan_interest_income') and direction='credit'),0) as repayments,
    coalesce(sum(amount) filter (where entry_type='loan_disbursement' and direction='debit'),0) as disbursements,
    coalesce(sum(amount) filter (where entry_type='loan_interest_income' and direction='credit'),0) as interest_collected,
    coalesce(sum(amount) filter (where entry_type='expense' and direction='debit'),0) as expenses,
    count(*) as ledger_entries
  from public.rabai_ledger_entries where not is_demo
),
loan_calc as (
  select l.id,l.status,l.due_on,l.principal,l.interest_rate,
    greatest(l.principal-coalesce(sum(e.amount) filter
      (where e.entry_type in ('loan_principal_repayment','loan_repayment') and e.direction='credit'),0),0) as principal_outstanding,
    greatest(round(l.principal*l.interest_rate/100,2)-coalesce(sum(e.amount) filter
      (where e.entry_type='loan_interest_income' and e.direction='credit'),0),0) as interest_expected
  from public.rabai_loans l
  left join public.rabai_ledger_entries e on e.loan_id=l.id and not e.is_demo
  where not l.is_demo and l.status in ('active','cleared','written_off')
  group by l.id
),
portfolio as (
  select
    count(*) filter (where status='active') as active_loans,
    count(*) filter (where status='application') as pending_applications,
    count(*) filter (where status='approved') as approved_loans,
    coalesce(sum(principal_outstanding) filter (where status='active'),0) as loan_portfolio,
    coalesce(sum(interest_expected) filter (where status='active'),0) as expected_interest,
    coalesce(sum(principal_outstanding) filter (where status='active' and due_on<current_date),0) as par
  from loan_calc
)
select
  ledger.contributions as total_contributions,
  ledger.withdrawals as total_withdrawals,
  ledger.repayments as total_repayments,
  ledger.disbursements as total_disbursements,
  ledger.interest_collected,
  ledger.expenses,
  (ledger.contributions-ledger.withdrawals) as total_savings,
  (ledger.contributions+ledger.repayments-ledger.withdrawals-ledger.disbursements-ledger.expenses) as cash_available_movement,
  (ledger.interest_collected-ledger.expenses) as net_surplus,
  ledger.ledger_entries,
  portfolio.active_loans,
  portfolio.pending_applications,
  portfolio.approved_loans,
  portfolio.loan_portfolio,
  portfolio.expected_interest,
  portfolio.par
from ledger cross join portfolio;

grant select on public.rabai_financial_summary to authenticated;
revoke all on function public.rabai_post_loan_repayment(uuid,numeric,text,text) from public,anon;
grant execute on function public.rabai_post_loan_repayment(uuid,numeric,text,text) to authenticated;
commit;
