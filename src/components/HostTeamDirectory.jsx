import React, {useCallback,useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
import "./HostTeamDirectory.css";

const blank={full_name:"",role_name:"",public_bio:"",public_visible:false,photo_path:null,is_active:true,specialties:"",languages:"",qualifications:""};
const cols="id,full_name,role_name,public_bio,public_visible,photo_path,is_active,specialties,languages,qualifications";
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
 const [members,setMembers]=useState([]);
 useEffect(()=>{let live=true;setMembers([]);if(!hostId)return undefined;
  supabase.rpc("get_public_host_team_details",{p_host_id:hostId}).then(({data,error})=>{if(live&&!error)setMembers(data||[]);}).catch(()=>{});
  return()=>{live=false;};
 },[hostId]);
 if(!members.length)return null;
 return <section className="mo-team" aria-label="Upoznaj naš tim"><header><small>MEETOUTDOORS · TEAM</small><h2><Localized text="Upoznaj naš tim"/></h2></header><div className="mo-team-grid">{members.map(m=><MemberCard key={m.id} member={m}/>)}</div></section>;
}

export default function HostTeamDirectory({hostId}){
 const [members,setMembers]=useState([]),[form,setForm]=useState(null),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{if(!hostId)return;setLoading(true);setError("");try{const {data,error}=await supabase.from("host_team_members").select(cols).eq("host_id",hostId).order("full_name");if(error)throw error;setMembers(data||[]);}catch(e){setError(e.message);}finally{setLoading(false);}},[hostId]);
 useEffect(()=>{void load();},[load]);
 const open=member=>{setForm(member?{...member}:{...blank});setFile(null);setError("");setNotice("");};
 const cancel=()=>{setForm(null);setFile(null);};
 async function save(e){
  e.preventDefault();if(busy||!form||!hostId)return;
  setBusy(true);setError("");setNotice("");
  let uploaded=null,committed=false;
  try{
   const name=String(form.full_name||"").trim(),role=String(form.role_name||"").trim();
   if(!name||!role||name.length>100||role.length>100)throw Error("Unesi ime i ulogu (do 100 znakova).");
   if(file){
    const blob=await resizePhoto(file);
    uploaded=hostId+"/team-"+crypto.randomUUID()+".jpg";
    const {error}=await supabase.storage.from("avatars").upload(uploaded,blob,{contentType:"image/jpeg",cacheControl:"3600",upsert:false});if(error){uploaded=null;throw error;}
   }
   const nextPhoto=uploaded||form.photo_path||null;
   if(form.public_visible&&!nextPhoto)throw Error("Dodaj fotografiju pre javnog prikaza člana tima.");
   const payload={full_name:name,role_name:role,public_bio:form.public_bio.trim(),public_visible:!!form.public_visible,photo_path:nextPhoto,is_active:form.is_active!==false,specialties:String(form.specialties||"").trim(),languages:String(form.languages||"").trim(),qualifications:String(form.qualifications||"").trim()};
   const query=form.id?supabase.from("host_team_members").update(payload).eq("host_id",hostId).eq("id",form.id):supabase.from("host_team_members").insert({...payload,host_id:hostId});
   const {data,error}=await query.select(cols).single();if(error||!data)throw error||Error("Čuvanje nije uspelo.");
   committed=true;
   const previous=members.find(m=>m.id===form.id)?.photo_path;
   if(previous&&previous!==nextPhoto)await supabase.storage.from("avatars").remove([previous]).catch(()=>{});
   setMembers(old=>[...old.filter(m=>m.id!==data.id),data].sort((a,b)=>a.full_name.localeCompare(b.full_name)));
   cancel();setNotice("Član tima je sačuvan.");
  }catch(e){if(uploaded&&!committed)await supabase.storage.from("avatars").remove([uploaded]).catch(()=>{});setError(e.message||"Čuvanje nije uspelo.");}finally{setBusy(false);}
 }
 async function toggle(member){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{const {data,error}=await supabase.from("host_team_members").update({is_active:!member.is_active}).eq("host_id",hostId).eq("id",member.id).select(cols).single();if(error)throw error;setMembers(old=>old.map(m=>m.id===data.id?data:m));setNotice(data.is_active?"Član je aktiviran.":"Član je arhiviran.");}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <section className="mo-team" id="host-team">
  <header><div><small>MEETOUTDOORS BUSINESS</small><h2><Localized text="Tim i saradnici"/></h2><p><Localized text="Dodaj instruktore, vodiče i druge članove tima. Javni prikaz je opcioni."/></p></div><button type="button" disabled={busy||loading||!!form} onClick={()=>open(null)}><Localized text="Dodaj člana"/></button></header>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {form&&<form className="mo-team-form" onSubmit={save}><fieldset disabled={busy}>
    <label><Localized text="Ime i prezime"/><input required maxLength={100} value={form.full_name} onChange={e=>setForm(f=>({...f,full_name:e.target.value}))}/></label>
    <label><Localized text="Uloga"/><input required maxLength={100} placeholder="Instruktor skijanja, vodič..." value={form.role_name||""} onChange={e=>setForm(f=>({...f,role_name:e.target.value}))}/></label>
    <label><Localized text="Kratak opis iskustva"/><textarea maxLength={500} rows={3} value={form.public_bio||""} onChange={e=>setForm(f=>({...f,public_bio:e.target.value}))}/></label>
    <label>Specijalnosti<input maxLength={250} value={form.specialties||""} onChange={e=>setForm(f=>({...f,specialties:e.target.value}))}/></label>
    <label>Jezici<input maxLength={150} value={form.languages||""} onChange={e=>setForm(f=>({...f,languages:e.target.value}))}/></label>
    <label>Kvalifikacije (navod domaćina, nije verifikacija)<textarea maxLength={500} value={form.qualifications||""} onChange={e=>setForm(f=>({...f,qualifications:e.target.value}))}/></label>
    {form.photo_path&&<div><img src={photoUrl(form.photo_path)} width="80" height="80" alt=""/><button type="button" onClick={()=>{setForm(f=>({...f,photo_path:null,public_visible:false}));setFile(null);}}><Localized text="Ukloni fotografiju"/></button></div>}
    <label><Localized text="Fotografija člana tima"/><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
    <label className="mo-team-check"><input type="checkbox" checked={form.public_visible} onChange={e=>setForm(f=>({...f,public_visible:e.target.checked}))}/><Localized text="Prikaži na javnom profilu uz dozvolu člana tima"/></label>
    <small><Localized text="Javni profil prikazuje ime, ulogu, opis, specijalnosti, jezike, navedene kvalifikacije i fotografiju. Podaci za kontakt ostaju privatni."/></small>
    <div className="mo-team-actions"><button type="submit" disabled={busy}><Localized text="Sačuvaj"/></button><button type="button" onClick={cancel}><Localized text="Odustani"/></button></div>
  </fieldset></form>}
  {loading?<p><Localized text="Učitavanje…"/></p>:members.length===0?<p><Localized text="Još nema članova tima."/></p>:<div className="mo-team-grid">{members.map(m=><MemberCard key={m.id} member={m}><small>{m.is_active?"Aktivan":"Arhiviran"} · {m.public_visible?"Javni profil":"Privatno"}</small><div className="mo-team-actions"><button type="button" disabled={busy||!!form} onClick={()=>open(m)}><Localized text="Izmeni"/></button><button type="button" disabled={busy||!!form} onClick={()=>toggle(m)}><Localized text={m.is_active?"Arhiviraj":"Aktiviraj"}/></button></div></MemberCard>)}</div>}
 </section>;
}
