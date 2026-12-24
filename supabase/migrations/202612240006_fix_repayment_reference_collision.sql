-- Fix repayment reference handling and route any excess above settlement into member savings.
-- The repayment, loan clearance and savings credit are one atomic database transaction.
begin;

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
  v_loan_payment numeric(14,2);
  v_savings_excess numeric(14,2);
  v_remaining numeric(14,2);
  v_ref text := nullif(trim(p_reference),'');
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a repayment greater than zero'; end if;
  if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid payment method'; end if;

  select * into v_loan
  from public.rabai_loans
  where id=p_loan_id and status='active' and not is_demo
  for update;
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
  v_loan_payment := least(p_amount,v_interest_due+v_principal_due);
  v_savings_excess := greatest(p_amount-(v_interest_due+v_principal_due),0);

  -- Apply only the amount actually owed to this loan, interest first.
  v_interest_part := least(v_loan_payment,v_interest_due);
  v_principal_part := v_loan_payment-v_interest_part;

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

  v_remaining := greatest(v_interest_due+v_principal_due-v_loan_payment,0);
  if v_remaining=0 then
    update public.rabai_loans set status='cleared' where id=p_loan_id;
  end if;

  -- Excess cash is a member contribution/savings credit, not loan income.
  if v_savings_excess > 0 then
    insert into public.rabai_ledger_entries
      (entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
    values
      ('SAV-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
       v_loan.member_id,null,'contribution','credit',v_savings_excess,
       p_method,null,'Excess loan repayment transferred to member savings',auth.uid(),false);
  end if;

  return v_remaining;
end;
$$;

revoke all on function public.rabai_post_loan_repayment(uuid,numeric,text,text) from public,anon;
grant execute on function public.rabai_post_loan_repayment(uuid,numeric,text,text) to authenticated;
commit;
