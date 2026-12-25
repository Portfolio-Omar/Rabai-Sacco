-- Add loan_id to member portal ledger rows so loan balances and progress are calculated per loan.
begin;
create or replace function public.rabai_member_portal_data(p_token text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_member public.rabai_members%rowtype; v_savings numeric; v_cash numeric; v_limit numeric;
begin
 v_id=rabai_private.member_for_token(p_token);
 if v_id is null then raise exception 'Member session expired. Sign in again.'; end if;
 select * into v_member from public.rabai_members where id=v_id;
 v_savings=rabai_private.member_savings(v_id); v_cash=greatest(rabai_private.cash_available(),0); v_limit=least(v_savings*3,v_cash);
 return jsonb_build_object(
  'member',to_jsonb(v_member)-'national_id'-'notes',
  'savings',v_savings,'sacco_cash_available',v_cash,'loan_limit',v_limit,
  'loans',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from public.rabai_loans x where x.member_id=v_id and not x.is_demo),
  'requests',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from public.rabai_member_requests x where x.member_id=v_id),
  'transactions',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'loan_id',x.loan_id,'entry_no',x.entry_no,'entry_type',x.entry_type,'direction',x.direction,'amount',x.amount,'payment_method',x.payment_method,'reference_code',x.reference_code,'occurred_at',x.occurred_at) order by x.occurred_at desc),'[]'::jsonb) from public.rabai_ledger_entries x where x.member_id=v_id and not x.is_demo),
  'notifications',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'created_at',n.created_at) order by n.created_at desc),'[]'::jsonb) from public.rabai_notifications n where n.member_id is null or n.member_id=v_id)
 );
end $$;
revoke all on function public.rabai_member_portal_data(text) from public,authenticated;
grant execute on function public.rabai_member_portal_data(text) to anon;
commit;
