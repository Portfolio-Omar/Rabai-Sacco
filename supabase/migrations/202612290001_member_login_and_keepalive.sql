-- Restore member portal RPC permissions and expose a harmless database-only keepalive check.
-- Run this migration in Supabase SQL Editor after the existing Rabai SACCO migrations.
begin;

grant usage on schema public to anon;

-- The member portal authenticates inside these SECURITY DEFINER RPCs using its own
-- short-lived member token. They must be callable with the app's public anon key.
revoke all on function public.rabai_member_login(text,text) from public, authenticated;
revoke all on function public.rabai_member_logout(text) from public, authenticated;
revoke all on function public.rabai_member_portal_data(text) from public, authenticated;
revoke all on function public.rabai_member_update_profile(text,text,text) from public, authenticated;
revoke all on function public.rabai_member_submit_loan(text,numeric,text) from public, authenticated;
revoke all on function public.rabai_member_submit_payment(text,text,numeric,text,text,uuid) from public, authenticated;

grant execute on function public.rabai_member_login(text,text) to anon;
grant execute on function public.rabai_member_logout(text) to anon;
grant execute on function public.rabai_member_portal_data(text) to anon;
grant execute on function public.rabai_member_update_profile(text,text,text) to anon;
grant execute on function public.rabai_member_submit_loan(text,numeric,text) to anon;
grant execute on function public.rabai_member_submit_payment(text,text,numeric,text,text,uuid) to anon;

-- A low-risk RPC for scheduled monitoring. It performs a real read against an
-- existing application table, without exposing member, loan, or ledger records.
create or replace function public.rabai_keepalive()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rabai_settings
    where setting_key = 'opening_cash_balance'
  );
$$;

revoke all on function public.rabai_keepalive() from public, authenticated;
grant execute on function public.rabai_keepalive() to anon;

-- Keep administrator-only RPCs unavailable to anonymous member sessions.
revoke all on function public.rabai_admin_send_notification(text,text,uuid[]) from public, anon;
revoke all on function public.rabai_admin_process_member_request(uuid,text,text) from public, anon;

notify pgrst, 'reload schema';
commit;
