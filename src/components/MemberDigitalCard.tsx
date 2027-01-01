import {useEffect,useRef,useState} from 'react'
import {Download,FileDown,ShieldCheck,CheckCircle2} from 'lucide-react'
import * as QRCode from 'qrcode'
import {jsPDF} from 'jspdf'

type Props={member:any;profilePhoto?:string}
const memberDate=(value:string)=>value?new Date(value+'T00:00:00').toLocaleDateString('en-KE',{day:'2-digit',month:'short',year:'numeric'}):'—'
const initials=(name:string)=>String(name||'Member').trim().split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase()

export default function MemberDigitalCard({member,profilePhoto}:Props){
 const canvasRef=useRef<HTMLCanvasElement>(null)
 const [qr,setQr]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [ready,setReady]=useState(false)
 const verificationCode=String(member?.id||member?.member_no||'')
 useEffect(()=>{let active=true;setReady(false);setError('');if(!verificationCode){setError('Membership verification code is unavailable. Please contact the SACCO office.');return}
  QRCode.toDataURL('RABAI-SACCO-MEMBER:'+String(member?.member_no||'')+'|'+verificationCode,{width:320,margin:2,errorCorrectionLevel:'H',color:{dark:'#173d2b',light:'#ffffff'}}).then(value=>{if(active){setQr(value);setReady(true)}}).catch(()=>{if(active)setError('Could not create the membership QR code. Please refresh and try again.')})
  return()=>{active=false}
 },[verificationCode])
 async function makeCard(){
  const canvas=canvasRef.current;if(!canvas||!qr)throw new Error('Card is still being prepared.')
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Your browser cannot create the card image.')
  canvas.width=1200;canvas.height=760
  ctx.fillStyle='#f5f8f5';ctx.fillRect(0,0,1200,760)
  ctx.fillStyle='#123b2b';ctx.beginPath();ctx.roundRect(0,0,1200,760,36);ctx.fill()
  ctx.fillStyle='#1c5a40';ctx.beginPath();ctx.moveTo(0,545);ctx.lineTo(1200,410);ctx.lineTo(1200,760);ctx.lineTo(0,760);ctx.closePath();ctx.fill()
  ctx.fillStyle='#ffffff';ctx.font='700 34px Arial';ctx.fillText('RABAI SACCO',70,92)
  ctx.fillStyle='#b8ddc5';ctx.font='600 17px Arial';ctx.fillText('DIGITAL MEMBERSHIP CARD',72,128)
  ctx.fillStyle='#ffffff';ctx.font='700 38px Arial';ctx.fillText(String(member.full_name||'Member').toUpperCase().slice(0, thirtyLimit),70,250)
  ctx.fillStyle='#c7e2d0';ctx.font='600 18px Arial';ctx.fillText('MEMBERSHIP NUMBER',72,315)
  ctx.fillStyle='#ffffff';ctx.font='700 34px Arial';ctx.fillText(String(member.member_no||'—'),72,360)
  ctx.fillStyle='#c7e2d0';ctx.font='600 18px Arial';ctx.fillText('MEMBER SINCE',72,430)
  ctx.fillStyle='#ffffff';ctx.font='600 25px Arial';ctx.fillText(memberDate(member.joined_on),72,470)
  ctx.fillStyle='#c7e2d0';ctx.font='600 18px Arial';ctx.fillText('ACCOUNT STATUS',72,535)
  ctx.fillStyle='#ffffff';ctx.font='700 23px Arial';ctx.fillText(String(member.status||'Active').toUpperCase(),72,575)
  ctx.fillStyle='#ffffff';ctx.beginPath();ctx.roundRect(820,190,300,360,22);ctx.fill()
  const image=new Image();image.src=qr;await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('QR image could not be loaded.'))})
  ctx.drawImage(image,850,220,240,240)
  ctx.fillStyle='#173d2b';ctx.textAlign='center';ctx.font='700 18px Arial';ctx.fillText('SCAN AT SACCO OFFICE',970,505);ctx.textAlign='left'
  ctx.fillStyle='#d4e8da';ctx.font='15px Arial';ctx.fillText('This card remains the property of Rabai SACCO.',70,700)
  return canvas.toDataURL('image/png')
 }
 const thirtyLimit=32
 async function downloadImage(){setBusy(true);setError('');try{const data=await makeCard();const a=document.createElement('a');a.href=data;a.download='Rabai-SACCO-'+(member.member_no||'membership')+'.png';a.click()}catch(e){setError(e instanceof Error?e.message:'Unable to create image.')}finally{setBusy(false)}}
 async function downloadPdf(){setBusy(true);setError('');try{const data=await makeCard();const pdf=new jsPDF({orientation:'landscape',unit:'mm',format:[160,101]});pdf.addImage(data,'PNG',0,0,160,101);pdf.save('Rabai-SACCO-'+(member.member_no||'membership')+'.pdf')}catch(e){setError(e instanceof Error?e.message:'Unable to create PDF.')}finally{setBusy(false)}}
 return <section className="member-digital-card-page">
  <div className="member-digital-card-intro"><div><span className="member-section-kicker">YOUR MEMBERSHIP ID</span><h2>Digital membership card</h2><p>Keep your Rabai SACCO card on your phone. Present it at the office whenever you need assistance.</p></div><span className="member-card-secure"><ShieldCheck size={16}/> Personal member card</span></div>
  <div className="member-card-preview">
   <div className="member-card-preview-top"><div className="member-card-brand-mark">R</div><div><strong>RABAI SACCO</strong><small>DIGITAL MEMBERSHIP CARD</small></div><span className="member-card-chip">MEMBER</span></div>
   <div className="member-card-preview-main"><div className="member-card-person">{profilePhoto?<img src={profilePhoto} alt="Member portrait"/>:<span>{initials(member.full_name)}</span>}<div><small>MEMBER NAME</small><strong>{member.full_name}</strong><label>{member.member_no}</label></div></div>
    <div className="member-card-qr">{qr?<img src={qr} alt="Unique membership QR code"/>:<span>Preparing QR…</span>}<small>SCAN AT SACCO OFFICE</small></div>
   </div>
   <div className="member-card-preview-bottom"><div><small>MEMBER SINCE</small><strong>{memberDate(member.joined_on)}</strong></div><div><small>STATUS</small><strong>{String(member.status||'Active').toUpperCase()}</strong></div><div><small>MEMBER ID</small><strong>{String(member.member_no||'—')}</strong></div></div>
  </div>
  <div className="member-card-download-panel"><div><strong>Download your card</strong><p>Save a copy to your device or share it when needed.</p></div><div className="member-card-download-actions"><button className="primary-button" disabled={!ready||busy} onClick={()=>void downloadImage()}><Download size={16}/>{busy?'Preparing…':'Download image'}</button><button className="outline-button" disabled={!ready||busy} onClick={()=>void downloadPdf()}><FileDown size={16}/>Download PDF</button></div></div>
  {error&&<div className="form-error">{error}</div>}
  <div className="member-card-office-note"><CheckCircle2 size={18}/><div><strong>Need a physical card?</strong><p>Visit the Rabai SACCO office. Staff can retrieve your membership record using your membership number and issue a printed card.</p></div></div>
  <p className="member-card-qr-note"><ShieldCheck size={14}/> Your QR code contains a unique internal member reference, not your National ID, phone number or savings balance. Office staff should confirm your identity before providing account information.</p>
  <canvas ref={canvasRef} className="member-card-export-canvas" aria-hidden="true"/>
 </section>
}
