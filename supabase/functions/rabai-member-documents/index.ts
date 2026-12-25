import { createClient } from 'npm:@supabase/supabase-js@2'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const allowed=['passport_photo','national_id_front','national_id_back','selfie']
const maxBytes=8*1024*1024
const mimeExt:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
async function tokenHash(token:string){const bytes=new TextEncoder().encode(token);const digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({success:false,error:'Method not allowed.'},405)
 try{
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const db=createClient(url,key,{auth:{persistSession:false}})
  const contentType=req.headers.get('content-type')||''
  let token='',action='list',documentType='',file:File|null=null
  if(contentType.includes('multipart/form-data')){
   const form=await req.formData();token=String(form.get('token')||'');action=String(form.get('action')||'upload');documentType=String(form.get('document_type')||'');const candidate=form.get('file');if(candidate instanceof File)file=candidate
  }else{
   const body=await req.json();token=String(body.token||'');action=String(body.action||'list')
  }
  if(!token||token.length<32)return json({success:false,error:'Your member session is missing. Sign in again.'},401)
  const {data:session,error:sessionError}=await db.from('rabai_member_sessions').select('member_id').eq('token_hash',await tokenHash(token)).gt('expires_at',new Date().toISOString()).maybeSingle()
  if(sessionError)throw sessionError
  if(!session)return json({success:false,error:'Your member session has expired. Sign in again.'},401)
  if(action==='list'){
   const {data,error}=await db.from('rabai_member_documents').select('document_type,status,file_name,file_size,uploaded_at,review_note').eq('member_id',session.member_id)
   if(error)throw error
   return json({success:true,documents:data||[]})
  }
  if(action!=='upload'||!allowed.includes(documentType)||!file)return json({success:false,error:'Choose a valid document and image file.'},400)
  if(file.size<1||file.size>maxBytes)return json({success:false,error:'Each image must be smaller than 8 MB.'},400)
  if(!mimeExt[file.type])return json({success:false,error:'Use a JPG, PNG or WebP image.'},400)
  const {data:previous}=await db.from('rabai_member_documents').select('object_path').eq('member_id',session.member_id).eq('document_type',documentType).maybeSingle()\n  const ext=mimeExt[file.type],path=session.member_id+'/'+documentType+'-'+crypto.randomUUID()+'.'+ext
  const bytes=new Uint8Array(await file.arrayBuffer())
  // Confirm the file signature matches its declared image type before storing it.
  const jpeg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff
  const png=bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47
  const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'
  if(!(file.type==='image/jpeg'&&jpeg)&&!(file.type==='image/png'&&png)&&!(file.type==='image/webp'&&webp))return json({success:false,error:'The selected file does not appear to be a valid image.'},400)
  const {error:uploadError}=await db.storage.from('rabai-member-verification').upload(path,bytes,{contentType:file.type,upsert:false})
  if(uploadError)throw uploadError
  const {error:saveError}=await db.from('rabai_member_documents').upsert({member_id:session.member_id,document_type:documentType,object_path:path,file_name:file.name.slice(0,180),content_type:file.type,file_size:file.size,status:'pending',review_note:null,uploaded_at:new Date().toISOString(),reviewed_at:null,reviewed_by:null},{onConflict:'member_id,document_type'})
  if(saveError){await db.storage.from('rabai-member-verification').remove([path]);throw saveError}
  return json({success:true,message:'Image uploaded securely and is awaiting SACCO review.'})
 }catch(error){console.error('Member document upload failed',error);return json({success:false,error:error instanceof Error?error.message:'Could not process the document.'},500)}
})
