import { createClient } from 'npm:@supabase/supabase-js@2'
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({success:false,error:'Method not allowed.'},405)
 try{
  const {token}=await req.json()
  if(typeof token!=='string'||token.length<20)return json({success:false,error:'Invalid unsubscribe link.'},400)
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})
  const {data,error}=await db.from('rabai_email_subscribers').update({status:'unsubscribed',unsubscribed_at:new Date().toISOString()}).eq('unsubscribe_token',token).select('id').maybeSingle()
  if(error)throw error
  if(!data)return json({success:false,error:'This unsubscribe link is invalid or has expired.'},404)
  return json({success:true})
 }catch(e){console.error(e);return json({success:false,error:'Could not process unsubscribe request.'},500)}
})
