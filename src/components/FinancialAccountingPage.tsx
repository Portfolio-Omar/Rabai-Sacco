import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { RefreshCw, FileSpreadsheet, FileText, TrendingUp, TrendingDown, Wallet, Landmark, HandCoins, Receipt, ShieldCheck } from 'lucide-react'

type LedgerRow={id:string;entry_no:string;occurred_at:string;entry_type:string;direction:string;amount:number;payment_method:string|null;reference_code:string|null;description:string|null;member_id:string|null;loan_id:string|null}
type Summary=Record<string,number|string|null>
const kes=(n:number)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',maximumFractionDigits:2}).format(Number(n||0))
const monthNow=()=>new Date().toISOString().slice(0,7)
const startOf=(m:string)=>new Date(m+'-01T00:00:00').toISOString()
const endOf=(m:string)=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo,1).toISOString()}
const pretty=(v:string)=>v.replaceAll('_',' ').replace(/\\b\\w/g,c=>c.toUpperCase())
export default function FinancialAccountingPage(){
 const [month,setMonth]=useState(monthNow()),[rows,setRows]=useState<LedgerRow[]>([]),[summary,setSummary]=useState<Summary|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  const [ledger,report]=await Promise.all([
   supabase.from('rabai_ledger_entries').select('id,entry_no,occurred_at,entry_type,direction,amount,payment_method,reference_code,description,member_id,loan_id').eq('is_demo',false).gte('occurred_at',startOf(month)).lt('occurred_at',endOf(month)).order('occurred_at',{ascending:false}),
   supabase.from('rabai_financial_summary').select('*').single()
  ])
  if(ledger.error)setError(ledger.error.message);else setRows((ledger.data||[]) as LedgerRow[])
  if(report.error)setError(v=>v||report.error.message);else setSummary(report.data as Summary)
  setLoading(false)
 },[month])
 useEffect(()=>{void load()},[load])
 const totals=useMemo(()=>{
  const sum=(fn:(r:LedgerRow)=>boolean)=>rows.filter(fn).reduce((n,r)=>n+Number(r.amount||0),0)
  const contributions=sum(r=>r.entry_type==='contribution'&&r.direction==='credit')
  const withdrawals=sum(r=>r.entry_type==='withdrawal'&&r.direction==='debit')
  const repayments=sum(r=>['loan_repayment','loan_principal_repayment','loan_interest_income'].includes(r.entry_type)&&r.direction==='credit')
  const disbursements=sum(r=>r.entry_type==='loan_disbursement'&&r.direction==='debit')
  const interest=sum(r=>r.entry_type==='loan_interest_income'&&r.direction==='credit')
  const expenses=sum(r=>r.entry_type==='expense'&&r.direction==='debit')
  const legacyRepayments=sum(r=>r.entry_type==='loan_repayment'&&r.direction==='credit')
  const operatingIncome=interest+legacyRepayments
  return {contributions,withdrawals,repayments,disbursements,interest,legacyRepayments,expenses,operatingIncome,net:operatingIncome-expenses,entries:rows.length}
 },[rows])
 const reportValue=(key:string)=>Number(summary?.[key]||0)
 const profit=reportValue('net_surplus')
 const status=profit>0?'Operating surplus':profit<0?'Operating deficit':'Break-even'
 const exportExcel=()=>{
  const lines=[['RABAI SACCO - FINANCIAL & ACCOUNTING REPORT'],['Period',month],[],['FINANCIAL POSITION (ALL TIME)'],['Metric','Amount (KES)'],['Member savings liability',reportValue('total_savings')],['Loan portfolio principal',reportValue('loan_portfolio')],['Interest income collected',reportValue('interest_collected')],['Operating expenses',reportValue('expenses')],['Net operating surplus',profit],['Cash movement estimate',reportValue('cash_available_movement')],['Overdue principal / PAR',reportValue('par')],[],['SELECTED MONTH ACTIVITY'],['Metric','Amount (KES)'],['Contributions',totals.contributions],['Withdrawals',totals.withdrawals],['Loan repayments received',totals.repayments],['Loan disbursements',totals.disbursements],['Interest income identified in ledger',totals.interest],['Legacy repayment entries (interest split not available)',totals.legacyRepayments],['Expenses',totals.expenses],[],['TRANSACTION LEDGER'],['Entry number','Date','Type','Direction','Amount (KES)','Method','Reference','Description','Member ID','Loan ID'],...rows.map(r=>[r.entry_no,new Date(r.occurred_at).toISOString(),pretty(r.entry_type),r.direction,r.amount,r.payment_method||'',r.reference_code||'',r.description||'',r.member_id||'',r.loan_id||''])]
  const csv=lines.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n')
  const blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8;'})
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rabai-financial-report-'+month+'.csv';a.click();URL.revokeObjectURL(url)
 }
 return <div className="finance-center">
  <section className="finance-hero"><div><span className="finance-kicker">FINANCE · ACCOUNTING · CONTROL</span><h2>Financial & Accounting Center</h2><p>Understand the SACCO's financial health using posted, non-demo ledger records.</p></div><div className="finance-hero-icon"><Landmark size={30}/></div></section>
  <div className="finance-toolbar"><label>Monthly activity period<input type="month" value={month} max={monthNow()} onChange={e=>setMonth(e.target.value)}/></label><div><button className="outline-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button><button className="outline-button" onClick={exportExcel}><FileSpreadsheet size={15}/> Export Excel (CSV)</button><button className="primary-button" onClick={()=>window.print()}><FileText size={15}/> Export PDF</button></div></div>
  {error&&<div className="error-banner"><strong>Financial data could not be fully loaded</strong><span>{error}</span></div>}
  <section className={'finance-profit '+(profit<0?'negative':profit>0?'positive':'neutral')}><div><span>ALL-TIME OPERATING RESULT</span><strong>{loading?'Loading…':kes(profit)}</strong><small>{status} · interest income actually collected less recorded operating expenses</small></div><div className="finance-profit-status">{profit<0?<TrendingDown/>:<TrendingUp/>}{status}</div></section>
  <div className="finance-kpi-grid">
   <article><span><Wallet size={16}/> Member savings liability</span><strong>{kes(reportValue('total_savings'))}</strong><small>Net member contributions less withdrawals</small></article>
   <article><span><HandCoins size={16}/> Loan portfolio</span><strong>{kes(reportValue('loan_portfolio'))}</strong><small>Outstanding loan principal</small></article>
   <article><span><TrendingUp size={16}/> Interest income collected</span><strong>{kes(reportValue('interest_collected'))}</strong><small>Recognized interest received</small></article>
   <article><span><Receipt size={16}/> Operating expenses</span><strong>{kes(reportValue('expenses'))}</strong><small>Expenses posted to the ledger</small></article>
   <article><span><Landmark size={16}/> Cash movement estimate</span><strong>{kes(reportValue('cash_available_movement'))}</strong><small>Movement estimate, not verified bank balance</small></article>
   <article><span><ShieldCheck size={16}/> Portfolio at risk (PAR)</span><strong>{kes(reportValue('par'))}</strong><small>Overdue principal on active loans</small></article>
  </div>
  <section className="panel finance-panel"><div className="panel-heading"><div><h2>Monthly cash activity</h2><p>Selected month · {month} · actual posted ledger entries</p></div><span className="finance-entry-count">{totals.entries} entries</span></div><div className="finance-month-grid">
   <div><small>Member contributions</small><strong>{kes(totals.contributions)}</strong></div><div><small>Member withdrawals</small><strong>{kes(totals.withdrawals)}</strong></div><div><small>Loan repayments received</small><strong>{kes(totals.repayments)}</strong></div><div><small>Loan disbursements</small><strong>{kes(totals.disbursements)}</strong></div><div><small>Expenses</small><strong>{kes(totals.expenses)}</strong></div><div><small>Interest split in ledger</small><strong>{kes(totals.interest)}</strong></div>
  </div></section>
  <section className="panel finance-panel"><div className="panel-heading"><div><h2>Accounting interpretation</h2><p>Keep cash flow, member funds and income separate.</p></div></div><div className="finance-explain-grid"><article><strong>Income / surplus</strong><p>Interest income actually collected is income. Operating expenses reduce it. Contributions and loan principal repayments are not profit.</p></article><article><strong>Member savings</strong><p>Member savings are amounts owed to members, not SACCO profit. Withdrawals reduce this liability.</p></article><article><strong>Loan portfolio</strong><p>Outstanding principal is an asset/receivable, not revenue. Expected future interest is not treated as income until collected.</p></article><article><strong>Cash position</strong><p>Cash movement is an estimate based on recorded inflows and outflows. Reconcile it against bank, M-Pesa and physical cash balances.</p></article></div>
   <p className="settings-warning">Accounting note: older loan_repayment entries may not contain an interest/principal split. The existing all-time surplus follows the SACCO report's recorded interest_collected calculation. This management report is not an audited financial statement. Enter the actual opening cash balance in Settings and reconcile accounts regularly.</p>
  </section>
  <section className="panel finance-panel finance-ledger"><div className="panel-heading"><div><h2>Monthly transaction ledger</h2><p>Every transaction included in the selected month's export.</p></div></div>{loading?<div className="module-loading">Loading transactions…</div>:rows.length?<div className="table-scroll"><table className="member-table"><thead><tr><th>DATE</th><th>ENTRY</th><th>TYPE</th><th>FLOW</th><th>METHOD / REF</th><th>AMOUNT</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{new Date(r.occurred_at).toLocaleDateString('en-KE')}</td><td>{r.entry_no}</td><td>{pretty(r.entry_type)}</td><td>{r.direction==='credit'?'Inflow':'Outflow'}</td><td>{r.payment_method||'—'} · {r.reference_code||'—'}</td><td>{kes(Number(r.amount))}</td></tr>)}</tbody></table></div>:<div className="empty-state"><strong>No transactions for this month</strong><span>Choose another month or post a transaction.</span></div>}</section>
 </div>
}
