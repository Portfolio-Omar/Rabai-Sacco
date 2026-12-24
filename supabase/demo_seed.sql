-- OPTIONAL DEMO SEED: inserts clearly marked example records.
-- These are NOT real SACCO members or payments. Safe to remove with demo_cleanup.sql.
begin;

insert into public.rabai_members
(id, member_no, full_name, phone, national_id, village, joined_on, status, notes, is_demo)
values
('d0000000-0000-4000-8000-000000000001','DEMO-001','Amina Mwakio','0712000001','DEMO-ID-001','Rabai','2026-01-12','active','Fictional demonstration member',true),
('d0000000-0000-4000-8000-000000000002','DEMO-002','Juma Kazungu','0712000002','DEMO-ID-002','Kambe','2026-02-03','active','Fictional demonstration member',true),
('d0000000-0000-4000-8000-000000000003','DEMO-003','Neema Charo','0712000003','DEMO-ID-003','Mikahani','2026-03-18','active','Fictional demonstration member',true),
('d0000000-0000-4000-8000-000000000004','DEMO-004','Salim Masha','0712000004','DEMO-ID-004','Ruruma','2026-04-08','inactive','Fictional demonstration member',true)
on conflict (id) do nothing;

insert into public.rabai_loans
(id, loan_no, member_id, principal, interest_rate, interest_method, term_weeks, approved_on, disbursed_on, due_on, status, purpose, is_demo)
values
('d1000000-0000-4000-8000-000000000001','DEMO-LN-001','d0000000-0000-4000-8000-000000000001',15000,10,'flat',12,'2026-10-01','2026-10-02','2026-12-25','active','Business stock (sample)',true),
('d1000000-0000-4000-8000-000000000002','DEMO-LN-002','d0000000-0000-4000-8000-000000000002',8000,10,'flat',8,'2026-09-10','2026-09-11','2026-11-06','cleared','Farm inputs (sample)',true)
on conflict (id) do nothing;

insert into public.rabai_ledger_entries
(id, entry_no, member_id, loan_id, entry_type, direction, amount, payment_method, reference_code, description, occurred_at, is_demo)
values
('d2000000-0000-4000-8000-000000000001','DEMO-TX-001','d0000000-0000-4000-8000-000000000001',null,'contribution','credit',1000,'mpesa','DEMO-MPESA-001','Sample weekly contribution',now() - interval '6 days',true),
('d2000000-0000-4000-8000-000000000002','DEMO-TX-002','d0000000-0000-4000-8000-000000000002',null,'contribution','credit',1500,'cash','DEMO-CASH-002','Sample weekly contribution',now() - interval '5 days',true),
('d2000000-0000-4000-8000-000000000003','DEMO-TX-003','d0000000-0000-4000-8000-000000000003',null,'contribution','credit',750,'mpesa','DEMO-MPESA-003','Sample weekly contribution',now() - interval '3 days',true),
('d2000000-0000-4000-8000-000000000004','DEMO-TX-004','d0000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000001','loan_disbursement','debit',15000,'mpesa','DEMO-DISB-001','Sample loan disbursement',now() - interval '2 days',true),
('d2000000-0000-4000-8000-000000000005','DEMO-TX-005','d0000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000002','loan_repayment','credit',1200,'cash','DEMO-REPAY-002','Sample loan repayment',now() - interval '1 day',true)
on conflict (id) do nothing;

commit;
