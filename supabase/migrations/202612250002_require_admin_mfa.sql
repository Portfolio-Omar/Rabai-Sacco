-- Require Supabase Auth MFA (AAL2) for every Rabai SACCO administrator database operation.
-- Existing admin membership remains unchanged; this only adds the verified second-factor requirement.
begin;

create or replace function rabai_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    and exists (
      select 1
      from public.rabai_admins a
      where a.user_id = (select auth.uid())
    );
$$;

revoke all on function rabai_private.is_admin() from public, anon;
grant execute on function rabai_private.is_admin() to authenticated;

commit;
