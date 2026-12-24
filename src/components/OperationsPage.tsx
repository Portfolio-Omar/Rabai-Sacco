import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { RefreshCw, Wallet, ArrowDownToLine, HandCoins, ReceiptText, FileBarChart, Settings2 } from 'lucide-react'

type Page='Contributions'|'Withdrawals'|'Loans'|'Transactions'|'Reports'|'Settings'
type Member={id:string;member_no:string;full_name:string}
type Loan={id:string;loan_no:string;member_id:string;principal:number;term_weeks:number;status:string;due_on:string|null;full_name?:string}
type Entry={id:string;entry_no:string;entry_type:string;direction:string;amount:number;occurred_at:string;member_name:string|null;reference_code:string|null;is_demo:boolean}
const kes=(n:number)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',maximumFractionDigits:2}).format(n||0)
const entryNo=(prefix:string)=>prefix+'-'+Date.now().toString(36).toUpperCase()
const methods=['mpesa','cash','bank','other']
export default function OperationsPage({page}:{page:Page}){
 const [members,setMembers]=useState<Member[]>([]),[loans,setLoans]=useState<Loan[]>([]),[entries,setEntries]=useState<Entry[]>([])
 const [busy,setBusy]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [memberId,setMemberId]=useState(''),[loanId,setLoanId]=useState(''),[amount,setAmount]=useState(''),[method,setMethod]=useState('mpesa'),[reference,setReference]=useState(''),[notes,setNotes]=useState(''),[term,setTerm]=useState('12'),[purpose,setPurpose]=useState('')
 const [settings,setSettings]=useState<Record<string,any>>({})
 const load=useCallback(async()=>{
  if(!supabase)return;setBusy(true);setError('')
  const [m,l,e,s]=await Promise.all([
   supabase!.from('rabai_members').select('id,member_no,full_name').eq('status','active').eq('is_demo',false).order('full_name'),
   supabase!.from('rabai_loans').select('id,loan_no,member_id,principal,term_weeks,status,due_on, rabai_members(full_name)').eq('is_demo',false).order('created_at',{ascending:false}),
   supabase!.from('rabai_recent_transactions').select('*').eq('is_demo',false).order('occurred_at',{ascending:false}).limit(200),
   supabase!.from('rabai_settings').select('setting_key,setting_value')
  ])
  if(m.error)setError(m.error.message);else setMembers((m.data||[]) as Member[])
  if(l.error)setError(v=>v||l.error.message);else setLoans((l.data||[]).map((x:any)=>({...x,full_name:x.rabai_members?.full_name||'Member'})) as Loan[])
  if(e.error)setError(v=>v||e.error.message);else setEntries((e.data||[]) as Entry[])
  if(s.error)setError(v=>v||s.error.message);else setSettings(Object.fromEntries((s.data||[]).map((x:any)=>[x.setting_key,x.setting_value])))
  setBusy(false)
 },[])
 useEffect(()=>{void load()},[load])
 const reset=()=>{setAmount('');setReference('');setNotes('');setPurpose('')}
 async function postEntry(type:'contribution'|'withdrawal'|'loan_repayment',direction:'credit'|'debit'){
  if(!supabase||!memberId||!amount||Number(amount)<=0){setError('Choose a member and enter an amount greater than zero.');return}
  setSaving(true);setError('');setNotice('')
  const amt=Number(amount)
  if(type==='withdrawal'){
   const {data:ledger,error:balErr}=await supabase!.from('rabai_ledger_entries').select('amount,direction,entry_type').eq('member_id',memberId).eq('is_demo',false)
   if(balErr){setError(balErr.message);setSaving(false);return}
   const balance=(ledger||[]).reduce((sum:any,r:any)=>sum+(r.direction==='credit'?Number(r.amount):-Number(r.amount)),0)
   if(amt>balance){setError('Insufficient member ledger balance. Available: '+kes(balance));setSaving(false);return}
  }
  const {data:user}=await supabase!.auth.getUser()
  const {error:e}=await supabase!.from('rabai_ledger_entries').insert({entry_no:entryNo(type==='contribution'?'CON':type==='withdrawal'?'WDR':'RPT'),member_id:memberId,loan_id:type==='loan_repayment'?loanId||null:null,entry_type:type,direction,amount:amt,payment_method:method,reference_code:reference.trim()||null,description:notes.trim()||null,recorded_by:user.user?.id,is_demo:false})
  if(e)setError(e.message);else{setNotice('Transaction posted successfully to the live ledger.');reset();await load()}
  setSaving(false)
 }
 async function createLoan(e:React.FormEvent){
  e.preventDefault();if(!supabase||!memberId||Number(amount)<=0){setError('Select a member and enter a valid loan amount.');return}
  setSaving(true);setError('');setNotice('')
  const loanNo=entryNo('RBL')
  const {error:e}=await supabase!.from('rabai_loans').insert({loan_no:loanNo,member_id:memberId,principal:Number(amount),interest_rate:0,interest_method:'flat',term_weeks:Number(term),status:'application',purpose:purpose.trim()||null,is_demo:false})
  if(e)setError(e.message);else{setNotice('Loan application '+loanNo+' saved. It is pending review; no money has been disbursed.');reset();setPurpose('');await load()}
  setSaving(false)
 }
 async function saveSetting(key:string,value:any){
  if(!supabase)return;setSaving(true);setError('');const {data:user}=await supabase!.auth.getUser()
  const {error:e}=await supabase!.from('rabai_settings').upsert({setting_key:key,setting_value:value,updated_by:user.user?.id,description:'Updated in Rabai SACCO admin'})
  if(e)setError(e.message);else{setNotice('Setting saved.');await load()}setSaving(false)
 }
 const totals=entries.reduce((a,e)=>{if(e.entry_type==='contribution'&&e.direction==='credit')a.contributions+=Number(e.amount);if(e.entry_type==='withdrawal'&&e.direction==='debit')a.withdrawals+=Number(e.amount);if(e.entry_type==='loan_repayment'&&e.direction==='credit')a.repayments+=Number(e.amount);return a},{contributions:0,withdrawals:0,repayments:0})
 const titleIcon=page==='Contributions'?Wallet:page==='Withdrawals'?ArrowDownToLine:page==='Loans'?HandCoins:page==='Transactions'?ReceiptText:page==='Reports'?FileBarChart:Settings2
 const Icon=titleIcon
 return <div className="ops-module">
  <div className="module-toolbar"><div><h2>{page} management</h2><p>Live SACCO records · all amounts in Kenyan shillings</p></div><button className="outline-button" onClick={()=>void load()}><RefreshCw size={15}/> Refresh</button></div>
  {error&&<div className="error-banner"><strong>Could not complete</strong><span>{error}</span></div>}{notice&&<div className="ops-notice">{notice}</div>}
  {page==='Contributions'&&<><div className="ops-intro"><Wallet/><div><strong>Record member savings</strong><span>Each successful entry is posted to the permanent financial ledger.</span></div></div><form className="panel ops-form" onSubmit={e=>{e.preventDefault();void postEntry('contribution','credit')}}><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_no}</option>)}</select></label><label>Amount (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 500"/></label><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>M-Pesa / bank reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Transaction code (if applicable)"/></label><label className="wide-field">Description<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Optional notes"/></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Posting…':'Post contribution'}</button></div></form></>}
  {page==='Withdrawals'&&<><div className="ops-intro warning"><ArrowDownToLine/><div><strong>Record a member withdrawal</strong><span>The app checks the member's available ledger balance before posting a debit.</span></div></div><form className="panel ops-form" onSubmit={e=>{e.preventDefault();void postEntry('withdrawal','debit')}}><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_no}</option>)}</select></label><label>Amount (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount to withdraw"/></label><label>Payment method<select value={method} onChange={e=>setMethod(e.target.value)}>{methods.map(x=><option key={x} value={x}>{x.toUpperCase()}</option>)}</select></label><label>Payment reference<input value={reference} onChange={e=>setReference(e.target.value)} placeholder="Optional reference"/></label><label className="wide-field">Reason / notes<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Reason for withdrawal"/></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Posting…':'Post withdrawal'}</button></div></form></>}
  {page==='Loans'&&<><form className="panel ops-form" onSubmit={createLoan}><div className="form-heading"><div><h3>New loan application</h3><p>Applications are saved as pending; approval and disbursement are separate controls.</p></div></div><div className="ops-fields"><label>Member *<select required value={memberId} onChange={e=>setMemberId(e.target.value)}><option value="">Select member</option>{members.map(m=><option key={m.id} value={m.id}>{m.full_name} · {m.member_no}</option>)}</select></label><label>Requested principal (KSh) *<input type="number" min="1" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Requested amount"/></label><label>Term (weeks) *<input type="number" min="1" max="104" required value={term} onChange={e=>setTerm(e.target.value)}/></label><label>Purpose<input value={purpose} onChange={e=>setPurpose(e.target.value)} placeholder="Loan purpose"/></label></div><div className="form-actions"><button className="primary-button" disabled={saving}>{saving?'Saving…':'Save loan application'}</button></div></form><section className="panel ops-table"><div className="panel-heading"><div><h2>Loan register</h2><p>{loans.length} live applications and loans</p></div></div>{busy?<div className="module-loading">Loading…</div>:<div className="table-scroll"><table className="member-table"><thead><tr><th>LOAN</th><th>MEMBER</th><th>PRINCIPAL</th><th>TERM</th><th>STATUS</th></tr></thead><tbody>{loans.map(l=><tr key={l.id}><td>{l.loan_no}</td><td>{l.full_name}</td><td>{kes(Number(l.principal))}</td><td>{l.term_weeks} weeks</td><td><span className="status-pill">{l.status.replace('_',' ')}</span></td></tr>)}</tbody></table></div>}</section></>}
  {page==='Transactions'&&<section className="panel ops-table"><div className="panel-heading"><div><h2>Financial ledger</h2><p>Append-only record of live posted transactions</p></div></div>{busy?<div className="module-loading">Loading…</div>:entries.length?<div className="table-scroll"><table className="member-table"><thead><tr><th>REFERENCE</th><th>DATE</th><th>MEMBER</th><th>TYPE</th><th>METHOD / CODE</th><th>AMOUNT</th></tr></thead><tbody>{entries.map(x=><tr key={x.id}><td>{x.entry_no}</td><td>{new Date(x.occurred_at).toLocaleDateString('en-KE')}</td><td>{x.member_name||'—'}</td><td>{x.entry_type.replaceAll('_',' ')}</td><td>{x.reference_code||'—'}</td><td>{x.direction==='credit'?'+':'−'}{kes(Number(x.amount))}</td></tr>)}</tbody></table></div>:<div className="empty-state">No live ledger entries yet.</div>}</section>}
  {page==='Reports'&&<><div className="ops-kpis"><article><span>Total contributions</span><strong>{kes(totals.contributions)}</strong></article><article><span>Total withdrawals</span><strong>{kes(totals.withdrawals)}</strong></article><article><span>Loan repayments</span><strong>{kes(totals.repayments)}</strong></article><article><span>Ledger entries loaded</span><strong>{entries.length}</strong></article></div><section className="panel ops-table"><div className="panel-heading"><div><h2>Live financial activity</h2><p>Totals from the latest 200 live ledger entries, not demo records</p></div></div><div className="table-scroll"><table className="member-table"><thead><tr><th>DATE</th><th>MEMBER</th><th>TRANSACTION</th><th>AMOUNT</th></tr></thead><tbody>{entries.map(x=><tr key={x.id}><td>{new Date(x.occurred_at).toLocaleDateString('en-KE')}</td><td>{x.member_name||'—'}</td><td>{x.entry_type.replaceAll('_',' ')}</td><td>{x.direction==='credit'?'+':'−'}{kes(Number(x.amount))}</td></tr>)}</tbody></table></div></section></>}
  {page==='Settings'&&<section className="panel ops-form"><div className="form-heading"><div><h3>Approved SACCO policy settings</h3><p>Confirm these values against the SACCO constitution and approved resolutions before use.</p></div></div><div className="ops-fields"><label>Weekly minimum contribution (KSh)<input type="number" min="0" value={settings.minimum_weekly_contribution?.amount??0} onChange={e=>setSettings((s:any)=>({...s,minimum_weekly_contribution:{amount:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('minimum_weekly_contribution',settings.minimum_weekly_contribution)}>Save minimum</button></label><label>Loan multiplier<input type="number" min="0" step="0.1" value={settings.loan_multiplier?.value??0} onChange={e=>setSettings((s:any)=>({...s,loan_multiplier:{value:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('loan_multiplier',settings.loan_multiplier)}>Save multiplier</button></label><label>Loan interest rate (%)<input type="number" min="0" step="0.1" value={settings.loan_interest?.rate??0} onChange={e=>setSettings((s:any)=>({...s,loan_interest:{...s.loan_interest,rate:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('loan_interest',settings.loan_interest)}>Save interest</button></label><label>Default loan term (weeks)<input type="number" min="1" max="104" value={settings.loan_term_weeks?.value??12} onChange={e=>setSettings((s:any)=>({...s,loan_term_weeks:{value:Number(e.target.value)}}))}/><button type="button" className="text-button" onClick={()=>void saveSetting('loan_term_weeks',settings.loan_term_weeks)}>Save term</button></label></div><p className="settings-warning">These values are not legal or financial recommendations. Enter only policy values formally approved by Rabai SACCO. Interest method remains flat unless the database policy is changed deliberately.</p></section>}
 </div>
}
