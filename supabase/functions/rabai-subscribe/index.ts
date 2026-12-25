import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
function esc(s:string){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c))}
async function sendMail(to:string,subject:string,htmlBody:string,textBody:string){
 const url=Deno.env.get('RABAI_MAILER_URL'),secret=Deno.env.get('RABAI_MAILER_SECRET')
 if(!url||!secret)throw new Error('Email delivery is not configured yet.')
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:secret,to,subject,htmlBody,textBody})})
 const result=await response.json().catch(()=>({}))
 if(!response.ok||!result.success)throw new Error(result.error||'The email provider rejected the message.')
}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({success:false,error:'Method not allowed.'},405)
 try{
  const body=await req.json(),email=String(body.email||'').trim().toLowerCase(),fullName=String(body.full_name||'').trim().slice(0,100)
  if(body.consent!==true)return json({success:false,error:'Please confirm that you agree to receive email updates.'},400)
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({success:false,error:'Enter a valid email address.'},400)
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const db=createClient(url,key,{auth:{persistSession:false}})
  const {data:existing,error:lookupError}=await db.from('rabai_email_subscribers').select('id,email,status,unsubscribe_token').eq('email',email).maybeSingle()
  if(lookupError)throw lookupError
  if(existing?.status==='active')return json({success:true,subscribed:true,already_subscribed:true,email_sent:false})
  const now=new Date().toISOString()
  const subscriberPayload={email,full_name:fullName||null,status:'active',source:'website',consented_at:now,subscribed_at:now,unsubscribed_at:null,unsubscribe_token:crypto.randomUUID()}
  const write=existing
   ? await db.from('rabai_email_subscribers').update(subscriberPayload).eq('id',existing.id).select('id,email,unsubscribe_token').single()
   : await db.from('rabai_email_subscribers').insert(subscriberPayload).select('id,email,unsubscribe_token').single()
  const subscriber=write.data
  const error=write.error
  if(error||!subscriber)throw error||new Error('Could not save subscriber.')
  const site=(Deno.env.get('RABAI_SITE_URL')||'').replace(/\/$/,'')
  const unsubscribeUrl=site+'/?unsubscribe='+subscriber.unsubscribe_token
  const greeting=fullName?'Hello '+esc(fullName)+',':'Hello there,'
  const html='<div style="margin:0;background:#f4f7f3;padding:32px 12px;font-family:Arial,sans-serif;color:#18372a"><div style="max-width:600px;margin:auto;background:#fff;border-radius:18px;overflow:hidden"><div style="padding:30px 34px;background:#102b25;color:#fff"><div style="font-size:13px;letter-spacing:3px;color:#b8d7c1;font-weight:bold">RABAI SACCO</div><h1 style="font-size:27px;margin:18px 0 0">Welcome to our community.</h1></div><div style="padding:32px 34px"><p>'+greeting+'</p><p>Thank you for subscribing to Rabai SACCO updates. We are glad to have you with us.</p><p>From time to time, we will share community news, membership information, financial education and important announcements.</p><p>We believe stronger futures are built together.</p><p style="margin-top:28px">Warm regards,<br><strong>Rabai SACCO Team</strong></p></div><div style="padding:20px 34px;background:#f7faf7;color:#718177;font-size:12px">You are receiving this because you subscribed to Rabai SACCO updates. <a href="'+unsubscribeUrl+'" style="color:#176b50">Unsubscribe</a>.</div></div></div>'
  try{await sendMail(email,'Welcome to Rabai SACCO',html,'Welcome to Rabai SACCO. Thank you for subscribing to our updates. You can unsubscribe here: '+unsubscribeUrl)}
  catch(mailError){console.error('Welcome email delivery failed:',mailError);return json({success:true,subscribed:true,email_sent:false,message:'Subscription saved. Email delivery is not configured yet.'})}
  return json({success:true,subscribed:true,email_sent:true})
 }catch(e){console.error(e);return json({success:false,error:e instanceof Error?e.message:'Could not complete subscription.'},500)}
})
