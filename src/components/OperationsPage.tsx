import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { RefreshCw, Wallet, ArrowDownToLine } from 'lucide-react'

type Page='Contributions'|'Withdrawals'|'Loan Applications'|'Active Loans'|'Repayments'|'Loan History'|'Transactions'|'Reports'|'Settings'
type Member={id:string;member_no:string;full_name:string}
type Loan={id:string;loan_no:string;member_id:string;principal:number;interest_rate:number;term_weeks:number;status:string;due_on:string|null;disbursed_on:string|null;created_at:string;full_name?:string;member_no?:string}
type LoanLedger={loan_id:string|null;entry_type:string;direction:string;amount:number;is_demo:boolean}
type Entry={id:string;entry_no:string;entry_type:string;direction:string;amount:number;occurred_at:string;member_name:string|null;reference_code:string|null;is_demo:boolean}
const kes=(n:number)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',maximumFractionDigits:2}).format(n||0)
const entryNo=(prefix:string)=>prefix+'-'+Date.now().toString(36).toUpperCase()
const methods=['mpesa','cash','bank','other']
export default function OperationsPage({page,selectedDate}:{page:Page;selectedDate:string}){
 const [members,setMembers]=useState<Member[]>([]),[loans,setLoans]=useState<Loan[]>([]),[entries,setEntries]=useState<Entry[]>([]),[loanLedger,setLoanLedger]=useState<LoanLedger[]>([])
 const [busy,setBusy]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [memberId,setMemberId]=useState(''),[loanId,setLoanId]=useState(''),[amount,setAmount]=useState(''),[method,setMethod]=useState('mpesa'),[reference,setReference]=useState(''),[notes,setNotes]=useState(''),[term,setTerm]=useState('4'),[purpose,setPurpose]=useState('')
 const [settings,setSettings]=useState<Record<string,any>>({}),[report,setReport]=useState<any>(null)
 const [historyFilter,setHistoryFilter]=useState('all'),[historyQuery,setHistoryQuery]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return;setBusy(true);setError('');const dayStart=new Date(selectedDate+'T00:00:00').toISOString();const nextDate=new Date(selectedDate+'T00:00:00');nextDate.setDate(nextDate.getDate()+1);const dayEnd=nextDate.toISOString()
  const [m,l,e,s,r,ll]=await Promise.all([
   supabase!.from('rabai_members').select('id,member_no,full_name').eq('status','active').eq('is_demo',false).order('full_name'),
   supabase!.from('rabai_loans').select('id,loan_no,member_id,principal,interest_rate,term_weeks,status,due_on,disbursed_on,created_at, rabai_members(full_name,member_no)').eq('is_demo',false).order('created_at',{ascending:false}),
   supabase!.from('rabai_recent_transactions').select('*').eq('is_demo',false).gte('occurred_at',dayStart).lt('occurred_at',dayEnd).order('occurred_at',{ascending:false}),
   supabase!.from('rabai_settings').select('setting_key,setting_value'),
   supabase!.from('rabai_financial_summary').select('*').single(),
   supabase!.from('rabai_ledger_entries').select('loan_id,entry_type,direction,amount,is_demo').not('loan_id','is',null).eq('is_demo',false)
  ])
  if(m.error)setError(m.error.message);else setMembers((m.data||[]) as Member[])
  if(l.error)setError(v=>v||l.error.message);else setLoans((l.data||[]).map((x:any)=>({...x,full_name:x.rabai_members?.full_name||'Member',member_no:x.rabai_members?.member_no||''})) as Loan[])
  if(e.error)setError(v=>v||e.error.message);else setEntries((e.data||[]) as Entry[])
  if(s.error)setError(v=>v||s.error.message);else setSettings(Object.fromEntries((s.data||[]).map((x:any)=>[x.setting_key,x.setting_value])))
  if(r.error)setError(v=>v||('Reports: '+r.error.message));else setReport(r.data)
  if(ll.error)setError(v=>v||('Loan balances: '+ll.error.message));else setLoanLedger((ll.data||[]) as LoanLedger[])
  setBusy(false)
 },[selectedDate])
 useEffect(()=>{void load()},[load])
 const balanceFor=(loan:Loan)=>{
  const rows=loanLedger.filter(x=>x.loan_id===loan.id&&x.direction==='credit')
  const principalPaid=rows.filter(x=>x.entry_type==='loan_principal_repayment'||x.entry_type==='loan_repayment').reduce((s,x)=>s+Number(x.amount),0)
  const interestPaid=rows.filter(x=>x.entry_type==='loan_interest_income').reduce((s,x)=>s+Number(x.amount),0)
  const principalDue=Math.max(Number(loan.principal)-principalPaid,0)
  const interestDue=Math.max(Number(loan.principal)*Number(loan.interest_rate||0)/100-interestPaid,0)
  return {principalDue,interestDue,totalDue:principalDue+interestDue}
 }
 const selectedLoan=loans.find(l=>l.id===loanId&&l.status==='active')
 const selectedBalance=selectedLoan?balanceFor(selectedLoan):null
 const reset=()=>{setAmount('');setReference('');setNotes('');setPurpose('')}
 async function postEntry(type:'contribution'|'withdrawal'|'loan_repayment',direction:'credit'|'debit'){
  if(!supabase||!memberId||!amount||Number(amount)<=0){setError('Choose a member and enter an amount greater than zero.');return}
  setSaving(true);setError('');setNotice('')
  const amt=Number(amount)
  if(type==='loan_repayment'){
   if(!loanId){setError('Select an active loan before posting a repayment.');setSaving(false);return}
   const {data:remaining,error:repaymentError}=await supabase!.rpc('rabai_post_loan_repayment',{p_loan_id:loanId,p_amount:amt,p_method:method,p_reference:reference.trim()||null})
   if(repaymentError)setError(repaymentError.message)
   else{const excess=Math.max(amt-(selectedBalance?.totalDue??0),0);setNotice(excess>0?'Loan cleared. '+kes(excess)+' has been credited to the member savings account.':'Repayment posted. Remaining loan balance: '+kes(Number(remaining)));reset();setLoanId('');await load()}
   setSaving(false);return
  }
  if(type==='withdrawal'){
   const {data:ledger,error:balErr}=await supabase!.from('rabai_ledger_entries').select('amount,direction,entry_type').eq('member_id',memberId).eq('is_demo',false)
   if(balErr){setError(balErr.message);setSaving(false);return}
   const balance=(ledger||[]).reduce((sum:any,r:any)=>sum+(r.entry_type==='contribution'&&r.direction==='credit'?Number(r.amount):r.entry_type==='withdrawal'&&r.direction==='debit'?-Number(r.amount):0),0)
   if(amt>balance){setError('Insufficient member ledger balance. Available: '+kes(balance));setSaving(false);return}
  }
  const {data:user}=await supabase!.auth.getUser()
  const {error:e}=await supabase!.from('rabai_ledger_entries').insert({entry_no:entryNo(type==='contribution'?'CON':type==='withdrawal'?'WDR':'RPT'),member_id:memberId,loan_id:null,entry_type:type,direction,amount:amt,payment_method:method,reference_code:reference.trim()||null,description:notes.trim()||null,recorded_by:user.user?.id,is_demo:false})
  if(e)setError(e.message);else{setNotice('Transaction posted successfully to the live ledger.');reset();await load()}
  setSaving(false)
 }
 async function loanAction(id:string,action:'approve'|'reject'|'disburse'){
  if(!supabase)return;setSaving(true);setError('');setNotice('')
  let result:any
  if(action==='approve') result=await supabase!.rpc('rabai_approve_loan',{p_loan_id:id})
  else if(action==='reject') result=await supabase!.rpc('rabai_reject_loan',{p_loan_id:id,p_reason:'Rejected by administrator'})
  else result=await supabase!.rpc('rabai_disburse_loan',{p_loan_id:id,p_method:method,p_reference:reference.trim()||null})
  if(result.error)setError(result.error.message)
  else{setNotice(action==='approve'?'Loan approved using the current approved interest setting.':action==='reject'?'Loan application rejected.':'Loan disbursed and recorded in the financial ledger.');setReference('');await load()}
  setSaving(false)
 }
 async function createLoan(e:React.FormEvent){
  e.preventDefault();if(!supabase||!memberId||Number(amount)<=0){setError('Select a member and enter a valid loan amount.');return}
  if(loans.some(l=>l.member_id===memberId&&l.status==='active')){setError('This member already has an active loan. The current loan must be cleared before another application.');return}
  setSaving(true);setError('');setNotice('')
  const loanNo=entryNo('RBL')
  const {error:loanError}=await supabase!.from('rabai_loans').insert({loan_no:loanNo,member_id:memberId,principal:Number(amount),interest_rate:0,interest_method:'flat',term_weeks:Number(term),status:'application',purpose:purpose.trim()||null,is_demo:false})
  if(loanError)setError(loanError.message);else{setNotice('Loan application '+loanNo+' saved. It is pending review; no money has been disbursed.');reset();setPurpose('');await load()}
  setSaving(false)
 }
 async function recordExpense(e:React.FormEvent){
  e.preventDefault();
  if(!supabase||!amount||Number(amount)<=0){setError('Enter an expense amount greater than zero.');return}
  setSaving(true);setError('');setNotice('');
  const {data:user}=await supabase.auth.getUser();
  const {error:expenseError}=await supabase.from('rabai_ledger_entries').insert({
   entry_no:entryNo('EXP'),member_id:null,loan_id:null,entry_type:'expense',direction:'debit',
   amount:Number(amount),payment_method:method,reference_code:reference.trim()||null,
   description:notes.trim()||'SACCO operating expense',recorded_by:user.user?.id,is_demo:false
  });
  if(expenseError)setError(expenseError.message);
  else{setNotice('Expense recorded in the SACCO ledger.');reset();await load()}
  setSaving(false);
 }
 async function saveSetting(key:string,value:any){
  if(!supabase)return;setSaving(true);setError('');const {data:user}=await supabase!.auth.getUser()
  const {error:e}=await supabase!.from('rabai_settings').upsert({setting_key:key,setting_value:value,updated_by:user.user?.id,description:'Updated in Rabai SACCO admin'})
  if(e)setError(e.message);else{setNotice('Setting saved.');await load()}setSaving(false)
 }
 return <div className="ops-module">
  <div className="module-toolbar"><div><h2>{page} management</h2><p>Live SACCO records · all amounts in Kenyan shillings</p></div><button className="outline-button" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
  {error&&<div className="error-banner"><strong>Could not complete</strong><span>{error}</span></div>}{notice&&<div className="ops-notice">{notice}</div>}
  {page==='Contributions'&&<><div className="ops-intro"><Wallet/><div><strong>Record member savings</strong><span>Each successful entry is posted to the permanent financial ledger.</span></div></div><form className="panel ops-form" onSubmit={e=>{e.preventDefault();void postEntry('contribution','credit')}}><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_no}</option>)}</select></label><label>Amount (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 500"/></label><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>M-Pesa / bank reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Transaction code (if applicable)"/></label><label className="wide-field">Description<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional notes"/></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Posting…':'Post contribution'}</button></div></form></>}
  {page==='Withdrawals'&&<><div className="ops-intro warning"><ArrowDownToLine/><div><strong>Record a member withdrawal</strong><span>The app checks the member's available ledger balance before posting a debit.</span></div></div><form className="panel ops-form" onSubmit={e=>{e.preventDefault();void postEntry('withdrawal','debit')}}><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_no}</option>)}</select></label><label>Amount (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount to withdraw"/></label><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>Payment reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Optional reference"/></label><label className="wide-field">Reason / notes<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Reason for withdrawal"/></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Posting…':'Post withdrawal'}</button></div></form></>}
  {['Loan Applications','Active Loans','Repayments','Loan History'].includes(page)&&<>{page==='Active Loans'&&<section className="panel ops-table borrower-outstanding"><div className="panel-heading"><div><h2>Borrowers & outstanding balances</h2><p>Live active loans · principal, unpaid flat interest and contractual due dates</p></div><span className="status-pill status-active">{loans.filter(l=>l.status==='active').length} active</span></div>{busy?<div className="module-loading">Loading borrower balances…</div>:loans.filter(l=>l.status==='active').length===0?<div className="empty-state">There are currently no active borrowers.</div>:<div className="table-scroll"><table className="member-table"><thead><tr><th>BORROWER / LOAN</th><th>PRINCIPAL BALANCE</th><th>INTEREST DUE</th><th>TOTAL TO CLEAR</th><th>DUE DATE</th><th>STATUS</th></tr></thead><tbody>{loans.filter(l=>l.status==='active').map(l=>{const b=balanceFor(l);const overdue=!!l.due_on&&l.due_on<new Date().toISOString().slice(0,10);return <tr key={l.id}><td><strong>{l.full_name}</strong><br/><small>{l.loan_no}</small></td><td>{kes(b.principalDue)}</td><td>{kes(b.interestDue)}</td><td><strong>{kes(b.totalDue)}</strong></td><td>{l.due_on?new Date(l.due_on+'T00:00:00').toLocaleDateString('en-KE'):'—'}</td><td><span className={'status-pill '+(overdue?'status-rejected':'status-active')}>{overdue?'Overdue':'On schedule'}</span></td></tr>})}</tbody></table></div>}</section>}{page==='Loan Applications'&&<form className="panel ops-form" onSubmit={createLoan}><div className="form-heading"><div><h3>New loan application</h3><p>20% flat interest · 1-month term. Loan requests are capped at 3× verified member savings and available SACCO cash. A member must clear any active loan before applying again.</p></div></div><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id} disabled={loans.some(l=>l.member_id===m.id&&l.status==='active')}>{m.full_name} · {m.member_no}{loans.some(l=>l.member_id===m.id&&l.status==='active')?' · ACTIVE LOAN':''}</option>)}</select></label><label>Requested principal (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Requested amount"/></label><label>Repayment period *<select required value={term} onChange={e=>setTerm(e.target.value)}><option value="4">1 month (4 weeks)</option></select></label><label>Reason for loan *<select required value={purpose} onChange={e=>setPurpose(e.target.value)}><option value="">Select reason</option><option value="Business">Business</option><option value="Personal">Personal</option><option value="School fees">School fees</option><option value="Medical expenses">Medical expenses</option><option value="Agriculture">Agriculture</option><option value="Other">Other</option></select></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Saving…':'Save loan application'}</button></div></form>}{page==='Repayments'&&<form className="panel ops-form" onSubmit={e=>{e.preventDefault();void postEntry('loan_repayment','credit')}}><div className="form-heading"><div><h3>Record loan repayment</h3><p>Only loans already marked active can receive repayments.</p></div></div><div className="ops-fields"><label>Borrower / active loan *<select required value={loanId} onChange={e=>{setLoanId(e.target.value);setMemberId(loans.find(l=>l.id===e.target.value)?.member_id||'');setAmount('')}}><option value="">Select borrower</option>{loans.filter(l=>l.status==='active').map(l=><option key={l.id} value={l.id}>{l.full_name} · {l.loan_no}</option>)}</select></label><label>Repayment amount (KSh) *<input type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount received"/></label><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>M-Pesa reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Transaction code"/></label></div>{selectedLoan&&selectedBalance&&<div className="repayment-quote"><div className="repayment-quote-head"><div><strong>{selectedLoan.full_name}</strong><span>{selectedLoan.loan_no} · Due {selectedLoan.due_on?new Date(selectedLoan.due_on+'T00:00:00').toLocaleDateString('en-KE'):'date not set'}</span></div><span className="status-pill status-active">Selected borrower</span></div><div className="repayment-quote-grid"><div><span>Outstanding principal</span><strong>{kes(selectedBalance.principalDue)}</strong></div><div><span>Unpaid interest</span><strong>{kes(selectedBalance.interestDue)}</strong></div><div className="repayment-total"><span>Total balance to clear</span><strong>{kes(selectedBalance.totalDue)}</strong></div></div><p>Repayments are allocated to unpaid interest first, then principal. Any amount above the settlement balance is automatically transferred to member savings.</p><div className="repayment-overpayment"><span>Extra amount to savings if this payment exceeds the loan balance</span><strong>{kes(Math.max(Number(amount||0)-selectedBalance.totalDue,0))}</strong></div></div>}<div className="form-actions"><button className="primary-button" disabled={saving||!loans.some(l=>l.status==='active')}>{saving?'Posting…':'Post loan repayment'}</button></div></form>}{page==='Loan Applications'&&<section className="panel ops-table"><div className="panel-heading"><div><h2>Loan applications & approvals</h2><p>Review submitted applications, approve or reject them, then record disbursement.</p></div></div><div className="ops-fields"><label>Disbursement method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>Disbursement reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Optional M-Pesa / bank code"/></label></div>{busy?<div className="module-loading">Loading…</div>:<div className="loan-workflow-grid">{loans.filter(l=>['application','approved'].includes(l.status)).map(l=><article className="loan-workflow-card" key={l.id}><div className="loan-card-top"><div><strong>{l.loan_no}</strong><span>{l.full_name}</span></div><span className={'status-pill status-'+l.status}>{l.status.replace('_',' ')}</span></div><div className="loan-card-amount">{kes(Number(l.principal))}</div><div className="loan-card-meta"><span>Period: {l.term_weeks===4?'1 month':`${l.term_weeks} weeks`}</span><span>Due: {l.due_on?new Date(l.due_on+'T00:00:00').toLocaleDateString('en-KE'):'Not disbursed'}</span></div><div className="loan-card-actions">{l.status==='application'?<><button type="button" className="primary-button" disabled={saving} onClick={()=>void loanAction(l.id,'approve')}>Approve application</button><button type="button" className="text-button" disabled={saving} onClick={()=>void loanAction(l.id,'reject')}>Reject</button></>:<button type="button" className="primary-button" disabled={saving} onClick={()=>void loanAction(l.id,'disburse')}>Disburse loan</button>}</div></article>)}</div>}</section>}{page==='Loan History'&&<section className="panel ops-table"><div className="panel-heading"><div><h2>Complete loan register</h2><p>{loans.length} live loan records · includes disbursed, cleared, rejected and pending loans</p></div><button className="outline-button" type="button" onClick={()=>void load()}><RefreshCw size={14}/> Refresh</button></div><div className="loan-history-filters"><label>Filter by status<select value={historyFilter} onChange={e=>setHistoryFilter(e.target.value)}><option value="all">All loan records</option><option value="disbursed">Disbursed (active + cleared)</option><option value="active">Active / outstanding</option><option value="cleared">Cleared</option><option value="rejected">Rejected</option><option value="application">Pending applications</option><option value="approved">Approved, not disbursed</option><option value="written_off">Written off</option></select></label><label>Search borrower or loan number<input value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} placeholder="Name or loan number"/></label></div>{busy?<div className="module-loading">Loading loan history…</div>:<div className="loan-history-list">{loans.filter(l=>{const matchesStatus=historyFilter==='all'||(historyFilter==='disbursed'?['active','cleared'].includes(l.status):l.status===historyFilter);const q=historyQuery.trim().toLowerCase();return matchesStatus&&(!q||(l.loan_no+' '+(l.full_name||'')+' '+(l.member_no||'')).toLowerCase().includes(q))}).map(l=><article className="loan-history-row" key={l.id}><div className="loan-history-main"><div><strong>{l.loan_no}</strong><span>{l.full_name}{l.member_no?' · '+l.member_no:''}</span></div><span className={'status-pill status-'+l.status}>{l.status.replace('_',' ')}</span></div><div className="loan-history-details"><div><small>Principal</small><strong>{kes(Number(l.principal))}</strong></div><div><small>Interest</small><strong>{Number(l.interest_rate||0)}%</strong></div><div><small>Term</small><strong>{l.term_weeks===4?'1 month':l.term_weeks+' weeks'}</strong></div><div><small>Applied</small><strong>{l.created_at?new Date(l.created_at).toLocaleDateString('en-KE'):'—'}</strong></div><div><small>Disbursed</small><strong>{l.disbursed_on?new Date(l.disbursed_on+'T00:00:00').toLocaleDateString('en-KE'):'—'}</strong></div><div><small>Due date</small><strong>{l.due_on?new Date(l.due_on+'T00:00:00').toLocaleDateString('en-KE'):'—'}</strong></div></div></article>)}{loans.filter(l=>{const matchesStatus=historyFilter==='all'||(historyFilter==='disbursed'?['active','cleared'].includes(l.status):l.status===historyFilter);const q=historyQuery.trim().toLowerCase();return matchesStatus&&(!q||(l.loan_no+' '+(l.full_name||'')+' '+(l.member_no||'')).toLowerCase().includes(q))}).length===0&&<div className="empty-state"><strong>No matching loans</strong><span>Change the status filter or search term.</span></div>}</div>}</section>}</>}
  {page==='Transactions'&&<section className="panel ops-table"><div className="panel-heading"><div><h2>Financial ledger</h2><p>Posted live ledger transactions for {selectedDate}</p></div></div>{busy?<div className="module-loading">Loading…</div>:entries.filter(x=>x.occurred_at.slice(0,10)===selectedDate).length?<div className="table-scroll"><table className="member-table"><thead><tr><th>REFERENCE</th><th>DATE</th><th>MEMBER</th><th>TYPE</th><th>METHOD / CODE</th><th>AMOUNT</th></tr></thead><tbody>{entries.filter(x=>x.occurred_at.slice(0,10)===selectedDate).map(x=><tr key={x.id}><td>{x.entry_no}</td><td>{new Date(x.occurred_at).toLocaleDateString('en-KE')}</td><td>{x.member_name||'—'}</td><td>{x.entry_type.replaceAll('_',' ')}</td><td>{x.reference_code||'—'}</td><td>{x.direction==='credit'?'+':'−'}{kes(Number(x.amount))}</td></tr>)}</tbody></table></div>:<div className="empty-state">No live ledger entries yet.</div>}</section>}
  {page==='Reports'&&<><div className="ops-kpis">
   <article><span>Total savings</span><strong>{kes(Number(report?.total_savings||0))}</strong></article>
   <article><span>Loan portfolio · principal</span><strong>{kes(Number(report?.loan_portfolio||0))}</strong></article>
   <article><span>Cash available movement*</span><strong>{kes(Number(report?.cash_available_movement||0))}</strong></article>
   <article><span>Interest income collected</span><strong>{kes(Number(report?.interest_collected||0))}</strong></article>
   <article><span>Expected interest</span><strong>{kes(Number(report?.expected_interest||0))}</strong></article>
   <article><span>Total disbursements</span><strong>{kes(Number(report?.total_disbursements||0))}</strong></article>
   <article><span>Total repayments</span><strong>{kes(Number(report?.total_repayments||0))}</strong></article>
   <article><span>Active loans</span><strong>{Number(report?.active_loans||0)}</strong></article>
   <article><span>PAR · overdue principal</span><strong>{kes(Number(report?.par||0))}</strong></article>
   <article><span>Net surplus</span><strong>{kes(Number(report?.net_surplus||0))}</strong></article>
  </div>
  <section className="panel ops-form"><div className="form-heading"><div><h3>Record SACCO expense</h3><p>Expenses reduce available cash and are deducted from collected interest when calculating net surplus.</p></div></div>
   <form onSubmit={recordExpense}><div className="ops-fields">
    <label>Expense amount (KSh) *<input type="number" min="0.01" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 1500"/></label>
    <label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label>
    <label>Receipt / transaction reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Optional receipt number"/></label>
    <label>Expense description *<input required value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Rent, stationery, transport…"/></label>
   </div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Saving…':'Record expense'}</button></div></form>
  </section>
  <section className="panel ops-table"><div className="panel-heading"><div><h2>Financial breakdown</h2><p>All-time totals from live ledger entries and outstanding live loans. Demo records excluded.</p></div></div>
   {busy?<div className="module-loading">Loading financial report…</div>:<div className="snapshot-list">
    <div><span>Member contributions</span><strong>{kes(Number(report?.total_contributions||0))}</strong></div>
    <div><span>Member withdrawals</span><strong>{kes(Number(report?.total_withdrawals||0))}</strong></div>
    <div><span>Principal outstanding</span><strong>{kes(Number(report?.loan_portfolio||0))}</strong></div>
    <div><span>Interest collected</span><strong>{kes(Number(report?.interest_collected||0))}</strong></div>
    <div><span>Interest still expected on active loans</span><strong>{kes(Number(report?.expected_interest||0))}</strong></div>
    <div><span>Operating expenses recorded</span><strong>{kes(Number(report?.expenses||0))}</strong></div>
    <div><span>Overdue principal (PAR)</span><strong>{kes(Number(report?.par||0))}</strong></div>
    <div><span>Pending applications</span><strong>{Number(report?.pending_applications||0)}</strong></div>
    <div><span>Approved, awaiting disbursement</span><strong>{Number(report?.approved_loans||0)}</strong></div>
    <div><span>Ledger entries</span><strong>{Number(report?.ledger_entries||0)}</strong></div>
   </div>}
   <p className="settings-warning">*Cash available movement = contributions + repayments − withdrawals − loan disbursements − recorded expenses. This is a movement estimate, not a bank balance; opening cash must be added separately. PAR is overdue principal on active loans past their due date. Net surplus = interest actually collected − recorded expenses. Expected interest is not counted as income.</p>
  </section></>}
  {page==='Settings'&&<section className="panel ops-form"><div className="form-heading"><div><h3>Approved SACCO policy settings</h3><p>The loan ceiling is fixed at 3× verified savings and is also capped by available SACCO cash. Enter the actual opening cash balance before issuing loans.</p></div></div><div className="ops-fields"><label>Weekly minimum contribution (KSh)<input type="number" min="0" value={settings.minimum_weekly_contribution?.amount??0} onChange={e=>setSettings((s:any)=>({...s,minimum_weekly_contribution:{amount:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('minimum_weekly_contribution',settings.minimum_weekly_contribution)}>Save minimum</button></label><label>Loan multiplier (fixed policy)<input type="text" value="3× verified savings" readOnly/><small>Fixed by SACCO lending rule; cannot be increased in Settings.</small></label><label>Opening SACCO cash balance (KSh)<input type="number" min="0" step="0.01" value={settings.opening_cash_balance?.amount??0} onChange={e=>setSettings((s:any)=>({...s,opening_cash_balance:{amount:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('opening_cash_balance',settings.opening_cash_balance)}>Save opening cash</button></label><label>Loan interest rate (%)<input type="number" min="0" step="0.1" value={settings.loan_interest?.rate??0} onChange={e=>setSettings((s:any)=>({...s,loan_interest:{...s.loan_interest,rate:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('loan_interest',settings.loan_interest)}>Save interest</button></label><label>Default loan term (weeks; 4 weeks = 1 month)<input type="number" min="1" max="104" value={settings.loan_term_weeks?.value??4} onChange={e=>setSettings((s:any)=>({...s,loan_term_weeks:{value:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('loan_term_weeks',settings.loan_term_weeks)}>Save term</button></label></div><p className="settings-warning">These values are not legal or financial recommendations. Enter only policy values formally approved by Rabai SACCO. Interest method remains flat unless the database policy is changed deliberately.</p></section>}
 </div>
}
