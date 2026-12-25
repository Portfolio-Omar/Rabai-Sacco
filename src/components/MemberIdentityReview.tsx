import {useCallback,useEffect,useState} from 'react'
import {CheckCircle2,Image as ImageIcon,RefreshCw,ShieldCheck} from 'lucide-react'
import {supabase} from '../lib/supabase'

type Doc={id:string;document_type:'profile_photo'|'national_id_front'|'national_id_back';status:'pending'|'approved'|'rejected';file_name:string;uploaded_at:string;review_note?:string|null;signed_url:string}
const label=(type:Doc['document_type'])=>type==='profile_photo'?'Member profile photo':type==='national_id_front'?'National ID · Front':'National ID · Back'
export default function MemberIdentityReview({memberId,memberName}:{memberId:string;memberName:string}){
 const [docs,setDocs]=useState<Doc[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState(''),[working,setWorking]=useState('')
 const load=useCallback(async()=>{if(!supabase)return;setBusy(true);setError('');const {data,error}=await supabase.functions.invoke('rabai-member-documents',{body:{action:'admin_list',member_id:memberId}});if(error||!data?.success)setError(data?.error||error?.message||'Could not load identity images.');else setDocs(data.documents||[]);setBusy(false)},[memberId])
 useEffect(()=>{void load()},[load])
 async function review(doc:Doc,status:'approved'|'rejected'){
  let note:string|null=null
  if(status==='rejected'){note=window.prompt('Tell the member what needs to be corrected:');if(note===null)return;if(!note.trim()){setError('Please enter a reason for rejection.');return}}
  setWorking(doc.id);setError('')
  const {data,error}=await supabase!.functions.invoke('rabai-member-documents',{body:{action:'admin_review',document_id:doc.id,status,review_note:note}})
  if(error||!data?.success)setError(data?.error||error?.message||'Could not save the review.')
  else setDocs(data.documents||[])
  setWorking('')
 }
 const profile=docs.find(d=>d.document_type==='profile_photo'&&d.status==='approved')||docs.find(d=>d.document_type==='profile_photo')
 return <div className="member-identity-review">
  {profile?.signed_url?<img className="member-identity-avatar member-identity-photo" src={profile.signed_url} alt={memberName+' profile photo'}/>:<div className="member-identity-avatar">{memberName.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()}</div>}
  <section className="member-documents-admin panel"><div className="panel-heading"><div><h3>Identity documents</h3><p>Private member uploads · approve or reject each image</p></div><button className="outline-button" onClick={()=>void load()} aria-label="Refresh identity documents"><RefreshCw size={15}/></button></div>
   {busy?<div className="module-loading">Loading secure identity images…</div>:error?<div className="error-banner">{error}</div>:docs.length?<div className="member-admin-doc-grid">{docs.map(doc=><article className="member-admin-doc" key={doc.id}><img src={doc.signed_url} alt={label(doc.document_type)}/><div><strong>{label(doc.document_type)}</strong><span className={'status-pill status-'+doc.status}>{doc.status==='pending'?'Pending review':doc.status}</span><small>Uploaded {new Date(doc.uploaded_at).toLocaleDateString('en-KE')}</small></div>{doc.review_note&&<p>{doc.review_note}</p>}{doc.status!=='approved'&&<div className="member-admin-doc-actions"><button className="primary-button" disabled={!!working} onClick={()=>void review(doc,'approved')}>{working===doc.id?'Saving…':<><CheckCircle2 size={14}/> Approve</>}</button><button className="outline-button" disabled={!!working} onClick={()=>void review(doc,'rejected')}>Reject</button></div>}</article>)}</div>:<div className="empty-state"><ImageIcon/><strong>No identity images uploaded</strong><span>The member has not submitted their profile photo and ID images yet.</span></div>}
   <div className="member-verification-note"><ShieldCheck size={17}/><span>Images are accessed through short-lived private links. Only an administrator who has completed authenticator verification can review them.</span></div>
  </section>
 </div>
}
