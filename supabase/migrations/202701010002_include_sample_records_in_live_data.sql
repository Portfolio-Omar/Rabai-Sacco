-- Promote existing sample records into the live dataset as requested.
-- This changes reporting classification only; it does not create transactions or balances.
begin;

update public.rabai_members set is_demo = false where is_demo = true;
update public.rabai_loans set is_demo = false where is_demo = true;
update public.rabai_guarantors set is_demo = false where is_demo = true;
update public.rabai_ledger_entries set is_demo = false where is_demo = true;

commit;

notify pgrst, 'reload schema';
