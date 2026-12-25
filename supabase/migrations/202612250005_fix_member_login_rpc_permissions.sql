-- Restore the intended public RPC permissions for the unauthenticated member portal.
-- Member portal authentication uses its own short-lived token, so these RPCs are
-- intentionally callable by the Supabase anon role. Sensitive table access remains
-- behind SECURITY DEFINER functions and the private member token check.
begin;

grant usage on schema public to anon;

grant execute on function public.rabai_member_login(text,text) to anon;
grant execute on function public.rabai_member_logout(text) to anon;
grant execute on function public.rabai_member_portal_data(text) to anon;
grant execute on function public.rabai_member_update_profile(text,text,text) to anon;
grant execute on function public.rabai_member_submit_loan(text,numeric,text) to anon;
grant execute on function public.rabai_member_submit_payment(text,text,numeric,text,text,uuid) to anon;

-- These RPCs must not be callable by unauthenticated members.
revoke all on function public.rabai_admin_send_notification(text,text,uuid[]) from anon;
revoke all on function public.rabai_admin_process_member_request(uuid,text,text) from anon;

commit;
