begin;

create table if not exists public.rabai_email_subscribers (
 id uuid primary key default gen_random_uuid(),
 email text not null unique,
 full_name text,
 status text not null default 'active' check(status in ('active','unsubscribed')),
 source text not null default 'website',
 consented_at timestamptz not null default now(),
 subscribed_at timestamptz not null default now(),
 unsubscribed_at timestamptz,
 unsubscribe_token uuid not null default gen_random_uuid(),
 created_at timestamptz not null default now()
);

create table if not exists public.rabai_email_campaigns (
 id uuid primary key default gen_random_uuid(),
 subject text not null,
 body_text text not null,
 campaign_type text not null default 'one_time' check(campaign_type in ('one_time','recurring')),
 status text not null default 'draft' check(status in ('draft','scheduled','active','paused','sending','sent','failed')),
 next_send_at timestamptz,
 recurrence_interval_days integer check(recurrence_interval_days is null or recurrence_interval_days between 1 and 365),
 last_sent_at timestamptz,
 sent_count integer not null default 0,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint rabai_email_recurring_interval check(campaign_type<>'recurring' or recurrence_interval_days is not null)
);

create table if not exists public.rabai_email_campaign_runs (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.rabai_email_campaigns(id) on delete cascade,
 started_at timestamptz not null default now(),
 finished_at timestamptz,
 status text not null default 'sending' check(status in ('sending','sent','partial','failed')),
 sent_count integer not null default 0,
 failed_count integer not null default 0
);

create table if not exists public.rabai_email_send_logs (
 id uuid primary key default gen_random_uuid(),
 run_id uuid not null references public.rabai_email_campaign_runs(id) on delete cascade,
 subscriber_id uuid references public.rabai_email_subscribers(id) on delete set null,
 recipient_email text not null,
 status text not null check(status in ('sent','failed')),
 error_message text,
 sent_at timestamptz not null default now()
);

create index if not exists rabai_email_subscribers_status_idx on public.rabai_email_subscribers(status);
create index if not exists rabai_email_campaigns_due_idx on public.rabai_email_campaigns(status,next_send_at);
create index if not exists rabai_email_runs_campaign_idx on public.rabai_email_campaign_runs(campaign_id,started_at desc);
create index if not exists rabai_email_logs_run_idx on public.rabai_email_send_logs(run_id);

alter table public.rabai_email_subscribers enable row level security;
alter table public.rabai_email_campaigns enable row level security;
alter table public.rabai_email_campaign_runs enable row level security;
alter table public.rabai_email_send_logs enable row level security;

revoke all on public.rabai_email_subscribers,public.rabai_email_campaigns,public.rabai_email_campaign_runs,public.rabai_email_send_logs from anon,authenticated;
grant select,insert,update,delete on public.rabai_email_subscribers,public.rabai_email_campaigns,public.rabai_email_campaign_runs,public.rabai_email_send_logs to authenticated;

drop policy if exists rabai_email_admin_all on public.rabai_email_subscribers;
create policy rabai_email_admin_all on public.rabai_email_subscribers for all to authenticated using((select rabai_private.is_admin())) with check((select rabai_private.is_admin()));
drop policy if exists rabai_email_campaign_admin_all on public.rabai_email_campaigns;
create policy rabai_email_campaign_admin_all on public.rabai_email_campaigns for all to authenticated using((select rabai_private.is_admin())) with check((select rabai_private.is_admin()));
drop policy if exists rabai_email_runs_admin_all on public.rabai_email_campaign_runs;
create policy rabai_email_runs_admin_all on public.rabai_email_campaign_runs for all to authenticated using((select rabai_private.is_admin())) with check((select rabai_private.is_admin()));
drop policy if exists rabai_email_logs_admin_all on public.rabai_email_send_logs;
create policy rabai_email_logs_admin_all on public.rabai_email_send_logs for all to authenticated using((select rabai_private.is_admin())) with check((select rabai_private.is_admin()));

create or replace function rabai_private.set_email_campaign_updated_at()
returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now();return new;end;
$$;
drop trigger if exists rabai_email_campaign_updated_at on public.rabai_email_campaigns;
create trigger rabai_email_campaign_updated_at before update on public.rabai_email_campaigns for each row execute function rabai_private.set_email_campaign_updated_at();

commit;
