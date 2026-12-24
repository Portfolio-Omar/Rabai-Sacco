-- All-time Rabai SACCO financial position and portfolio summary.
-- Uses live ledger rows only. Does not invent opening cash or expense/profit figures.
begin;

create or replace view public.rabai_financial_summary
with (security_invoker = true)
as
with ledger as (
  select
    coalesce(sum(amount) filter (where entry_type='contribution' and direction='credit'),0) as total_contributions,
    coalesce(sum(amount) filter (where entry_type='withdrawal' and direction='debit'),0) as total_withdrawals,
    coalesce(sum(amount) filter (where entry_type='loan_repayment' and direction='credit'),0) as total_repayments,
    coalesce(sum(amount) filter (where entry_type='loan_disbursement' and direction='debit'),0) as total_disbursements,
    count(*) as ledger_entries
  from public.rabai_ledger_entries
  where not is_demo
),
portfolio as (
  select
    count(*) filter (where l.status='active') as active_loans,
    count(*) filter (where l.status='application') as pending_applications,
    count(*) filter (where l.status='approved') as approved_loans,
    coalesce(sum(l.principal) filter (where l.status='active'),0) as active_principal,
    coalesce(sum(greatest(
      round(l.principal * (1 + l.interest_rate / 100),2) -
      coalesce((select sum(e.amount)
        from public.rabai_ledger_entries e
        where e.loan_id=l.id and e.entry_type='loan_repayment'
          and e.direction='credit' and not e.is_demo),0),0
    )) filter (where l.status='active'),0) as active_total_outstanding
  from public.rabai_loans l
  where not l.is_demo
)
select
  ledger.total_contributions,
  ledger.total_withdrawals,
  ledger.total_repayments,
  ledger.total_disbursements,
  (ledger.total_contributions + ledger.total_repayments -
   ledger.total_withdrawals - ledger.total_disbursements) as net_cash_movement,
  ledger.ledger_entries,
  portfolio.active_loans,
  portfolio.pending_applications,
  portfolio.approved_loans,
  portfolio.active_principal,
  portfolio.active_total_outstanding
from ledger cross join portfolio;

grant select on public.rabai_financial_summary to authenticated;

commit;
