-- Rabai SACCO loan lifecycle: review, disbursement and controlled repayments.
-- Apply this migration in Supabase SQL Editor after reviewing your approved SACCO policy.
begin;

create or replace function public.rabai_approve_loan(p_loan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rate numeric(7,4);
  v_method text;
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  select coalesce((setting_value->>'rate')::numeric,0),
         coalesce(setting_value->>'method','flat')
    into v_rate,v_method
    from public.rabai_settings where setting_key='loan_interest';
  update public.rabai_loans
     set status='approved', approved_on=current_date,
         interest_rate=coalesce(v_rate,0),
         interest_method=case when v_method in ('flat','reducing_balance') then v_method else 'flat' end
   where id=p_loan_id and status='application' and not is_demo;
  if not found then raise exception 'Loan not found or is no longer awaiting review'; end if;
end;
$$;

create or replace function public.rabai_reject_loan(p_loan_id uuid,p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  update public.rabai_loans
     set status='rejected', purpose=case when nullif(trim(p_reason),'') is null then purpose else coalesce(purpose,'') || E'\nRejection reason: ' || trim(p_reason) end
   where id=p_loan_id and status='application' and not is_demo;
  if not found then raise exception 'Loan not found or is no longer awaiting review'; end if;
end;
$$;

create or replace function public.rabai_disburse_loan(
  p_loan_id uuid,
  p_method text default 'other',
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loan public.rabai_loans%rowtype;
  v_entry_id uuid;
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid disbursement method'; end if;
  select * into v_loan from public.rabai_loans
   where id=p_loan_id and status='approved' and not is_demo for update;
  if not found then raise exception 'Only an approved live loan can be disbursed'; end if;
  update public.rabai_loans
     set status='active', disbursed_on=current_date,
         due_on=case when term_weeks=4 then (current_date + interval '1 month')::date else current_date + (term_weeks * 7) end
   where id=p_loan_id;
  insert into public.rabai_ledger_entries
    (entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
  values
    ('DISB-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
     v_loan.member_id,v_loan.id,'loan_disbursement','debit',v_loan.principal,
     p_method,nullif(trim(p_reference),''),'Loan disbursement',auth.uid(),false)
  returning id into v_entry_id;
  return v_entry_id;
end;
$$;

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
  v_paid numeric(14,2);
  v_total_due numeric(14,2);
  v_outstanding numeric(14,2);
begin
  if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter a repayment greater than zero'; end if;
  if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid payment method'; end if;
  select * into v_loan from public.rabai_loans
   where id=p_loan_id and status='active' and not is_demo for update;
  if not found then raise exception 'Select an active live loan'; end if;
  if v_loan.interest_method <> 'flat' then
    raise exception 'Reducing-balance repayments require an approved repayment schedule; this loan cannot be posted through the flat-rate workflow';
  end if;
  select coalesce(sum(amount),0) into v_paid
    from public.rabai_ledger_entries
   where loan_id=p_loan_id and entry_type='loan_repayment' and direction='credit' and not is_demo;
  v_total_due := round(v_loan.principal * (1 + v_loan.interest_rate / 100),2);
  v_outstanding := greatest(v_total_due - v_paid,0);
  if p_amount > v_outstanding then raise exception 'Repayment exceeds outstanding balance of KSh %',v_outstanding; end if;
  insert into public.rabai_ledger_entries
    (entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
  values
    ('RPT-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),
     v_loan.member_id,v_loan.id,'loan_repayment','credit',p_amount,
     p_method,nullif(trim(p_reference),''),'Loan repayment',auth.uid(),false);
  if p_amount = v_outstanding then
    update public.rabai_loans set status='cleared' where id=p_loan_id;
  end if;
  return v_outstanding - p_amount;
end;
$$;

revoke all on function public.rabai_approve_loan(uuid) from public,anon;
revoke all on function public.rabai_reject_loan(uuid,text) from public,anon;
revoke all on function public.rabai_disburse_loan(uuid,text,text) from public,anon;
revoke all on function public.rabai_post_loan_repayment(uuid,numeric,text,text) from public,anon;
grant execute on function public.rabai_approve_loan(uuid) to authenticated;
grant execute on function public.rabai_reject_loan(uuid,text) to authenticated;
grant execute on function public.rabai_disburse_loan(uuid,text,text) to authenticated;
grant execute on function public.rabai_post_loan_repayment(uuid,numeric,text,text) to authenticated;


-- Rabai SACCO policy defaults confirmed by the administrator.
insert into public.rabai_settings(setting_key,setting_value,description)
values
 ('loan_interest','{"rate":20,"method":"flat"}'::jsonb,'Approved default: 20% flat interest'),
 ('loan_term_weeks','{"value":4}'::jsonb,'Default repayment period: one month')
on conflict (setting_key) do update
set setting_value=excluded.setting_value, description=excluded.description, updated_at=now();

-- Enforce one active loan per member at database level, including concurrent requests.
create or replace function rabai_private.prevent_multiple_active_loans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.member_id::text, 0));
  if exists (
    select 1 from public.rabai_loans
    where member_id=new.member_id
      and status='active'
      and not is_demo
  ) then
    raise exception 'This member already has an active loan. Clear it before submitting another application.';
  end if;
  return new;
end;
$$;

drop trigger if exists rabai_one_active_loan_per_member on public.rabai_loans;
create trigger rabai_one_active_loan_per_member
before insert or update of member_id, status on public.rabai_loans
for each row
when (new.status in ('application','approved','active') and not new.is_demo)
execute function rabai_private.prevent_multiple_active_loans();

revoke all on function rabai_private.prevent_multiple_active_loans() from public, anon, authenticated;

commit;
