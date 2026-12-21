import React,{useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {useAuth} from "../context/AuthContext";
import {Localized} from "../i18n";

const fields=[["phone","Telefon","+381 60 123 4567"],["whatsapp","WhatsApp","+381 60 123 4567"],["viber","Viber","+381 60 123 4567"],["instagram","Instagram","https://instagram.com/ime"],["website","Web-sajt","https://primer.rs"],["email","Email","kontakt@primer.rs"]];
const empty=Object.fromEntries(fields.map(([k])=>[k,""]));
const cleanPhone=value=>value.trim().replace(/[ ()-]/g,"").replace(/^00/,"+");
function safeUrl(value,instagram=false){
 try{const u=new URL(value);if(!["https:","http:"].includes(u.protocol)||u.username||u.password)return null;if(instagram&&!(u.protocol==="https:"&&["instagram.com","www.instagram.com"].includes(u.hostname)&&/^\/[A-Za-z0-9_.]+\/?$/.test(u.pathname)&&!u.search&&!u.hash))return null;return u.href;}catch{return null;}
}
function useContacts(hostId){
 const [state,setState]=useState({id:null,data:null,error:null});
 useEffect(()=>{let active=true;if(hostId)supabase.from("host_public_contacts").select("phone,whatsapp,viber,instagram,website,email").eq("host_id",hostId).maybeSingle().then(({data,error})=>{if(active)setState({id:hostId,data,error});},()=>{if(active)setState({id:hostId,data:null,error:true});});return()=>{active=false;};},[hostId]);
 return state.id===hostId?{...state,loading:false}:{data:null,error:null,loading:Boolean(hostId)};
}
const box={background:"#fff",border:"1px solid #dce6df",borderRadius:16,padding:16,margin:"14px 0",color:"#173d37",minWidth:0};
const iconPaths={phone:<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.7 3a2 2 0 0 1-.6 2l-1.3 1.3a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2-.6l3 .7a2 2 0 0 1 1.8 2.1z"/>,message:<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8v.5z"/>,instagram:<><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></>,website:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"/></>,email:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>};
function ContactIcon({type}){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[type]}</svg>;}
export default function PublicHostContacts({hostId,owner=false,title="Kontaktiraj domaćina"}){
 const {data,error,loading}=useContacts(hostId);
 const valid=v=>typeof v==="string"&&/^[+][1-9][0-9]{6,14}$/.test(v);
 const items=data?[
 valid(data.phone)&&["Telefon",data.phone,"tel:"+data.phone,"phone","#173d37"],
 valid(data.whatsapp)&&["WhatsApp","Pošalji poruku","https://wa.me/"+data.whatsapp.slice(1),"message","#167449"],
 valid(data.viber)&&["Viber","Pošalji poruku","viber://chat?number="+encodeURIComponent(data.viber),"message","#6651a5"],
 safeUrl(data.instagram,true)&&["Instagram","Pogledaj profil",safeUrl(data.instagram,true),"instagram","#a43c70"],
 safeUrl(data.website)&&["Web-sajt","Poseti sajt",safeUrl(data.website),"website","#245e77"],
 data.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)&&["Email",data.email,"mailto:"+data.email,"email","#173d37"]
 ].filter(Boolean):[];
 return <section aria-label={title} style={box}>
 <h3 style={{fontSize:19,margin:"0 0 5px",color:"#173d37"}}><Localized text={title}/></h3>
 <p style={{fontSize:13,lineHeight:1.55,margin:"0 0 12px",color:"#52685d"}}><Localized text="Dogovorite detalje direktno sa domaćinom."/></p>
 {loading?<p role="status"><Localized text="Učitavamo kontakte…"/></p>:items.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,180px),1fr))",gap:8}}>{items.map(([name,desc,href,icon,color])=><a key={name} href={href} target={href.startsWith("https:")||href.startsWith("http:")?"_blank":undefined} rel="noopener noreferrer" style={{display:"flex",alignItems:"center",gap:10,minHeight:52,padding:"10px 12px",border:"1px solid #dce6df",borderRadius:12,textDecoration:"none",color,background:"#f8faf8",fontSize:14,overflowWrap:"anywhere"}}><span style={{flexShrink:0}}><ContactIcon type={icon}/></span><span style={{minWidth:0}}><strong style={{display:"block",fontSize:14,color}}>{name}</strong><small style={{display:"block",fontSize:12,color:"#435a50"}}>{desc}</small></span></a>)}</div>:<p style={{fontSize:13,color:"#52685d"}}><Localized text={error?"Kontakt trenutno nije moguće učitati.":"Domaćin još nije dodao javne kontakt podatke."}/></p>}
 {owner&&<Link to="/dashboard?section=profile#public-contacts" style={{display:"inline-block",marginTop:12,fontWeight:700,color:"#173d37"}}>Uredi javne kontakte →</Link>}
 </section>;
}
export function HostPublicContactEditor({hostId}){
 const {profile}=useAuth();
 const [form,setForm]=useState(empty),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
 useEffect(()=>{let live=true;setReady(false);supabase.from("host_public_contacts").select("phone,whatsapp,viber,instagram,website,email").eq("host_id",hostId).maybeSingle().then(({data,error})=>{if(!live)return;if(error){setError(error.message);return;}setForm(Object.fromEntries(fields.map(([k])=>[k,data?.[k]||""])));setReady(true);});return()=>{live=false;};},[hostId]);
 const existing=profile?.id===hostId&&profile?.role==="host"?profile:null;
 const previous={phone:existing?.phone||"",instagram:existing?.instagram_url||"",website:existing?.website_url||""};
 const canImport=Object.keys(previous).some(k=>previous[k]&&!form[k]);
 async function save(source=form){setBusy(true);setError("");setNotice("");try{
 const payload={host_id:hostId};
 for(const [k,label] of fields){let v=source[k].trim();if(v&&["phone","whatsapp","viber"].includes(k)){v=cleanPhone(v);if(!/^[+][1-9][0-9]{6,14}$/.test(v))throw Error(label+": unesi međunarodni broj sa + i pozivnim brojem države.");}else if(v&&["instagram","website"].includes(k)){v=safeUrl(v,k==="instagram");if(!v)throw Error(label+": unesi ispravan URL.");}else if(v&&k==="email"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))throw Error("Unesi ispravnu email adresu.");payload[k]=v||null;}
 const {error}=fields.some(([k])=>payload[k])?await supabase.from("host_public_contacts").upsert(payload,{onConflict:"host_id"}):await supabase.from("host_public_contacts").delete().eq("host_id",hostId);
 if(error)throw error;setForm(source);setNotice("Sačuvano. Kontakti su odmah vidljivi na javnom profilu i ponudama.");
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section id="public-contacts" style={{...box,scrollMarginTop:100}}><h2 style={{fontSize:21,margin:"0 0 8px"}}>Javni kontakt podaci</h2><p style={{fontSize:14,lineHeight:1.6}}>Unesi kontakte koje želiš da svi posetioci vide. Čuvanjem se odmah objavljuju na profilu i ponudama, bez dodatne potvrde. Prazno polje se ne prikazuje.</p>{ready&&canImport&&<div style={{background:"#edf5ef",borderRadius:12,padding:12,margin:"0 0 14px"}}><strong>Već imaš kontakt podatke na nalogu.</strong><p style={{fontSize:13,lineHeight:1.5}}>Bez ponovnog unosa možeš da ih objaviš na javnom profilu: {Object.keys(previous).filter(k=>previous[k]&&!form[k]).map(k=>fields.find(([id])=>id===k)[1]).join(", ")}. Postojeća javna polja ostaju nepromenjena.</p><button type="button" disabled={busy} onClick={()=>{const next={...form};Object.keys(previous).forEach(k=>{if(!next[k]&&previous[k])next[k]=previous[k];});setForm(next);save(next);}} style={{background:"#173d37",color:"white",border:0,borderRadius:9,padding:"12px 16px",fontWeight:700}}>Objavi postojeće kontakte</button></div>}<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,215px),1fr))",gap:12}}>{fields.map(([key,label,placeholder])=><label key={key} style={{display:"grid",gap:5,fontSize:13,fontWeight:700}}>{label}<input disabled={!ready||busy} value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))} type={key==="email"?"email":["phone","whatsapp","viber"].includes(key)?"tel":"url"} placeholder={placeholder} style={{minWidth:0,width:"100%",boxSizing:"border-box",padding:11,border:"1px solid #b9cec3",borderRadius:9,background:"white",color:"#173d37",fontSize:16}}/></label>)}</div>
 {error&&<p role="alert" style={{color:"#a12b2b"}}>{error}</p>}{notice&&<p role="status">{notice}</p>}<button type="button" disabled={!ready||busy} onClick={()=>save()} style={{background:"#173d37",color:"#fff",border:0,borderRadius:10,padding:"12px 18px",marginTop:14,fontWeight:800}}>{busy?"Čuvanje…":"Sačuvaj javne kontakte"}</button></section>;
}
