-- Rabai SACCO member portal, approval queues, notifications and cash-backed 3x loan limits.
-- Apply once in Supabase SQL Editor after migrations 001-006.
begin;
set local search_path = public, extensions;

create table if not exists public.rabai_member_credentials(
  member_id uuid primary key references public.rabai_members(id) on delete cascade,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.rabai_member_credentials(member_id,password_hash)
select id,crypt(trim(national_id),gen_salt('bf')) from public.rabai_members
where nullif(trim(national_id),'') is not null
on conflict(member_id) do nothing;

create table if not exists public.rabai_member_sessions(
  token_hash text primary key,
  member_id uuid not null references public.rabai_members(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists rabai_member_sessions_member_idx on public.rabai_member_sessions(member_id);

create table if not exists public.rabai_member_requests(
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.rabai_members(id),
  request_type text not null check(request_type in ('loan_application','contribution','loan_repayment')),
  loan_id uuid references public.rabai_loans(id),
  amount numeric(14,2) not null check(amount>0),
  payment_method text check(payment_method in ('cash','mpesa','bank','other')),
  reference_code text,
  purpose text,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  admin_note text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists rabai_member_request_ref_unique on public.rabai_member_requests(reference_code) where reference_code is not null;
create index if not exists rabai_member_requests_status_idx on public.rabai_member_requests(status,created_at desc);

create table if not exists public.rabai_notifications(
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.rabai_members(id) on delete cascade,
  title text not null,
  body text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists rabai_notifications_member_idx on public.rabai_notifications(member_id,created_at desc);

alter table public.rabai_member_credentials enable row level security;
alter table public.rabai_member_sessions enable row level security;
alter table public.rabai_member_requests enable row level security;
alter table public.rabai_notifications enable row level security;
revoke all on public.rabai_member_credentials,public.rabai_member_sessions,public.rabai_member_requests,public.rabai_notifications from anon,authenticated;
grant select,insert,update,delete on public.rabai_member_requests,public.rabai_notifications to authenticated;
create policy rabai_admin_member_requests on public.rabai_member_requests for all to authenticated using(rabai_private.is_admin()) with check(rabai_private.is_admin());
create policy rabai_admin_notifications on public.rabai_notifications for all to authenticated using(rabai_private.is_admin()) with check(rabai_private.is_admin());

create or replace function rabai_private.sync_member_portal_password()
returns trigger language plpgsql security definer set search_path = public, extensions
as $$
begin
 if nullif(trim(new.national_id),'') is not null then
  insert into public.rabai_member_credentials(member_id,password_hash,updated_at)
  values(new.id,crypt(trim(new.national_id),gen_salt('bf')),now())
  on conflict(member_id) do update set password_hash=excluded.password_hash,updated_at=now();
 end if;
 return new;
end $$;
drop trigger if exists rabai_member_portal_password_sync on public.rabai_members;
create trigger rabai_member_portal_password_sync
after insert or update of national_id on public.rabai_members
for each row execute function rabai_private.sync_member_portal_password();

create or replace function rabai_private.member_for_token(p_token text)
returns uuid language sql stable security definer set search_path = public, extensions
as $$
 select member_id from public.rabai_member_sessions
 where token_hash=encode(digest(p_token,'sha256'),'hex') and expires_at>now()
$$;
revoke all on function rabai_private.member_for_token(text) from public,anon,authenticated;

create or replace function public.rabai_member_login(p_member_no text,p_national_id text)
returns jsonb language plpgsql security definer set search_path = public, extensions
as $$
declare v_member public.rabai_members%rowtype; v_token text;
begin
 select m.* into v_member from public.rabai_members m
 join public.rabai_member_credentials c on c.member_id=m.id
 where upper(m.member_no)=upper(trim(p_member_no))
 and c.password_hash=crypt(p_national_id,c.password_hash)
 and m.status='active' and not m.is_demo;
 if not found then raise exception 'Membership number or ID password is incorrect, or membership is inactive'; end if;
 delete from public.rabai_member_sessions where expires_at<now();
 v_token=encode(gen_random_bytes(32),'hex');
 insert into public.rabai_member_sessions(token_hash,member_id,expires_at)
 values(encode(digest(v_token,'sha256'),'hex'),v_member.id,now()+interval '12 hours');
 return jsonb_build_object('token',v_token,'member_no',v_member.member_no,'full_name',v_member.full_name);
end $$;

create or replace function public.rabai_member_logout(p_token text)
returns void language sql security definer set search_path = public, extensions
as $$ delete from public.rabai_member_sessions where token_hash=encode(digest(p_token,'sha256'),'hex') $$;

create or replace function rabai_private.member_savings(p_member_id uuid)
returns numeric language sql stable security definer set search_path=''
as $$
 select coalesce(sum(case when entry_type='contribution' and direction='credit' then amount
                          when entry_type='withdrawal' and direction='debit' then -amount else 0 end),0)
 from public.rabai_ledger_entries where member_id=p_member_id and not is_demo
$$;
create or replace function rabai_private.cash_available()
returns numeric language sql stable security definer set search_path=''
as $$
 select coalesce(sum(case when direction='credit' then amount else -amount end),0)
 from public.rabai_ledger_entries where not is_demo
$$;
insert into public.rabai_settings(setting_key,setting_value,description)
values('opening_cash_balance','{"amount":0}'::jsonb,'Opening SACCO cash balance used when calculating funds available for lending')
on conflict(setting_key) do nothing;
insert into public.rabai_settings(setting_key,setting_value,description) values('loan_multiplier','{"value":3}','Fixed SACCO lending rule: three times verified member savings') on conflict(setting_key) do update set setting_value=excluded.setting_value,description=excluded.description,updated_at=now();
create or replace function rabai_private.cash_available()
returns numeric language sql stable security definer set search_path=''
as $$
 select coalesce((select (setting_value->>'amount')::numeric from public.rabai_settings where setting_key='opening_cash_balance'),0)
 + coalesce((select sum(case when direction='credit' then amount else -amount end) from public.rabai_ledger_entries where not is_demo),0)
$$;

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
  'transactions',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'entry_no',x.entry_no,'entry_type',x.entry_type,'direction',x.direction,'amount',x.amount,'payment_method',x.payment_method,'reference_code',x.reference_code,'occurred_at',x.occurred_at) order by x.occurred_at desc),'[]'::jsonb) from public.rabai_ledger_entries x where x.member_id=v_id and not x.is_demo),
  'notifications',(select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'created_at',n.created_at) order by n.created_at desc),'[]'::jsonb) from public.rabai_notifications n where n.member_id is null or n.member_id=v_id)
 );
end $$;

create or replace function public.rabai_member_update_profile(p_token text,p_phone text,p_village text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 v_id=rabai_private.member_for_token(p_token);
 if v_id is null then raise exception 'Member session expired'; end if;
 if nullif(trim(p_phone),'') is null then raise exception 'Phone number is required'; end if;
 update public.rabai_members set phone=trim(p_phone),village=nullif(trim(p_village),''),updated_at=now() where id=v_id;
end $$;

create or replace function public.rabai_member_submit_loan(p_token text,p_amount numeric,p_purpose text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_savings numeric; v_cash numeric; v_limit numeric; v_loan_id uuid;
begin
 v_id=rabai_private.member_for_token(p_token);
 if v_id is null then raise exception 'Member session expired'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Enter a valid loan amount'; end if;
 if exists(select 1 from public.rabai_loans where member_id=v_id and status in ('application','approved','active') and not is_demo) then raise exception 'You already have a pending or active loan'; end if;
 v_savings=rabai_private.member_savings(v_id); v_cash=greatest(rabai_private.cash_available(),0); v_limit=least(v_savings*3,v_cash);
 if p_amount>v_limit then raise exception 'Requested amount exceeds your available loan limit of KSh %',v_limit; end if;
 insert into public.rabai_loans(loan_no,member_id,principal,interest_rate,interest_method,term_weeks,status,purpose,is_demo)
 values('LN-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),v_id,p_amount,20,'flat',4,'application',coalesce(nullif(trim(p_purpose),''),'Other'),false)
 returning id into v_loan_id;
 insert into public.rabai_notifications(member_id,title,body) values(v_id,'Loan application received','Your loan application has been submitted and is awaiting administrator review.');
 return v_loan_id;
end $$;

create or replace function public.rabai_member_submit_payment(p_token text,p_request_type text,p_amount numeric,p_method text,p_reference text,p_loan_id uuid default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_request uuid;
begin
 v_id=rabai_private.member_for_token(p_token);
 if v_id is null then raise exception 'Member session expired'; end if;
 if p_request_type not in ('contribution','loan_repayment') then raise exception 'Invalid payment request'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Enter an amount greater than zero'; end if;
 if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid payment method'; end if;
 if nullif(trim(p_reference),'') is null then raise exception 'Enter the M-Pesa / transaction reference'; end if;
 if exists(select 1 from public.rabai_member_requests where reference_code=trim(p_reference)) or exists(select 1 from public.rabai_ledger_entries where reference_code=trim(p_reference)) then raise exception 'This transaction reference has already been submitted'; end if;
 if p_request_type='loan_repayment' and not exists(select 1 from public.rabai_loans where id=p_loan_id and member_id=v_id and status='active' and not is_demo) then raise exception 'Select one of your active loans'; end if;
 insert into public.rabai_member_requests(member_id,request_type,loan_id,amount,payment_method,reference_code)
 values(v_id,p_request_type,p_loan_id,p_amount,p_method,trim(p_reference)) returning id into v_request;
 insert into public.rabai_notifications(member_id,title,body) values(v_id,'Payment submitted for verification','Your payment reference '||trim(p_reference)||' is awaiting administrator verification. It will appear in your ledger after approval.');
 return v_request;
end $$;

create or replace function public.rabai_admin_send_notification(p_title text,p_body text,p_member_ids uuid[] default null)
returns integer language plpgsql security definer set search_path=''
as $$
declare v_count integer;
begin
 if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
 if nullif(trim(p_title),'') is null or nullif(trim(p_body),'') is null then raise exception 'Title and message are required'; end if;
 if p_member_ids is null then
  insert into public.rabai_notifications(member_id,title,body,created_by)
  select id,trim(p_title),trim(p_body),auth.uid() from public.rabai_members where status='active' and not is_demo;
 else
  insert into public.rabai_notifications(member_id,title,body,created_by)
  select id,trim(p_title),trim(p_body),auth.uid() from public.rabai_members where id=any(p_member_ids) and status='active' and not is_demo;
 end if;
 get diagnostics v_count=row_count;
 return v_count;
end $$;

create or replace function public.rabai_admin_process_member_request(p_request_id uuid,p_decision text,p_note text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare v public.rabai_member_requests%rowtype; v_result numeric;
begin
 if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
 select * into v from public.rabai_member_requests where id=p_request_id and status='pending' for update;
 if not found then raise exception 'Request not found or already reviewed'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Invalid decision'; end if;
 if p_decision='reject' then
  update public.rabai_member_requests set status='rejected',admin_note=p_note,reviewed_by=auth.uid(),reviewed_at=now() where id=p_request_id;
 else
  if v.request_type='loan_application' then raise exception 'Loan applications are reviewed using the loan approval workflow'; end if;
  if v.request_type='contribution' then
   insert into public.rabai_ledger_entries(entry_no,member_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
   values('CON-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),v.member_id,'contribution','credit',v.amount,v.payment_method,v.reference_code,'Member portal contribution approved',auth.uid(),false);
  elsif v.request_type='loan_repayment' then
   v_result=public.rabai_post_loan_repayment(v.loan_id,v.amount,v.payment_method,v.reference_code);
  end if;
  update public.rabai_member_requests set status='approved',admin_note=p_note,reviewed_by=auth.uid(),reviewed_at=now() where id=p_request_id;
 end if;
 insert into public.rabai_notifications(member_id,title,body,created_by)
 values(v.member_id,case when p_decision='approve' then 'Payment approved' else 'Payment request declined' end,
 case when p_decision='approve' then 'Your submitted payment has been verified and posted to your SACCO account.' else 'Your submitted payment was not approved. '||coalesce(p_note,'Please contact the administrator.') end,auth.uid());
end $$;

-- Enforce savings x3 and actual available SACCO cash on all new applications and approvals.
create or replace function rabai_private.enforce_loan_funding_limit()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_savings numeric; v_cash numeric; v_limit numeric; v_reserved numeric;
begin
 if new.is_demo or new.status not in ('application','approved','active') then return new; end if;
 perform pg_advisory_xact_lock(hashtext('rabai_sacco_cash_funding'));
 v_savings=rabai_private.member_savings(new.member_id);
 v_cash=greatest(rabai_private.cash_available(),0);
 select coalesce(sum(principal),0) into v_reserved from public.rabai_loans
 where id<>new.id and status='approved' and not is_demo;
 v_limit=least(v_savings*3,greatest(v_cash-v_reserved,0));
 if new.principal>v_limit then
  raise exception 'Loan exceeds permitted limit. Member 3x savings limit or available SACCO cash is KSh %',v_limit;
 end if;
 return new;
end $$;
drop trigger if exists rabai_loan_funding_limit on public.rabai_loans;
create trigger rabai_loan_funding_limit before insert or update of member_id,principal,status on public.rabai_loans
for each row execute function rabai_private.enforce_loan_funding_limit();

create or replace function public.rabai_approve_loan(p_loan_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_rate numeric; v_method text; v_member uuid;
begin
 if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
 select coalesce((setting_value->>'rate')::numeric,20),coalesce(setting_value->>'method','flat') into v_rate,v_method
 from public.rabai_settings where setting_key='loan_interest';
 update public.rabai_loans set status='approved',approved_on=current_date,interest_rate=coalesce(v_rate,20),
 interest_method=case when v_method in ('flat','reducing_balance') then v_method else 'flat' end
 where id=p_loan_id and status='application' and not is_demo returning member_id into v_member;
 if not found then raise exception 'Loan not found or no longer awaiting review'; end if;
 insert into public.rabai_notifications(member_id,title,body,created_by) values(v_member,'Loan approved · awaiting disbursement','Your loan has been approved and is now awaiting SACCO disbursement.',auth.uid());
end $$;

create or replace function public.rabai_reject_loan(p_loan_id uuid,p_reason text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare v_member uuid;
begin
 if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
 update public.rabai_loans set status='rejected',
 purpose=case when nullif(trim(p_reason),'') is null then purpose else coalesce(purpose,'')||E'\nRejection reason: '||trim(p_reason) end
 where id=p_loan_id and status='application' and not is_demo returning member_id into v_member;
 if not found then raise exception 'Loan not found or no longer awaiting review'; end if;
 insert into public.rabai_notifications(member_id,title,body,created_by)
 values(v_member,'Loan application declined','Your loan application was declined. Please contact the SACCO administrator for details.',auth.uid());
end $$;

create or replace function public.rabai_disburse_loan(p_loan_id uuid,p_method text default 'other',p_reference text default null)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v public.rabai_loans%rowtype; v_entry uuid; v_cash numeric; v_reserved numeric;
begin
 if not rabai_private.is_admin() then raise exception 'Administrator access required'; end if;
 if p_method not in ('cash','mpesa','bank','other') then raise exception 'Invalid disbursement method'; end if;
 select * into v from public.rabai_loans where id=p_loan_id and status='approved' and not is_demo for update;
 if not found then raise exception 'Only approved live loans can be disbursed'; end if;
 v_cash=greatest(rabai_private.cash_available(),0);
 select coalesce(sum(principal),0) into v_reserved from public.rabai_loans where id<>p_loan_id and status='approved' and not is_demo;
 if v.principal>greatest(v_cash-v_reserved,0) then raise exception 'Insufficient SACCO cash. Available for disbursement: KSh %',greatest(v_cash-v_reserved,0); end if;
 update public.rabai_loans set status='active',disbursed_on=current_date,
 due_on=case when term_weeks=4 then (current_date+interval '1 month')::date else current_date+(term_weeks*7) end where id=p_loan_id;
 insert into public.rabai_ledger_entries(entry_no,member_id,loan_id,entry_type,direction,amount,payment_method,reference_code,description,recorded_by,is_demo)
 values('DISB-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),v.member_id,v.id,'loan_disbursement','debit',v.principal,p_method,nullif(trim(p_reference),''),'Loan disbursement',auth.uid(),false) returning id into v_entry;
 insert into public.rabai_notifications(member_id,title,body,created_by) values(v.member_id,'Loan disbursed','Your loan of KSh '||v.principal||' has been disbursed.',auth.uid());
 return v_entry;
end $$;

revoke all on function rabai_private.member_savings(uuid) from public,anon,authenticated;
revoke all on function rabai_private.cash_available() from public,anon,authenticated;
revoke all on function rabai_private.sync_member_portal_password() from public,anon,authenticated;
revoke all on function public.rabai_member_login(text,text) from public,authenticated;
revoke all on function public.rabai_member_logout(text) from public,authenticated;
revoke all on function public.rabai_member_portal_data(text) from public,authenticated;
revoke all on function public.rabai_member_update_profile(text,text,text) from public,authenticated;
revoke all on function public.rabai_member_submit_loan(text,numeric,text) from public,authenticated;
revoke all on function public.rabai_member_submit_payment(text,text,numeric,text,text,uuid) from public,authenticated;
revoke all on function public.rabai_admin_send_notification(text,text,uuid[]) from public,anon;
revoke all on function public.rabai_admin_process_member_request(uuid,text,text) from public,anon;
grant execute on function public.rabai_member_login(text,text) to anon;
grant execute on function public.rabai_member_logout(text) to anon;
grant execute on function public.rabai_member_portal_data(text) to anon;
grant execute on function public.rabai_member_update_profile(text,text,text) to anon;
grant execute on function public.rabai_member_submit_loan(text,numeric,text) to anon;
grant execute on function public.rabai_member_submit_payment(text,text,numeric,text,text,uuid) to anon;
grant execute on function public.rabai_admin_send_notification(text,text,uuid[]) to authenticated;
grant execute on function public.rabai_admin_process_member_request(uuid,text,text) to authenticated;

commit;
