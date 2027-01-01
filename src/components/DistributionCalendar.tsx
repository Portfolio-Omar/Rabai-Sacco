import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { CalendarDays, ChevronLeft, ChevronRight, Download, RefreshCw } from 'lucide-react'

type Entry={id:string;occurred_at:string;entry_type:string;direction:string;amount:number;entry_no:string;reference_code:string|null;description:string|null}
const money=(n:number)=>new Intl.NumberFormat('en-KE',{style:'currency',currency:'KES',maximumFractionDigits:0}).format(n||0)
const monthKey=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
const localDay=(value:string)=>{const d=new Date(value);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const bounds=(month:string)=>{const [y,m]=month.split('-').map(Number);return {start:new Date(y,m-1,1).toISOString(),end:new Date(y,m,1).toISOString(),days:new Date(y,m,0).getDate(),offset:new Date(y,m-1,1).getDay()}}
const isCollection=(r:Entry)=>r.direction==='credit'&&['loan_repayment','loan_principal_repayment','loan_interest_income'].includes(r.entry_type)
const isDisbursement=(r:Entry)=>r.entry_type==='loan_disbursement'&&r.direction==='debit'
const pretty=(s:string)=>s.replaceAll('_',' ').replace(/\\b\\w/g,c=>c.toUpperCase())

export default function DistributionCalendar({selectedDate,onDateChange}:{selectedDate:string;onDateChange:(date:string)=>void}){
 const [month,setMonth]=useState(monthKey(new Date()))
 const [entries,setEntries]=useState<Entry[]>([])
 const [selected,setSelected]=useState(selectedDate)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  const range=bounds(month)
  const {data,error}=await supabase.from('rabai_ledger_entries').select('id,occurred_at,entry_type,direction,amount,entry_no,reference_code,description').eq('is_demo',false).gte('occurred_at',range.start).lt('occurred_at',range.end).order('occurred_at',{ascending:true})
  if(error)setError(error.message);else setEntries((data||[]) as Entry[])
  setLoading(false)
 },[month])
 useEffect(()=>{void load()},[load])
 useEffect(()=>{if(selectedDate){setSelected(selectedDate);const nextMonth=selectedDate.slice(0,7);if(nextMonth!==month)setMonth(nextMonth)}},[selectedDate])
 const range=bounds(month)
 const grouped=useMemo(()=>{const map:Record<string,Entry[]>={};entries.forEach(r=>{const key=localDay(r.occurred_at);(map[key]??=[]).push(r)});return map},[entries])
 const totals=useMemo(()=>entries.reduce((a,r)=>{if(isDisbursement(r))a.disbursed+=Number(r.amount||0);if(isCollection(r))a.collected+=Number(r.amount||0);if(r.entry_type==='contribution'&&r.direction==='credit')a.contributions+=Number(r.amount||0);return a},{disbursed:0,collected:0,contributions:0}),[entries])
 const selectedEntries=grouped[selected]||[]
 const dayTotals=selectedEntries.reduce((a,r)=>{if(isDisbursement(r))a.disbursed+=Number(r.amount||0);if(isCollection(r))a.collected+=Number(r.amount||0);if(r.entry_type==='contribution'&&r.direction==='credit')a.contributions+=Number(r.amount||0);return a},{disbursed:0,collected:0,contributions:0})
 const title=new Date(Number(month.slice(0,4)),Number(month.slice(5,7))-1,1).toLocaleDateString('en-KE',{month:'long',year:'numeric'})
 const changeMonth=(delta:number)=>{const [y,m]=month.split('-').map(Number);const next=new Date(y,m-1+delta,1);const key=monthKey(next);setMonth(key);const nextDate=key===monthKey(new Date())?localDay(new Date().toISOString()):key+'-01';setSelected(nextDate);onDateChange(nextDate)}
 const exportCsv=()=>{const lines=[['Date','Entry number','Type','Direction','Amount (KES)','Reference','Description'],...entries.map(r=>[localDay(r.occurred_at),r.entry_no,pretty(r.entry_type),r.direction,r.amount,r.reference_code||'',r.description||''])];const csv=lines.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');const url=URL.createObjectURL(new Blob(['\\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='rabai-distribution-'+month+'.csv';a.click();URL.revokeObjectURL(url)}
 const cells=[...Array(range.offset).fill(null),...Array.from({length:range.days},(_,i)=>i+1)]
 return <section className="panel distribution-calendar-panel">
  <div className="panel-heading distribution-calendar-heading"><div><h2><CalendarDays size={17}/> Distribution calendar</h2><p>Daily disbursements and collections from posted, non-demo ledger entries.</p></div><div className="distribution-calendar-tools"><button type="button" onClick={()=>void load()} disabled={loading} aria-label="Refresh calendar"><RefreshCw size={15}/></button><button type="button" onClick={exportCsv}><Download size={15}/> Export</button></div></div>
  {error&&<div className="error-banner"><strong>Calendar data unavailable</strong><span>{error}</span></div>}
  <div className="distribution-month-bar"><button type="button" onClick={()=>changeMonth(-1)} aria-label="Previous month"><ChevronLeft size={18}/></button><strong>{title}</strong><button type="button" onClick={()=>changeMonth(1)} disabled={month>=monthKey(new Date())} aria-label="Next month"><ChevronRight size={18}/></button><input aria-label="Choose month" type="month" value={month} max={monthKey(new Date())} onChange={e=>{setMonth(e.target.value);setSelected(e.target.value+'-01');onDateChange(e.target.value+'-01')}}/></div>
  <div className="distribution-month-totals"><article><span>Total disbursed</span><strong>{money(totals.disbursed)}</strong></article><article><span>Total collected</span><strong>{money(totals.collected)}</strong></article><article><span>Member contributions</span><strong>{money(totals.contributions)}</strong></article></div>
  <div className="distribution-calendar-layout">
   <div className="distribution-calendar-grid"><div className="distribution-weekdays">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><span key={d}>{d}</span>)}</div><div className="distribution-days">{cells.map((day,i)=>{if(!day)return <div className="distribution-day empty" key={'blank-'+i}/>;const key=month+'-'+String(day).padStart(2,'0');const rows=grouped[key]||[];const disb=rows.filter(isDisbursement).reduce((n,r)=>n+Number(r.amount||0),0);const coll=rows.filter(isCollection).reduce((n,r)=>n+Number(r.amount||0),0);return <button type="button" key={key} className={'distribution-day'+(selected===key?' selected':'')+(rows.length?' has-activity':'')} onClick={()=>{setSelected(key);onDateChange(key)}}><span className="distribution-day-number">{day}</span>{rows.length>0&&<span className="distribution-day-count">{rows.length} {rows.length===1?'entry':'entries'}</span>}{disb>0&&<small className="day-disbursement">↑ {money(disb)}</small>}{coll>0&&<small className="day-collection">↓ {money(coll)}</small>}</button>})}</div></div>
   <aside className="distribution-selected-day"><div className="distribution-selected-title"><div><span>SELECTED DATE</span><strong>{new Date(Number(selected.slice(0,4)),Number(selected.slice(5,7))-1,Number(selected.slice(8,10))).toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</strong></div><span className="distribution-entry-pill">{selectedEntries.length} entries</span></div><div className="distribution-day-kpis"><div><small>Disbursed</small><strong>{money(dayTotals.disbursed)}</strong></div><div><small>Collected</small><strong>{money(dayTotals.collected)}</strong></div><div><small>Contributions</small><strong>{money(dayTotals.contributions)}</strong></div></div><div className="distribution-entry-list">{loading?<p>Loading daily activity…</p>:selectedEntries.length?selectedEntries.map(r=><article key={r.id}><span className={'distribution-entry-icon '+(isDisbursement(r)?'out':isCollection(r)?'in':'other')}>{r.direction==='credit'?'↓':'↑'}</span><div><strong>{pretty(r.entry_type)}</strong><small>{r.entry_no}{r.reference_code?' · '+r.reference_code:''}</small></div><b>{money(Number(r.amount||0))}</b></article>):<p>No posted transactions on this date.</p>}</div></aside>
  </div>
  <div className="distribution-calendar-legend"><span><i className="day-disbursement"/> Disbursements</span><span><i className="day-collection"/> Collections</span><span>Only verified ledger entries are shown.</span></div>
 </section>
}
