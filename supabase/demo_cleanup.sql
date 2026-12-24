-- Removes ONLY the clearly labelled demo records inserted by demo_seed.sql.
begin;
delete from public.rabai_ledger_entries where is_demo = true;
delete from public.rabai_guarantors where is_demo = true;
delete from public.rabai_loans where is_demo = true;
delete from public.rabai_members where is_demo = true;
commit;
