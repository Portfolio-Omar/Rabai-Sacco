import { createClient } from 'npm:@supabase/supabase-js@2'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-cron-secret','Access-Control-Allow-Methods':'POST, OPTIONS'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c))
async function deliver(to:string,subject:string,body:string,unsubscribeUrl:string){
 const url=Deno.env.get('RABAI_MAILER_URL'),secret=Deno.env.get('RABAI_MAILER_SECRET')
 if(!url||!secret)throw new Error('Email delivery is not configured. Complete the Gmail mailer setup first.')
 const paragraphs=body.split(/\n\s*\n/).map(p=>'<p style="line-height:1.7;margin:0 0 16px">'+esc(p).replace(/\n/g,'<br>')+'</p>').join('')
 const html='<div style="margin:0;background:#f4f7f3;padding:32px 12px;font-family:Arial,sans-serif;color:#18372a"><div style="max-width:600px;margin:auto;background:#fff;border-radius:18px;overflow:hidden"><div style="padding:25px 32px;background:#102b25;color:#fff;font-size:13px;letter-spacing:3px;font-weight:bold">RABAI SACCO</div><div style="padding:30px 32px"><h1 style="font-size:24px;line-height:1.3;margin:0 0 24px;color:#18372a">'+esc(subject)+'</h1>'+paragraphs+'<p style="margin-top:28px">Warm regards,<br><strong>Rabai SACCO Team</strong></p></div><div style="padding:18px 32px;background:#f7faf7;color:#718177;font-size:12px">You are receiving this because you subscribed to Rabai SACCO updates. <a href="'+unsubscribeUrl+'" style="color:#176b50">Unsubscribe</a>.</div></div></div>'
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:secret,to,subject,htmlBody:html,textBody:body+'\n\nUnsubscribe: '+unsubscribeUrl})})
 const result=await response.json().catch(()=>({}))
 if(!response.ok||!result.success)throw new Error(result.error||'Mailer delivery failed.')
}
async function sendCampaign(db:any,campaign:any){
 const {data:locked,error:lockError}=await db.from('rabai_email_campaigns').update({status:'sending'}).eq('id',campaign.id).in('status',['draft','scheduled','active','paused']).select('id').maybeSingle()
 if(lockError)throw lockError
 if(!locked)return {sent_count:0,failed_count:0,skipped:true}
 const {data:subs,error}=await db.from('rabai_email_subscribers').select('id,email,unsubscribe_token').eq('status','active').limit(1000)
 if(error)throw error
 const {data:run,error:runError}=await db.from('rabai_email_campaign_runs').insert({campaign_id:campaign.id,status:'sending'}).select('id').single()
 if(runError)throw runError
 let sent=0,failed=0
 for(const sub of subs||[]){
  try{
   const site=(Deno.env.get('RABAI_SITE_URL')||'').replace(/\/$/,'')
   await deliver(sub.email,campaign.subject,campaign.body_text,site+'/?unsubscribe='+sub.unsubscribe_token)
   sent++
   await db.from('rabai_email_send_logs').insert({run_id:run.id,subscriber_id:sub.id,recipient_email:sub.email,status:'sent'})
  }catch(e){
   failed++
   await db.from('rabai_email_send_logs').insert({run_id:run.id,subscriber_id:sub.id,recipient_email:sub.email,status:'failed',error_message:String(e).slice(0,500)})
  }
 }
 const now=new Date()
 const recurring=campaign.campaign_type==='recurring'&&campaign.recurrence_interval_days
 let next=null,status='sent'
 if(recurring){next=new Date(Math.max(now.getTime(),new Date(campaign.next_send_at||now).getTime())+Number(campaign.recurrence_interval_days)*86400000).toISOString();status='active'}
 if(sent===0&&failed>0)status=recurring?'active':'failed'
 await db.from('rabai_email_campaign_runs').update({finished_at:now.toISOString(),status:failed?(sent?'partial':'failed'):'sent',sent_count:sent,failed_count:failed}).eq('id',run.id)
 await db.from('rabai_email_campaigns').update({status,next_send_at:next,last_sent_at:now.toISOString(),sent_count:Number(campaign.sent_count||0)+sent}).eq('id',campaign.id)
 return {sent_count:sent,failed_count:failed}
}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({success:false,error:'Method not allowed.'},405)
 try{
  const body=await req.json()
  const isCron=body.action==='process_due'&&req.headers.get('x-cron-secret')===Deno.env.get('RABAI_EMAIL_CRON_SECRET')&&!!Deno.env.get('RABAI_EMAIL_CRON_SECRET')
  if(!isCron){
   const auth=req.headers.get('Authorization')||'',token=auth.replace(/^Bearer\s+/i,'')
   if(!token)return json({success:false,error:'Authentication required.'},401)
   const anon=Deno.env.get('SUPABASE_ANON_KEY')||Deno.env.get('SUPABASE_PUBLISHABLE_KEY')||''
   const userClient=createClient(Deno.env.get('SUPABASE_URL')!,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}})
   const {data:{user},error:userError}=await userClient.auth.getUser(token)
   if(userError||!user)return json({success:false,error:'Please sign in again.'},401)
   const payload=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
   if(payload.aal!=='aal2')return json({success:false,error:'Administrator authenticator verification is required.'},403)
   const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
   const {data:admin}=await db.from('rabai_admins').select('user_id').eq('user_id',user.id).maybeSingle()
   if(!admin)return json({success:false,error:'Administrator access required.'},403)
   if(body.action==='send_now'){
    const {data:campaign,error}=await db.from('rabai_email_campaigns').select('*').eq('id',body.campaign_id).single()
    if(error||!campaign)return json({success:false,error:'Campaign not found.'},404)
    const result=await sendCampaign(db,campaign)
    return json({success:true,...result})
   }
   return json({success:false,error:'Unsupported action.'},400)
  }
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
  const {data:due,error}=await db.from('rabai_email_campaigns').select('*').in('status',['scheduled','active']).lte('next_send_at',new Date().toISOString()).order('next_send_at').limit(10)
  if(error)throw error
  const results=[]
  for(const campaign of due||[]){try{results.push({id:campaign.id,...await sendCampaign(db,campaign)})}catch(e){console.error('Campaign failed',campaign.id,e);results.push({id:campaign.id,error:String(e)})}}
  return json({success:true,processed:results.length,results})
 }catch(e){console.error(e);return json({success:false,error:e instanceof Error?e.message:'Email operation failed.'},500)}
})
