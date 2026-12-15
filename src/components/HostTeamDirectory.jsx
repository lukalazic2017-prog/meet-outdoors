import {Link} from "react-router-dom";
import React, {useCallback,useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
import "./HostTeamDirectory.css";

const blank={notification_email:"",full_name:"",role_name:"",public_bio:"",public_visible:false,photo_path:null,is_active:true,specialties:"",languages:"",qualifications:""};
const cols="id,notification_email,full_name,role_name,public_bio,public_visible,photo_path,is_active,specialties,languages,qualifications";
const rateUnit={per_hour:"/sat",per_person:"/osobi",per_day:"/dan",fixed:"/termin",per_item:"/jedinici"};
const photoUrl=path=>path?supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl:null;

async function resizePhoto(file){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)throw Error("Izaberi JPG, PNG ili WebP fotografiju do 10 MB.");
 const img=await createImageBitmap(file);
 try{
  const size=Math.min(512,Math.min(img.width,img.height));
  if(!size)throw Error("Neispravna fotografija.");
  const canvas=document.createElement("canvas");canvas.width=size;canvas.height=size;
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Obrada fotografije nije dostupna.");
  const side=Math.min(img.width,img.height);
  ctx.fillStyle="#ffffff";ctx.fillRect(0,0,size,size);
  ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,size,size);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.8));
  if(!blob||blob.size>250*1024)throw Error("Fotografija nije uspešno optimizovana.");
  return blob;
 }finally{img.close();}
}
function MemberCard({member,children}){
 const src=photoUrl(member.photo_path);
 return <article className="mo-team-card">
   {src?<img src={src} alt="" width="80" height="80" loading="lazy" decoding="async"/>:<span className="mo-team-initial" aria-hidden="true">{member.full_name?.trim()?.[0]||"?"}</span>}
   <div><strong>{member.full_name}</strong><small>{member.role_name}</small>{member.public_bio&&<p>{member.public_bio}</p>}{member.specialties&&<small>Specijalnosti: {member.specialties}</small>}{member.languages&&<small>Jezici: {member.languages}</small>}{member.qualifications&&<small>Kvalifikacije (navod domaćina): {member.qualifications}</small>}{children}</div>
 </article>;
}
export function HostPublicTeam({hostId}){
 const [members,setMembers]=useState([]),[offers,setOffers]=useState([]);
 useEffect(()=>{let live=true;setMembers([]);setOffers([]);if(!hostId)return undefined;
  supabase.rpc("get_public_host_team_details",{p_host_id:hostId}).then(({data,error})=>{if(live&&!error)setMembers(data||[]);}).catch(()=>{});
  supabase.rpc("get_public_host_team_offers",{p_host_id:hostId}).then(({data,error})=>{if(live&&!error)setOffers(data||[]);}).catch(()=>{});
  return()=>{live=false;};
 },[hostId]);
 if(!members.length)return null;
 return <section className="mo-team" aria-label="Upoznaj naš tim"><header><small>MEETOUTDOORS · TEAM</small><h2><Localized text="Upoznaj naš tim"/></h2></header><div className="mo-team-grid">{members.map(m=><MemberCard key={m.id} member={m}>{offers.filter(o=>o.member_id===m.id).map(o=><Link className="mo-team-book" key={o.package_id} to={(o.category==="adventure"?"/event/":"/service/")+o.resource_id+"?bookingPackage="+encodeURIComponent(o.package_id)+"&bookingMember="+encodeURIComponent(m.id)+(o.category==="adventure"?"#event-booking":"#booking")}><span>{o.title}<small>Osnovna cena: {Number(o.price).toLocaleString("sr-RS")} {o.currency}{rateUnit[o.pricing_unit]||""}</small></span><b>Rezerviši →</b></Link>)}</MemberCard>)}</div></section>;
}

export default function HostTeamDirectory({hostId,roleHint=""}){
 const [members,setMembers]=useState([]),[form,setForm]=useState(null),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [workspace,setWorkspace]=useState({pools:[],units:[],requirements:[],packages:[]}),[schedule,setSchedule]=useState(null),[workspaceError,setWorkspaceError]=useState(""),[workspaceLoading,setWorkspaceLoading]=useState(true),[rateDrafts,setRateDrafts]=useState({});
 const loadWorkspace=useCallback(async()=>{setWorkspaceLoading(true);try{const {data,error}=await supabase.rpc("get_my_resource_workspace");if(error)throw error;setWorkspace(data);setWorkspaceError("");return data;}catch(e){setWorkspaceError(e.message);return null;}finally{setWorkspaceLoading(false);}},[]);
 useEffect(()=>{void loadWorkspace();},[loadWorkspace]);
 const load=useCallback(async()=>{if(!hostId)return;setLoading(true);setError("");try{const {data,error}=await supabase.from("host_team_members").select(cols).eq("host_id",hostId).order("full_name");if(error)throw error;setMembers(data||[]);}catch(e){setError(e.message);}finally{setLoading(false);}},[hostId]);
 useEffect(()=>{void load();},[load]);
 const groupName=roleHint==="Instruktor skijanja"?"Instruktori":roleHint==="Vodič"?"Vodiči":"Moj tim";
 const open=member=>{setRateDrafts(Object.fromEntries((workspace.team_rates||[]).filter(t=>t.member_id===member?.id&&workspace.packages.some(p=>p.id===t.package_id&&p.currency===t.currency&&p.pricing_unit===t.pricing_unit)).map(t=>[t.package_id,{price:String(t.unit_price),weekend:t.weekend_price==null?"":String(t.weekend_price),dirty:false}])));const unit=workspace.units.find(u=>u.member_id===member?.id);const defaultPool=workspace.pools.find(p=>p.kind==="staff"&&p.name===groupName);setSchedule({enabled:!!unit,pool:unit?.pool_id||defaultPool?.id||"",name:groupName,days:unit?.weekdays||[1,2,3,4,5,6,7],opens:unit?.opens?.slice(0,5)||"",closes:unit?.closes?.slice(0,5)||"",packages:[],existing:!!unit});setForm(member?{...member}:{...blank,role_name:roleHint});setFile(null);setError("");setNotice("");};
 const cancel=()=>{setForm(null);setFile(null);setSchedule(null);setRateDrafts({});};
 async function save(e){
  e.preventDefault();if(busy||!form||!hostId)return;
  setBusy(true);setError("");setNotice("");
  let uploaded=null,committed=false;
  try{
   const name=String(form.full_name||"").trim(),role=String(form.role_name||"").trim();
   if(!name||!role||name.length>100||role.length>100)throw Error("Unesi ime i ulogu (do 100 znakova).");
   if(Object.values(rateDrafts).some(r=>r.dirty&&r.weekend&&r.price===""))throw Error("Unesi osnovnu individualnu cenu pre vikend cene.");
   if(!form.public_visible&&Object.values(rateDrafts).some(r=>r.dirty&&r.price!==""))throw Error("Uključi javni prikaz za individualni cenovnik.");
   if(file){
    const blob=await resizePhoto(file);
    uploaded=hostId+"/team-"+crypto.randomUUID()+".jpg";
    const {error}=await supabase.storage.from("avatars").upload(uploaded,blob,{contentType:"image/jpeg",cacheControl:"3600",upsert:false});if(error){uploaded=null;throw error;}
   }
   const nextPhoto=uploaded||form.photo_path||null;
   if(form.public_visible&&!nextPhoto)throw Error("Dodaj fotografiju pre javnog prikaza člana tima.");
   const payload={notification_email:String(form.notification_email||"").trim().toLowerCase()||null,full_name:name,role_name:role,public_bio:form.public_bio.trim(),public_visible:!!form.public_visible,photo_path:nextPhoto,is_active:form.is_active!==false,specialties:String(form.specialties||"").trim(),languages:String(form.languages||"").trim(),qualifications:String(form.qualifications||"").trim()};
   const query=form.id?supabase.from("host_team_members").update(payload).eq("host_id",hostId).eq("id",form.id):supabase.from("host_team_members").insert({...payload,host_id:hostId});
   const {data,error}=await query.select(cols).single();if(error||!data)throw error||Error("Čuvanje nije uspelo.");
   committed=true;
   const previous=members.find(m=>m.id===form.id)?.photo_path;
   if(previous&&previous!==nextPhoto)await supabase.storage.from("avatars").remove([previous]).catch(()=>{});
   setMembers(old=>[...old.filter(m=>m.id!==data.id),data].sort((a,b)=>a.full_name.localeCompare(b.full_name)));
   if(schedule?.enabled){const {error:se}=await supabase.rpc("save_my_team_schedule",{p_member:data.id,p_pool:schedule.pool||null,p_new_pool_name:schedule.name,p_days:schedule.days,p_opens:schedule.opens||null,p_closes:schedule.closes||null,p_packages:schedule.packages});if(se){setForm(data);setFile(null);await loadWorkspace();throw Error("Profil je sačuvan, ali raspored nije: "+se.message);}const fresh=await loadWorkspace();const u=fresh?.units.find(x=>x.member_id===data.id);if(u)setSchedule(v=>({...v,pool:u.pool_id,existing:true,packages:[]}));setForm(data);setFile(null);
   for(const [pkg,r] of Object.entries(rateDrafts)){if(!r.dirty)continue;const {error:pe}=await supabase.rpc("save_my_team_offer_rate",{p_member:data.id,p_package:pkg,p_price:r.price===""?null:Number(r.price),p_weekend:r.weekend===""?null:Number(r.weekend)});if(pe)throw Error("Profil i raspored su sačuvani, ali deo cenovnika nije: "+pe.message);setRateDrafts(old=>({...old,[pkg]:{...old[pkg],dirty:false}}));}await loadWorkspace();}
   cancel();setNotice("Član tima je sačuvan.");
  }catch(e){if(uploaded&&!committed)await supabase.storage.from("avatars").remove([uploaded]).catch(()=>{});setError(e.message||"Čuvanje nije uspelo.");}finally{setBusy(false);}
 }
 async function toggle(member){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.from("host_team_members").update({is_active:!member.is_active}).eq("host_id",hostId).eq("id",member.id).select(cols).single();if(error)throw error;setMembers(old=>old.map(m=>m.id===data.id?data:m));setNotice(data.is_active?"Član je aktiviran.":"Član je arhiviran.");}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <section className="mo-team" id="host-team">
  <header><div><small>MEETOUTDOORS BUSINESS</small><h2><Localized text={roleHint==="Instruktor skijanja"?"Instruktori":roleHint==="Vodič"?"Vodiči":"Tim i saradnici"}/></h2><p><Localized text="Unesi ime i ulogu. Raspored, cene i javni profil možeš podesiti sada ili kasnije."/></p></div><button type="button" disabled={busy||loading||workspaceLoading||!!form} onClick={()=>open(null)}><Localized text={roleHint==="Instruktor skijanja"?"Dodaj instruktora":roleHint==="Vodič"?"Dodaj vodiča":"Dodaj člana"}/></button></header>
  {workspaceError&&!form&&<p role="alert">Raspored nije dostupan: {workspaceError} <button type="button" onClick={loadWorkspace}>Pokušaj ponovo</button></p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {form&&<form className="mo-team-form" onSubmit={save}><fieldset disabled={busy}>
    <label><Localized text="Ime i prezime"/><input required maxLength={100} value={form.full_name} onChange={e=>setForm(f=>({...f,full_name:e.target.value}))}/></label>
    <label><Localized text="Uloga"/><input required maxLength={100} placeholder="Instruktor skijanja, vodič..." value={form.role_name||""} onChange={e=>setForm(f=>({...f,role_name:e.target.value}))}/></label>
    <details style={{border:"1px solid #dce5e1",borderRadius:12,padding:12}}><summary style={{cursor:"pointer",fontWeight:650}}>Dodatni podaci i javni profil (opciono)</summary>
    <label><Localized text="Kratak opis iskustva"/><textarea maxLength={500} rows={3} value={form.public_bio||""} onChange={e=>setForm(f=>({...f,public_bio:e.target.value}))}/></label>
    <label>Specijalnosti<input maxLength={250} value={form.specialties||""} onChange={e=>setForm(f=>({...f,specialties:e.target.value}))}/></label>
    <label>Jezici<input maxLength={150} value={form.languages||""} onChange={e=>setForm(f=>({...f,languages:e.target.value}))}/></label>
    <div className="mo-team-schedule"><h3>Obaveštenja o terminima</h3><label>Mejl instruktora / vodiča (opciono)<input type="email" maxLength={254} placeholder="instruktor@primer.rs" value={form.notification_email||""} onChange={e=>setForm(f=>({...f,notification_email:e.target.value}))}/></label><small>Unesi adresu uz dozvolu člana tima. Potvrde i otkazivanja njegovih rezervacija stižu direktno na ovaj mejl, bez registracije ili poziva. Adresa nije javna. Ukloni adresu da isključiš direktno slanje.</small></div>
    <label>Kvalifikacije (navod domaćina, nije verifikacija)<textarea maxLength={500} value={form.qualifications||""} onChange={e=>setForm(f=>({...f,qualifications:e.target.value}))}/></label>
    {form.photo_path&&<div><img src={photoUrl(form.photo_path)} width="80" height="80" alt=""/><button type="button" onClick={()=>{setForm(f=>({...f,photo_path:null,public_visible:false}));setFile(null);}}><Localized text="Ukloni fotografiju"/></button></div>}
    <label><Localized text="Fotografija člana tima"/><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
    <label className="mo-team-check"><input type="checkbox" checked={form.public_visible} onChange={e=>setForm(f=>({...f,public_visible:e.target.checked}))}/><Localized text="Prikaži na javnom profilu uz dozvolu člana tima"/></label>
    <small><Localized text="Javni profil prikazuje ime, ulogu, opis, specijalnosti, jezike, navedene kvalifikacije i fotografiju. Podaci za kontakt ostaju privatni."/></small></details>
    {schedule&&<div className="mo-team-schedule"><h3>Raspored i rezervacije</h3>{workspaceError&&<p role="alert">Raspored nije učitan: {workspaceError}</p>}<label className="mo-team-check"><input type="checkbox" checked={schedule.enabled} disabled={schedule.existing||!!workspaceError} onChange={e=>setSchedule(v=>({...v,enabled:e.target.checked}))}/> Podesi radno vreme i ponude ovog člana</label>{schedule.enabled&&<><details style={{border:"1px solid #dce5e1",borderRadius:10,padding:10}}><summary style={{cursor:"pointer"}}>Grupa: {workspace.pools.find(p=>p.id===schedule.pool)?.name||schedule.name||groupName} (opciono)</summary><label>Grupa instruktora / vodiča<select value={schedule.pool} disabled={schedule.existing} onChange={e=>setSchedule(v=>({...v,pool:e.target.value,packages:[]}))}><option value="">Kreiraj novu grupu</option>{workspace.pools.filter(p=>p.kind==="staff").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{!schedule.pool&&<label>Naziv nove grupe<input required maxLength={100} placeholder="Npr. Ski instruktori" value={schedule.name} onChange={e=>setSchedule(v=>({...v,name:e.target.value}))}/></label>}<small>Članovi iste grupe rade na istim povezanim ponudama. Za drugačiji skup ponuda kreiraj posebnu grupu.</small></details><label>Radni dani</label><div className="mo-team-actions">{["Po","Ut","Sr","Če","Pe","Su","Ne"].map((d,i)=><button type="button" key={d} aria-pressed={schedule.days.includes(i+1)} onClick={()=>setSchedule(v=>({...v,days:v.days.includes(i+1)?v.days.filter(n=>n!==i+1):[...v.days,i+1].sort()}))}>{d}</button>)}</div><div className="mo-team-hours"><label>Od<input type="time" required={!!schedule.closes} value={schedule.opens} onChange={e=>setSchedule(v=>({...v,opens:e.target.value}))}/></label><label>Do<input type="time" required={!!schedule.opens} value={schedule.closes} onChange={e=>setSchedule(v=>({...v,closes:e.target.value}))}/></label></div><small>Vreme u Srbiji. Prazna polja znače celodnevnu dostupnost izabranih dana.</small><strong>Poveži sa ponudama</strong>{!workspace.packages.some(p=>["adventure","service"].includes(p.category))&&<small>Prvo objavi aktivan paket avanture ili usluge.</small>}{workspace.packages.filter(p=>["adventure","service"].includes(p.category)).map(p=>{const linked=workspace.requirements.some(r=>r.package_id===p.id&&r.pool_id===schedule.pool);return <div key={p.id}><label className="mo-team-check"><input type="checkbox" checked={linked||schedule.packages.includes(p.id)} disabled={linked} onChange={e=>{setSchedule(v=>({...v,packages:e.target.checked?[...v.packages,p.id]:v.packages.filter(x=>x!==p.id)}));if(!e.target.checked)setRateDrafts(old=>{const next={...old};delete next[p.id];return next;});}}/>{p.title}{linked?" · već povezano":""}</label>{(linked||schedule.packages.includes(p.id))&&form.public_visible&&<div className="mo-team-hours">{[["price","Individualna cena"],["weekend","Vikend cena"]].map(([key,label])=><label key={key}>{label} ({p.currency}{rateUnit[p.pricing_unit]||""})<input type="number" min="0" max="9999999999" step="0.01" placeholder={key==="price"?String(p.price??"Zajednička cena"):"Opciono"} value={rateDrafts[p.id]?.[key]??""} onChange={e=>setRateDrafts(old=>({...old,[p.id]:{price:"",weekend:"",...old[p.id],[key]:e.target.value,dirty:true}}))}/></label>)}</div>}</div>})}<small>Prazna individualna cena koristi zajednički cenovnik. Posebne zajedničke kalendarske tarife imaju prednost. Nova povezivanja traže jednog člana grupe po rezervaciji. Postojeća pravila i rezervacije ostaju nepromenjeni. Napredna podešavanja i odsustva su u sekciji Resursi.</small></>}</div>}
    <div className="mo-team-actions"><button type="submit" disabled={busy||!!(schedule?.enabled&&(!schedule.days.length||workspaceError))}><Localized text="Sačuvaj"/></button><button type="button" onClick={cancel}><Localized text="Odustani"/></button></div>
  </fieldset></form>}
  {loading?<p><Localized text="Učitavanje…"/></p>:members.length===0?<p><Localized text="Još nema članova tima."/></p>:<div className="mo-team-grid">{members.map(m=><MemberCard key={m.id} member={m}><small>{m.is_active?"Aktivan":"Arhiviran"} · {m.public_visible?"Javni profil":"Privatno"}</small><small>{m.notification_email?"Mejl za termine: "+m.notification_email:"Direktna mejl obaveštenja nisu podešena"}</small><div className="mo-team-actions"><button type="button" disabled={busy||workspaceLoading||!!workspaceError||!!form} onClick={()=>open(m)}><Localized text="Izmeni"/></button><button type="button" disabled={busy||!!form} onClick={()=>toggle(m)}><Localized text={m.is_active?"Arhiviraj":"Aktiviraj"}/></button></div></MemberCard>)}</div>}
 </section>;
}
