-- Rabai SACCO database foundation
-- IMPORTANT: All objects are prefixed rabai_ so they do not overwrite PushUp Credit tables.
-- Demo records are explicitly marked is_demo = true. Remove them before entering live records.
begin;

create extension if not exists pgcrypto;

create table if not exists public.rabai_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Administrator',
  created_at timestamptz not null default now()
);

create schema if not exists rabai_private;
revoke all on schema rabai_private from public, anon;
grant usage on schema rabai_private to authenticated;

create or replace function rabai_private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.rabai_admins a
    where a.user_id = (select auth.uid())
  );
$$;

revoke all on function rabai_private.is_admin() from public, anon;
grant execute on function rabai_private.is_admin() to authenticated;

create table if not exists public.rabai_members (
  id uuid primary key default gen_random_uuid(),
  member_no text not null unique,
  full_name text not null,
  phone text not null,
  national_id text,
  village text,
  joined_on date not null default current_date,
  status text not null default 'active' check (status in ('active','inactive','suspended','exited')),
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rabai_loans (
  id uuid primary key default gen_random_uuid(),
  loan_no text not null unique,
  member_id uuid not null references public.rabai_members(id),
  principal numeric(14,2) not null check (principal > 0),
  interest_rate numeric(7,4) not null default 0 check (interest_rate >= 0),
  interest_method text not null default 'flat' check (interest_method in ('flat','reducing_balance')),
  term_weeks integer not null check (term_weeks > 0),
  approved_on date,
  disbursed_on date,
  due_on date,
  status text not null default 'application' check (status in ('application','approved','active','cleared','rejected','written_off')),
  purpose text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rabai_guarantors (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.rabai_loans(id) on delete cascade,
  member_id uuid references public.rabai_members(id),
  full_name text not null,
  phone text,
  national_id text,
  guaranteed_amount numeric(14,2) not null check (guaranteed_amount > 0),
  consented_at timestamptz,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.rabai_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  entry_no text not null unique,
  member_id uuid references public.rabai_members(id),
  loan_id uuid references public.rabai_loans(id),
  entry_type text not null check (entry_type in ('contribution','withdrawal','loan_disbursement','loan_repayment','adjustment','reversal')),
  direction text not null check (direction in ('credit','debit')),
  amount numeric(14,2) not null check (amount > 0),
  payment_method text check (payment_method in ('cash','mpesa','bank','other')),
  reference_code text,
  description text,
  occurred_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id),
  reverses_entry_id uuid references public.rabai_ledger_entries(id),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  constraint rabai_ledger_reference_unique unique (reference_code)
);

create table if not exists public.rabai_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.rabai_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_table text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists rabai_members_name_idx on public.rabai_members (full_name);
create index if not exists rabai_members_phone_idx on public.rabai_members (phone);
create index if not exists rabai_ledger_member_date_idx on public.rabai_ledger_entries (member_id, occurred_at desc);
create index if not exists rabai_ledger_type_date_idx on public.rabai_ledger_entries (entry_type, occurred_at desc);
create index if not exists rabai_loans_member_status_idx on public.rabai_loans (member_id, status);

create or replace function rabai_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists rabai_members_updated_at on public.rabai_members;
create trigger rabai_members_updated_at before update on public.rabai_members
for each row execute function rabai_private.set_updated_at();

drop trigger if exists rabai_loans_updated_at on public.rabai_loans;
create trigger rabai_loans_updated_at before update on public.rabai_loans
for each row execute function rabai_private.set_updated_at();

-- Admin-only access. Anonymous users and all non-admin authenticated users are denied.
do $$
declare t text;
begin
  foreach t in array array[
    'rabai_admins','rabai_members','rabai_loans','rabai_guarantors',
    'rabai_ledger_entries','rabai_settings','rabai_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop policy if exists rabai_admin_all on public.%I', t);
    execute format(
      'create policy rabai_admin_all on public.%I for all to authenticated using ((select rabai_private.is_admin())) with check ((select rabai_private.is_admin()))',
      t
    );
  end loop;
end $;

-- Keep administrator assignment changes out of the browser/API.
revoke insert, update, delete on table public.rabai_admins from authenticated;
grant select on table public.rabai_admins to authenticated;

-- Posted financial ledger and audit history are append-only from the application.
-- Correct mistakes by posting a reversing entry with a reason; do not edit/delete posted rows.
revoke update, delete on table public.rabai_ledger_entries from authenticated;
revoke update, delete on table public.rabai_audit_logs from authenticated;

grant usage, select on sequence public.rabai_audit_logs_id_seq to authenticated;

-- Dashboard summaries. Views use invoker permissions so the base-table RLS remains effective.
create or replace view public.rabai_dashboard_summary
with (security_invoker = true)
as
select
  (select count(*) from public.rabai_members where status = 'active' and not is_demo) as live_active_members,
  (select count(*) from public.rabai_members where status = 'active' and is_demo) as demo_active_members,
  (select coalesce(sum(case when entry_type = 'contribution' and direction = 'credit' then amount
                            when entry_type = 'withdrawal' and direction = 'debit' then -amount
                            else 0 end),0)
     from public.rabai_ledger_entries where not is_demo) as live_net_savings,
  (select coalesce(sum(case when entry_type = 'contribution' and direction = 'credit' then amount
                            when entry_type = 'withdrawal' and direction = 'debit' then -amount
                            else 0 end),0)
     from public.rabai_ledger_entries where is_demo) as demo_net_savings,
  (select count(*) from public.rabai_loans where status = 'active' and not is_demo) as live_active_loans,
  (select count(*) from public.rabai_loans where status = 'active' and is_demo) as demo_active_loans,
  (select coalesce(sum(principal),0) from public.rabai_loans where status = 'active' and not is_demo) as live_loan_principal,
  (select coalesce(sum(principal),0) from public.rabai_loans where status = 'active' and is_demo) as demo_loan_principal;

create or replace view public.rabai_recent_transactions
with (security_invoker = true)
as
select e.id, e.entry_no, e.entry_type, e.direction, e.amount, e.payment_method,
       e.reference_code, e.description, e.occurred_at, e.is_demo,
       m.full_name as member_name, m.member_no
from public.rabai_ledger_entries e
left join public.rabai_members m on m.id = e.member_id
order by e.occurred_at desc;

grant select on public.rabai_dashboard_summary, public.rabai_recent_transactions to authenticated;

-- Initial SACCO settings: all policy values are examples and must be confirmed by the SACCO.
insert into public.rabai_settings(setting_key, setting_value, description) values
 ('currency', '{"code":"KES","symbol":"KSh"}', 'Display currency'),
 ('minimum_weekly_contribution', '{"amount":0}', 'Set the approved weekly minimum before collecting contributions'),
 ('loan_multiplier', '{"value":0}', 'Set the approved savings-to-loan multiplier'),
 ('loan_interest', '{"rate":0,"method":"flat"}', 'Set approved interest rate and calculation method'),
 ('loan_term_weeks', '{"value":12}', 'Default loan term in weeks; confirm SACCO policy'),
 ('demo_data_enabled', '{"value":true}', 'Demo rows are clearly labelled and separate from live records')
on conflict (setting_key) do nothing;

commit;

-- ADMIN SETUP (run after creating your administrator account in Supabase Auth):
-- 1. Supabase Dashboard > Authentication > Users > Add user.
-- 2. Create the admin using your own email and a strong password.
-- 3. Copy that user's UUID and run the following separately, replacing the UUID:
-- insert into public.rabai_admins(user_id, display_name)
-- values ('PASTE-AUTH-USER-UUID-HERE', 'Rabai Administrator');

-- DEMO DATA:
-- Run the separate supabase/demo_seed.sql file only if you want clearly labelled demo rows.
