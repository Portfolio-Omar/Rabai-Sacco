import { createClient } from 'npm:@supabase/supabase-js@2'

const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-requested-with','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Max-Age':'86400'}
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const allowed=['profile_photo','national_id_front','national_id_back']
const maxBytes=8*1024*1024
const mimeExt:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
async function tokenHash(token:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function signedDocs(db:any,memberId:string){const {data,error}=await db.from('rabai_member_documents').select('id,document_type,status,file_name,file_size,uploaded_at,review_note,object_path').eq('member_id',memberId).order('uploaded_at',{ascending:false});if(error)throw error;return await Promise.all((data||[]).map(async(d:any)=>{const {data:signed,error:signError}=await db.storage.from('rabai-member-verification').createSignedUrl(d.object_path,300);if(signError)throw signError;return {...d,signed_url:signed.signedUrl}}))}
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors})
 if(req.method!=='POST')return json({success:false,error:'Method not allowed.'},405)
 try{
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const db=createClient(url,key,{auth:{persistSession:false}})
  const contentType=req.headers.get('content-type')||''
  let body:any={},file:File|null=null
  if(contentType.includes('multipart/form-data')){const form=await req.formData();body={token:String(form.get('token')||''),action:String(form.get('action')||'upload'),document_type:String(form.get('document_type')||'')};const f=form.get('file');if(f instanceof File)file=f}
  else body=await req.json()
  const action=String(body.action||'list')
  if(action==='admin_list'||action==='admin_review'||action==='admin_profiles'){
   const auth=req.headers.get('Authorization')||''
   const jwt=auth.replace(/^Bearer\s+/i,'')
   if(!jwt)return json({success:false,error:'Administrator sign-in is required.'},401)
   const adminClient=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')||key,{global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false}})
   const {data:userData,error:userError}=await adminClient.auth.getUser(jwt)
   if(userError||!userData.user)return json({success:false,error:'Administrator session is invalid.'},401)
   const {data:claims}=await adminClient.auth.getClaims(jwt)
   if(claims?.claims?.aal!=='aal2')return json({success:false,error:'Complete authenticator verification before reviewing member documents.'},403)
   const {data:admin}=await db.from('rabai_admins').select('user_id').eq('user_id',userData.user.id).maybeSingle()
   if(!admin)return json({success:false,error:'You are not authorized to review member documents.'},403)
   if(action==='admin_profiles'){const {data:photos,error:photoError}=await db.from('rabai_member_documents').select('member_id,object_path,uploaded_at,status').eq('document_type','profile_photo').order('uploaded_at',{ascending:false});if(photoError)throw photoError;const latest=new Map<string,any>();for(const photo of photos||[])if(!latest.has(photo.member_id))latest.set(photo.member_id,photo);const signed=await Promise.all([...latest.entries()].map(async([member_id,photo])=>{const {data:signed,error:signError}=await db.storage.from('rabai-member-verification').createSignedUrl(photo.object_path,300);if(signError)throw signError;return {member_id,signed_url:signed.signedUrl,status:photo.status}}));return json({success:true,photos:signed})}if(action==='admin_list'){const memberId=String(body.member_id||'');if(!memberId)return json({success:false,error:'Member ID is required.'},400);return json({success:true,documents:await signedDocs(db,memberId)})}
   const status=String(body.status||'')
   if(!['approved','rejected'].includes(status))return json({success:false,error:'Choose approved or rejected.'},400)
   const {data:doc,error:docError}=await db.from('rabai_member_documents').update({status,review_note:String(body.review_note||'').slice(0,500)||null,reviewed_at:new Date().toISOString(),reviewed_by:userData.user.id}).eq('id',String(body.document_id||'')).select('member_id').single()
   if(docError)throw docError
   return json({success:true,documents:await signedDocs(db,doc.member_id)})
  }
  const token=String(body.token||'')
  if(!token||token.length<32)return json({success:false,error:'Your member session is missing. Sign in again.'},401)
  const {data:session,error:sessionError}=await db.from('rabai_member_sessions').select('member_id').eq('token_hash',await tokenHash(token)).gt('expires_at',new Date().toISOString()).maybeSingle()
  if(sessionError)throw sessionError
  if(!session)return json({success:false,error:'Your member session has expired. Sign in again.'},401)
  if(action==='list')return json({success:true,documents:await signedDocs(db,session.member_id)})
  const documentType=String(body.document_type||'')
  if(action!=='upload'||!allowed.includes(documentType)||!file)return json({success:false,error:'Choose one of the three required images.'},400)
  if(file.size<1||file.size>maxBytes)return json({success:false,error:'Each image must be smaller than 8 MB.'},400)
  if(!mimeExt[file.type])return json({success:false,error:'Use a JPG, PNG or WebP image.'},400)
  const bytes=new Uint8Array(await file.arrayBuffer())
  const jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255
  const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71
  const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'
  if(!(file.type==='image/jpeg'&&jpeg)&&!(file.type==='image/png'&&png)&&!(file.type==='image/webp'&&webp))return json({success:false,error:'The selected file is not a valid image.'},400)
  const {data:previous}=await db.from('rabai_member_documents').select('object_path').eq('member_id',session.member_id).eq('document_type',documentType).maybeSingle()
  const path=session.member_id+'/'+documentType+'-'+crypto.randomUUID()+'.'+mimeExt[file.type]
  const {error:uploadError}=await db.storage.from('rabai-member-verification').upload(path,bytes,{contentType:file.type,upsert:false})
  if(uploadError)throw uploadError
  const {error:saveError}=await db.from('rabai_member_documents').upsert({member_id:session.member_id,document_type:documentType,object_path:path,file_name:file.name.slice(0,180),content_type:file.type,file_size:file.size,status:'pending',review_note:null,uploaded_at:new Date().toISOString(),reviewed_at:null,reviewed_by:null},{onConflict:'member_id,document_type'})
  if(saveError){await db.storage.from('rabai-member-verification').remove([path]);throw saveError}
  if(previous?.object_path)await db.storage.from('rabai-member-verification').remove([previous.object_path])
  return json({success:true,message:'Image uploaded securely and is awaiting SACCO review.'})
 }catch(error){console.error('Member document operation failed',error);return json({success:false,error:error instanceof Error?error.message:'Could not process the document.'},500)}
})
