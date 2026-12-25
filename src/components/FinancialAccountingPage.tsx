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
  return {contributions,withdrawals,repayments,disbursements,interest,legacyRepayments,expenses,entries:rows.length}
 },[rows])
 const reportValue=(key:string)=>Number(summary?.[key]||0)
 const profit=reportValue('net_surplus')
 const status=profit>0?'Operating surplus':profit<0?'Operating deficit':'Break-even'
 const exportExcel=()=>{
  const lines=[['RABAI SACCO - FINANCIAL & ACCOUNTING REPORT'],['Period',month],[],['FINANCIAL POSITION (ALL TIME)'],['Metric','Amount (KES)'],['Member savings liability',reportValue('total_savings')],['Loan portfolio principal',reportValue('loan_portfolio')],['Interest income collected',reportValue('interest_collected')],['Operating expenses',reportValue('expenses')],['Net operating surplus',profit],['Cash movement estimate',reportValue('cash_available_movement')],['Overdue principal / PAR',reportValue('par')],[],['SELECTED MONTH ACTIVITY'],['Metric','Amount (KES)'],['Contributions',totals.contributions],['Withdrawals',totals.withdrawals],['Loan repayments received',totals.repayments],['Loan disbursements',totals.disbursements],['Interest income identified in ledger',totals.interest],['Legacy repayment entries (interest split unavailable)',totals.legacyRepayments],['Expenses',totals.expenses],[],['TRANSACTION LEDGER'],['Entry number','Date','Type','Direction','Amount (KES)','Method','Reference','Description','Member ID','Loan ID'],...rows.map(r=>[r.entry_no,new Date(r.occurred_at).toLocaleString('en-KE'),pretty(r.entry_type),r.direction,r.amount,r.payment_method||'',r.reference_code||'',r.description||'',r.member_id||'',r.loan_id||''])];
  const csv=lines.map(row=>row.map(v=>'\\"'+String(v??'').replace(/\\"/g,'\\"\\"')+'\\"').join(',')).join('\\r\\n');
  const blob=new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rabai-financial-report-'+month+'.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 const exportPdf=()=>{
  const safe=(value:unknown)=>String(value??'').normalize('NFKD').replace(/[^\\x20-\\x7E]/g,' ').replace(/\\s+/g,' ').trim();
  const esc=(value:unknown)=>safe(value).replace(/\\\\/g,'\\\\\\\\').replace(/\\(/g,'\\\\(').replace(/\\)/g,'\\\\)');
  const money=(value:number)=>'KES '+Number(value||0).toLocaleString('en-KE',{minimumFractionDigits:2,maximumFractionDigits:2});
  const content:string[]=[];
  const add=(text:string,size=9,bold=false,gap=15)=>content.push(JSON.stringify({text:safe(text),size,bold,gap}));
  add('RABAI SACCO',20,true,25);add('FINANCIAL & ACCOUNTING REPORT',13,true,20);add('Reporting period: '+month,9,false,18);
  add('FINANCIAL POSITION - ALL TIME',11,true,18);
  [['Member savings liability',reportValue('total_savings')],['Loan portfolio principal',reportValue('loan_portfolio')],['Interest income collected',reportValue('interest_collected')],['Operating expenses',reportValue('expenses')],['Net operating surplus',profit],['Cash movement estimate',reportValue('cash_available_movement')],['Portfolio at risk (PAR)',reportValue('par')]].forEach(([label,value])=>add(String(label)+': '+money(Number(value)),9,false,14));
  add('MONTHLY CASH ACTIVITY',11,true,18);
  [['Contributions',totals.contributions],['Withdrawals',totals.withdrawals],['Loan repayments received',totals.repayments],['Loan disbursements',totals.disbursements],['Interest income identified in ledger',totals.interest],['Expenses',totals.expenses]].forEach(([label,value])=>add(String(label)+': '+money(Number(value)),9,false,14));
  add('ACCOUNTING NOTE',10,true,16);add('Contributions and principal repayments are not profit. Surplus is interest income collected less recorded operating expenses.',8,false,12);add('Cash movement is an estimate, not a verified bank balance. This management report is not an audited financial statement.',8,false,18);
  add('TRANSACTION LEDGER',11,true,18);
  add('Entry | Date | Type | Flow | Amount (KES) | Method / Reference',8,true,13);
  rows.forEach(r=>{
   const line=[r.entry_no,new Date(r.occurred_at).toLocaleDateString('en-KE'),pretty(r.entry_type),r.direction==='credit'?'In':'Out',Number(r.amount||0).toLocaleString('en-KE',{maximumFractionDigits:2}),[r.payment_method,r.reference_code].filter(Boolean).join('/')].map(safe).join(' | ');
   add(line,7,false,12);
   if(r.description)add('  '+safe(r.description),6,false,10);
  });
  const pageLines:string[][]=[];let current:string[]=[];let used=0;
  for(const item of content){const o=JSON.parse(item) as {text:string;size:number;bold:boolean;gap:number};const maxChars=Math.max(35,Math.floor(520/(o.size*.52)));const wrapped=o.text.match(new RegExp('.{1,'+maxChars+'}(?:\\\\s|$)|.{1,'+maxChars+'}','g'))||[''];for(const part of wrapped){if(used+o.gap>730&&current.length){pageLines.push(current);current=[];used=0}current.push(JSON.stringify({...o,text:part.trim(),gap:current.length?o.gap:0}));used+=o.gap}}if(current.length)pageLines.push(current);
  const objects:string[]=[];const addObj=(body:string)=>{objects.push(body);return objects.length};
  const catalogId=addObj('');const pagesId=addObj('');const fontId=addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');const boldFontId=addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');const pageIds:number[]=[];
  pageLines.forEach((lines,index)=>{
   let stream='';let y=790;
   stream+='0.09 0.22 0.16 rg 42 '+(y-8)+' 511 30 re f\\n';stream+='1 1 1 rg BT /F2 11 Tf 54 '+(y+1)+' Td (RABAI SACCO  |  FINANCIAL REPORT) Tj ET\\n';y-=43;
   lines.forEach(raw=>{const o=JSON.parse(raw) as {text:string;size:number;bold:boolean;gap:number};y-=o.gap;if(y<45)return;stream+='0.12 0.18 0.14 rg BT /'+(o.bold?'F2':'F1')+' '+o.size+' Tf 48 '+y+' Td ('+esc(o.text)+') Tj ET\\n';});
   stream+='0.4 0.45 0.42 rg BT /F1 7 Tf 48 25 Td (Rabai SACCO  -  Confidential management report) Tj ET\\n';stream+='0.4 0.45 0.42 rg BT /F1 7 Tf 490 25 Td ('+(index+1)+' / '+pageLines.length+') Tj ET\\n';
   const streamId=addObj('<< /Length '+stream.length+' >>\\nstream\\n'+stream+'endstream');
   const pageId=addObj('<< /Type /Page /Parent '+pagesId+' 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 '+fontId+' 0 R /F2 '+boldFontId+' 0 R >> >> /Contents '+streamId+' 0 R >>');pageIds.push(pageId);
  });
  objects[catalogId-1]='<< /Type /Catalog /Pages '+pagesId+' 0 R >>';objects[pagesId-1]='<< /Type /Pages /Kids ['+pageIds.map(n=>n+' 0 R').join(' ') +'] /Count '+pageIds.length+' >>';
  let pdf='%PDF-1.4\\n';const offsets=[0];objects.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\\n'+obj+'\\nendobj\\n'});const xref=pdf.length;pdf+='xref\\n0 '+(objects.length+1)+'\\n0000000000 65535 f \\n';for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \\n';pdf+='trailer\\n<< /Size '+(objects.length+1)+' /Root '+catalogId+' 0 R >>\\nstartxref\\n'+xref+'\\n%%EOF';
  const blob=new Blob([pdf],{type:'application/pdf'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rabai-financial-report-'+month+'.pdf';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);
 }
 return <div className="finance-center">
  <section className="finance-hero"><div><span className="finance-kicker">FINANCE · ACCOUNTING · CONTROL</span><h2>Financial & Accounting Center</h2><p>Understand the SACCO's financial health using posted, non-demo ledger records.</p></div><div className="finance-hero-icon"><Landmark size={30}/></div></section>
  <div className="finance-toolbar"><label>Monthly activity period<input type="month" value={month} max={monthNow()} onChange={e=>setMonth(e.target.value)}/></label><div><button className="outline-button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Refresh</button><button className="outline-button" onClick={exportExcel}><FileSpreadsheet size={15}/> Export Excel (CSV)</button><button className="primary-button" onClick={exportPdf}><FileText size={15}/> Download PDF</button></div></div>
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
