import {useCallback,useEffect,useMemo,useState} from 'react'
import {memberSupabase as supabase} from '../lib/supabase'
import {Camera,CheckCircle2,FileImage,RefreshCw,ShieldCheck} from 'lucide-react'

type DocType='profile_photo'|'national_id_front'|'national_id_back'
type Doc={document_type:DocType;status:string;file_name:string;file_size:number;uploaded_at:string;review_note?:string|null;signed_url?:string}
const items:{type:DocType;title:string;hint:string;capture:'user'|'environment'}[]=[
 {type:'profile_photo',title:'Profile photo · Live selfie',hint:'Take a clear selfie. This becomes your real profile picture in the member portal and administrator directory.',capture:'user'},
 {type:'national_id_front',title:'National ID · Front',hint:'Place the front of your original ID flat, with all text and edges visible.',capture:'environment'},
 {type:'national_id_back',title:'National ID · Back',hint:'Turn the ID over and capture the back clearly, without glare.',capture:'environment'},

]
export default function MemberVerification({token}:{token:string}){
 const [docs,setDocs]=useState<Doc[]>([]),[previews,setPreviews]=useState<Record<string,string>>({}),[files,setFiles]=useState<Record<string,File>>({}),[busy,setBusy]=useState(false),[uploading,setUploading]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(async()=>{if(!supabase)return;const {data,error}=await supabase.functions.invoke('rabai-member-documents',{body:{action:'list',token}});if(error||!data?.success){setError(data?.error||error?.message||'Unable to load document status.');return}setDocs(data.documents||[])},[token])
 useEffect(()=>{void load()},[load])
 const completed=useMemo(()=>docs.filter(d=>d.status==='pending'||d.status==='approved').length,[docs])
 function choose(type:DocType,file?:File){
  setError('');setNotice('')
  if(!file)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)){setError('Please select a JPG, PNG or WebP image.');return}
  if(file.size>8*1024*1024){setError('Image is too large. Maximum size is 8 MB.');return}
  const image=new Image(),url=URL.createObjectURL(file)
  image.onload=()=>{
   if(image.width<600||image.height<350){URL.revokeObjectURL(url);setError('This image is too small. Please retake it in good light and keep the document or face in focus.');return}
   setFiles(v=>({...v,[type]:file}));setPreviews(v=>{if(v[type])URL.revokeObjectURL(v[type]);return {...v,[type]:url}})
  }
  image.onerror=()=>{URL.revokeObjectURL(url);setError('We could not read this image. Please take another photo.')}
  image.src=url
 }
 async function upload(type:DocType){
  const file=files[type];if(!file||!supabase)return
  setBusy(true);setUploading(type);setError('');setNotice('')
  const form=new FormData();form.append('action','upload');form.append('token',token);form.append('document_type',type);form.append('file',file,file.name)
  const {data,error}=await supabase.functions.invoke('rabai-member-documents',{body:form})
  if(error||!data?.success)setError(data?.error||error?.message||'Upload failed. Please try again.')
  else{setNotice(data.message||'Uploaded successfully.');if(type==='profile_photo')window.dispatchEvent(new Event('rabai-profile-photo-updated'));setFiles(v=>{const next={...v};delete next[type];return next});await load()}
  setBusy(false);setUploading('')
 }
 return <section className="member-panel member-verification-panel">
  <div className="member-section-heading"><div><span className="member-section-kicker">MEMBER IDENTITY CHECK</span><h2>Identity verification</h2></div><button className="member-refresh" onClick={()=>void load()} aria-label="Refresh document status"><RefreshCw size={16}/></button></div>
  <p>Upload the three images below so the SACCO can confirm your membership identity. Use original, clear, uncropped images.</p>
  <div className="member-verification-progress"><strong>{completed} of 3 documents submitted</strong><span>{docs.filter(d=>d.status==='approved').length} approved · {docs.filter(d=>d.status==='pending').length} under review</span></div>
  <div className="member-verification-grid">{items.map(item=>{const saved=docs.find(d=>d.document_type===item.type);return <article className="member-document-card" key={item.type}>
   <div className="member-document-actions" style={{justifyContent:'space-between'}}><h3>{item.title}</h3>{saved&&<span className="member-document-status">{saved.status==='pending'?'Under review':saved.status}</span>}</div>
   <p>{item.hint}</p>
   {previews[item.type]?<img className="member-document-preview" src={previews[item.type]} alt={item.title+' preview'}/>:saved?.signed_url?<img className="member-document-preview" src={saved.signed_url} alt={item.title+' uploaded'}/>:<div className="member-document-preview" style={{display:'grid',placeItems:'center',color:'#7c8d82'}}><FileImage size={34}/></div>}
   {saved&&!files[item.type]&&<p>Last uploaded: {new Date(saved.uploaded_at).toLocaleDateString('en-KE')}{saved.review_note?' · '+saved.review_note:''}</p>}
   <div className="member-document-actions member-document-source-actions">
    <label className="member-document-upload"><FileImage size={15}/> Choose from device<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{choose(item.type,e.target.files?.[0]);e.currentTarget.value=''}}/></label>
    <label className="member-document-upload"><Camera size={15}/> Take photo<input type="file" accept="image/jpeg,image/png,image/webp" capture={item.capture} onChange={e=>{choose(item.type,e.target.files?.[0]);e.currentTarget.value=''}}/></label>
    {files[item.type]&&<button className="primary-button" disabled={busy} onClick={()=>void upload(item.type)}>{busy&&uploading===item.type?'Uploading…':'Upload securely'}</button>}
   </div>
  </article>})}</div>
  {error&&<div className="form-error">{error}</div>}{notice&&<div className="member-success"><CheckCircle2 size={17}/>{notice}</div>}
  <div className="member-verification-note"><ShieldCheck size={18}/><span>Documents are stored in a private Supabase bucket, not public image links. Only authorized SACCO administrators can review them. Uploading is not the same as identity approval; the SACCO must review each image.</span></div>
 </section>
}
