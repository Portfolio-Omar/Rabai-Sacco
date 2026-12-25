import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Mail, Send, Clock3, Users, RefreshCw, Save, PauseCircle, PlayCircle, CalendarDays, Megaphone } from 'lucide-react'

type Campaign={id:string;subject:string;body_text:string;status:string;campaign_type:string;next_send_at:string|null;recurrence_interval_days:number|null;sent_count:number;last_sent_at:string|null;created_at:string}
type Subscriber={id:string;email:string;full_name:string|null;status:string;subscribed_at:string}
const localInput=(d:Date)=>{const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,16)}
export default function EmailMarketingPage(){
 const [campaigns,setCampaigns]=useState<Campaign[]>([]),[subscribers,setSubscribers]=useState<Subscriber[]>([]),[busy,setBusy]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [subject,setSubject]=useState(''),[body,setBody]=useState(''),[sendMode,setSendMode]=useState<'draft'|'now'|'scheduled'|'recurring'>('draft'),[scheduleAt,setScheduleAt]=useState(localInput(new Date(Date.now()+3600000))),[intervalDays,setIntervalDays]=useState('1')
 const load=useCallback(async()=>{
  if(!supabase)return;setBusy(true);setError('')
  const [c,s]=await Promise.all([supabase.from('rabai_email_campaigns').select('*').order('created_at',{ascending:false}).limit(100),supabase.from('rabai_email_subscribers').select('id,email,full_name,status,subscribed_at').order('subscribed_at',{ascending:false}).limit(500)])
  if(c.error)setError(c.error.message);else setCampaigns((c.data||[]) as Campaign[])
  if(s.error)setError(v=>v||s.error.message);else setSubscribers((s.data||[]) as Subscriber[])
  setBusy(false)
 },[])
 useEffect(()=>{void load()},[load])
 async function createCampaign(e:React.FormEvent){
  e.preventDefault();if(!supabase)return
  setSaving(true);setError('');setNotice('')
  const scheduled=sendMode==='scheduled'||sendMode==='recurring'
  const next=scheduled?new Date(scheduleAt).toISOString():null
  const {data,error}=await supabase.from('rabai_email_campaigns').insert({subject:subject.trim(),body_text:body.trim(),campaign_type:sendMode==='recurring'?'recurring':'one_time',status:sendMode==='draft'?'draft':sendMode==='recurring'?'active':sendMode==='scheduled'?'scheduled':'draft',next_send_at:next,recurrence_interval_days:sendMode==='recurring'?Math.max(1,Number(intervalDays)||1):null}).select().single()
  if(error){setError(error.message);setSaving(false);return}
  if(sendMode==='now'){
   const result=await supabase.functions.invoke('rabai-email-admin',{body:{action:'send_now',campaign_id:data.id}})
   if(result.error||!result.data?.success)setError(result.data?.error||result.error?.message||'Campaign could not be sent.')
   else setNotice('Campaign sent to '+(result.data.sent_count||0)+' subscribers.')
  }else setNotice(sendMode==='draft'?'Draft saved.':sendMode==='scheduled'?'Campaign scheduled.':'Recurring campaign activated.')
  setSubject('');setBody('');await load();setSaving(false)
 }
 async function sendNow(id:string){
  if(!supabase)return;setSaving(true);setError('');setNotice('')
  const {data,error}=await supabase.functions.invoke('rabai-email-admin',{body:{action:'send_now',campaign_id:id}})
  if(error||!data?.success)setError(data?.error||error?.message||'Could not send campaign.')
  else setNotice('Campaign sent to '+(data.sent_count||0)+' subscribers.')
  await load();setSaving(false)
 }
 async function changeStatus(c:Campaign,status:'active'|'paused'){
  if(!supabase)return
  const {error}=await supabase.from('rabai_email_campaigns').update({status}).eq('id',c.id)
  if(error)setError(error.message);else setNotice(status==='paused'?'Recurring campaign paused.':'Recurring campaign resumed.')
  await load()
 }
 const activeCount=subscribers.filter(s=>s.status==='active').length
 return <div className="email-marketing-page">
  <section className="email-marketing-intro"><div><div className="email-kicker">RABAI COMMUNICATIONS</div><h2>Email marketing studio</h2><p>Write announcements, welcome subscribers and schedule useful updates for your community.</p></div><div className="email-intro-icon"><Megaphone size={28}/></div></section>
  {error&&<div className="error-banner"><strong>Something needs attention</strong><span>{error}</span></div>}{notice&&<div className="email-notice">{notice}</div>}
  <div className="email-overview-cards"><article><Users/><span>Active subscribers</span><strong>{activeCount}</strong></article><article><Mail/><span>Campaigns created</span><strong>{campaigns.length}</strong></article><article><Send/><span>Emails delivered</span><strong>{campaigns.reduce((n,c)=>n+Number(c.sent_count||0),0)}</strong></article></div>
  <section className="panel email-composer"><div className="panel-heading"><div><h2><Mail size={18}/> Compose an email</h2><p>Campaigns are sent only to people who subscribed to Rabai updates.</p></div></div><form onSubmit={createCampaign}><label>Email subject<input required maxLength={180} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="e.g. Welcome to the Rabai community"/></label><label>Message<textarea required rows={8} maxLength={12000} value={body} onChange={e=>setBody(e.target.value)} placeholder={'Hello there,\n\nWrite your announcement here. Keep it useful, clear and welcoming.\n\nRabai SACCO Team'}/></label><div className="email-schedule-grid"><label>Delivery type<select value={sendMode} onChange={e=>setSendMode(e.target.value as any)}><option value="draft">Save as draft</option><option value="now">Send now</option><option value="scheduled">Schedule once</option><option value="recurring">Repeat campaign</option></select></label>{(sendMode==='scheduled'||sendMode==='recurring')&&<label>First send date & time<input type="datetime-local" required value={scheduleAt} onChange={e=>setScheduleAt(e.target.value)}/></label>}{sendMode==='recurring'&&<label>Repeat every (days)<input type="number" min="1" max="365" value={intervalDays} onChange={e=>setIntervalDays(e.target.value)}/><small>Use 1 for daily, 7 for weekly, or choose a custom interval.</small></label>}</div><div className="email-composer-footer"><span><Users size={15}/> Audience: {activeCount} opted-in subscribers</span><button className="primary-button" disabled={saving||!activeCount}>{saving?'Working…':sendMode==='now'?'Send campaign now':sendMode==='scheduled'?'Schedule email':sendMode==='recurring'?'Activate recurring email':'Save draft'} {sendMode==='now'?<Send size={15}/>:sendMode==='draft'?<Save size={15}/>:<Clock3 size={15}/>}</button></div>{!activeCount&&<small className="email-empty-note">No active subscribers yet. Add the subscription form to your public homepage and invite people to opt in.</small>}</form></section>
  <section className="panel email-campaigns"><div className="panel-heading"><div><h2>Campaign history & schedule</h2><p>Review drafts, upcoming sends and recurring messages.</p></div><button className="outline-button" onClick={()=>void load()}><RefreshCw size={14}/> Refresh</button></div>{busy?<div className="module-loading">Loading email campaigns…</div>:campaigns.length?<div className="email-campaign-list">{campaigns.map(c=><article key={c.id}><div className="email-campaign-main"><div className="email-campaign-icon"><Mail size={17}/></div><div><strong>{c.subject}</strong><p>{c.body_text.slice(0,120)}{c.body_text.length>120?'…':''}</p><small>Created {new Date(c.created_at).toLocaleString('en-KE')} · {c.sent_count||0} sends recorded</small></div></div><div className="email-campaign-meta"><span className={'email-status status-'+c.status}>{c.status.replace('_',' ')}</span>{c.next_send_at&&<small><CalendarDays size={13}/>{new Date(c.next_send_at).toLocaleString('en-KE')}</small>}{c.recurrence_interval_days&&<small>Every {c.recurrence_interval_days} day(s)</small>}{c.last_sent_at&&<small>Last sent {new Date(c.last_sent_at).toLocaleDateString('en-KE')}</small>}<div className="email-campaign-actions">{(c.status==='draft'||c.status==='scheduled'||c.status==='active'||c.status==='paused')&&<button type="button" onClick={()=>void sendNow(c.id)} disabled={saving||!activeCount}><Send size={14}/> Send now</button>}{c.campaign_type==='recurring'&&(c.status==='active'||c.status==='paused')&&<button type="button" onClick={()=>void changeStatus(c,c.status==='active'?'paused':'active')}>{c.status==='active'?<PauseCircle size={14}/>:<PlayCircle size={14}/>}{c.status==='active'?'Pause':'Resume'}</button>}</div></div></article>)}</div>:<div className="empty-state"><Mail/><strong>No email campaigns yet</strong><span>Your saved and scheduled campaigns will appear here.</span></div>}</section>
  <section className="panel email-subscribers"><div className="panel-heading"><div><h2><Users size={18}/> Subscribers</h2><p>People who have opted in to receive Rabai SACCO updates.</p></div><span className="email-subscriber-count">{activeCount} active</span></div>{busy?<div className="module-loading">Loading subscribers…</div>:subscribers.length?<div className="email-subscriber-table"><div className="email-subscriber-head"><span>Name</span><span>Email address</span><span>Status</span><span>Subscribed</span></div>{subscribers.map(s=><div className="email-subscriber-row" key={s.id}><span>{s.full_name||'—'}</span><span>{s.email}</span><span><i className={s.status==='active'?'subscriber-dot':'subscriber-dot subscriber-off'}/>{s.status}</span><span>{new Date(s.subscribed_at).toLocaleDateString('en-KE')}</span></div>)}</div>:<div className="empty-state"><Users/><strong>No subscribers yet</strong><span>New subscribers from the public homepage will appear here.</span></div>}</section>
 </div>
}
