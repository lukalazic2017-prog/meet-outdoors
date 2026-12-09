import SkiLessonFields from "../components/SkiLessonFields";
import { SKI_CATEGORY, isSki, skiLessonPayload } from "../utils/skiLessons";
import React, { useEffect, useState, useCallback } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../supabaseClient";
import "./HostInvitations.css";

const PURPOSES=[["adventures","Avanture"],["accommodation","Smeštaj"],["service","Usluge"],["rental","Iznajmljivanje"]];
const ACTIVITIES=["Hiking","Camping","Rafting","Cycling","Running","Basketball","Tennis","Fishing","Quad","Paragliding","Skiing","Archery","Boat rides","Other"];
const CATEGORIES={
  service:["Vodič","Instruktor","Instruktor streličarstva",SKI_CATEGORY,"Prevoz / transfer","Fotografija / video","Organizacija / team building","Servis / podrška","Ostalo"],
  rental:["Bicikli / e-bike","Kajak / SUP","Čamac","Quad / ATV","Ski / snowboard oprema","Streličarska oprema","Kamp oprema","Planinarska oprema","Penjačka / via ferrata oprema","Ostalo"],
  accommodation:["Vikendica","Apartman","Brvnara","Kuća","Soba","Kamp","Glamping","Planinarski dom","Etno domaćinstvo","Ostalo"],
};
const emptyProfile=()=>({full_name:"",city:"",country:"Srbija",bio:"",phone:"",instagram_url:"",website_url:"",avatar_url:"",cover_url:"",public_location:"",latitude:"",longitude:"",host_purposes:[],activities:[]});
const newListing=()=>({key:crypto.randomUUID(),kind:"service",title:"",category:"",description:"",location:"",price:"",currency:"RSD",capacity:"1",pricing_unit:"per_person",duration_minutes:"60",cover_url:"",gallery_urls:[]});
const labels={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
const normalize=(profile,listings)=>({
  profile: {...Object.fromEntries(Object.entries(profile).map(([k,v])=>[k,typeof v==="string"?v.trim()||null:v])),latitude:profile.latitude===""?null:Number(profile.latitude),longitude:profile.longitude===""?null:Number(profile.longitude)},
  listings:listings.map(({key,...l})=>({...l,price:l.price===""?null:l.price,ski_lesson:isSki(l)?skiLessonPayload(l.ski_lesson):null,category:l.kind==="adventure"?l.category.toLowerCase():l.category})),
});
function InputField({label,value,onChange,...props}){
  return <label>{label}<input value={value??""} onChange={e=>onChange(e.target.value)} {...props}/></label>;
}
function PhotoField({label,value,onChange,multiple=false}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function upload(e){
    const files=Array.from(e.target.files||[]); if(!files.length)return;
    setBusy(true);setError("");
    try{
      if(multiple&&files.length>10)throw Error("Najviše 10 dodatnih fotografija.");
      const urls=[];
      for(const file of files){
        if(!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)||file.size>8388608)throw Error("Fotografija mora biti JPEG, PNG, WEBP ili AVIF, do 8 MB.");
        const extension={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"}[file.type];
        const path=crypto.randomUUID()+"."+extension;
        const {error}=await supabase.storage.from("host-invitation-media").upload(path,file,{contentType:file.type});
        if(error)throw error;
        urls.push(supabase.storage.from("host-invitation-media").getPublicUrl(path).data.publicUrl);
      }
      onChange(multiple?urls:urls[0]);
    }catch(e){setError(e.message);}finally{setBusy(false);e.target.value="";}
  }
  return <div className="hiPhoto"><strong>{label}</strong>{multiple?<small>{value?.length||0} fotografija</small>:<input type="url" placeholder="https://… ili učitaj fotografiju" value={value||""} onChange={e=>onChange(e.target.value)}/>}<input aria-label={label+" — učitaj"} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple={multiple} disabled={busy} onChange={upload}/>{busy&&<small>Učitavanje…</small>}{error&&<small role="alert">{error}</small>}{(multiple?value:[value]).filter(Boolean).map((url,i)=><img key={i} src={url} alt={label}/>)}</div>;
}
export default function HostInvitations(){
  const {isAdmin,loading}=useAuth();
  const [email,setEmail]=useState(""),[profile,setProfile]=useState(emptyProfile),[listings,setListings]=useState([]);
  const [items,setItems]=useState([]),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[configured,setConfigured]=useState(null),[senderRestricted,setSenderRestricted]=useState(false);
  const refresh=useCallback(async()=>{
    const {data,error}=await supabase.rpc("admin_list_host_invitations");
    if(error)setError(error.message);else setItems(data||[]);
  },[]);
  useEffect(()=>{if(isAdmin){refresh();supabase.functions.invoke("host-invitations",{body:{action:"status"}}).then(({data,error})=>{setConfigured(!error&&data?.configured===true);setSenderRestricted(data?.senderRestricted===true);}).catch(()=>setConfigured(false));}},[isAdmin,refresh]);
  const change=(key,value)=>setProfile(p=>({...p,[key]:value}));
  const toggle=(key,value)=>setProfile(p=>({...p,[key]:p[key].includes(value)?p[key].filter(x=>x!==value):[...p[key],value]}));
  const updateListing=(id,key,value)=>setListings(ls=>ls.map(l=>l.key===id?{...l,[key]:value,...(key==="kind"?{category:""}:key==="category"&&value===SKI_CATEGORY?{pricing_unit:"per_hour"}:{})}:l));
  async function send(id){
    const {data,error}=await supabase.functions.invoke("host-invitations",{body:{action:"send",id}});
    if(error){let message;try{message=(await error.context?.json())?.error;}catch{}throw Error(message||"Slanje nije potvrđeno. Pozivnica ostaje sačuvana.");}
    if(!data?.sent)throw Error(data?.error||"Slanje nije potvrđeno.");
  }
  async function save(e){
    e.preventDefault();if(busy)return;
    setBusy(true);setError("");setNotice("");
    try{
      const prepared=normalize(profile,listings);
      const {error}=await supabase.rpc("admin_save_host_invitation",{p_email:email.trim(),p_profile:prepared.profile,p_listings:prepared.listings});
      if(error)throw error;
      setNotice("Pozivnica je sačuvana. Možeš je poslati iz liste.");
      setEmail("");setProfile(emptyProfile());setListings([]);
      await refresh();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function sendExisting(id){
    if(busy)return;setBusy(true);setError("");setNotice("");
    try{await send(id);setNotice("E-mail je predat servisu za slanje. Domaćin može da aktivira nalog.");}catch(e){setError(e.message);}finally{await refresh();setBusy(false);}
  }
  if(loading)return <main className="hiPage">Provera pristupa…</main>;
  if(!isAdmin)return <Navigate to="/admin-login" replace/>;
  return <main className="hiPage"><header className="hiHeader"><Link to="/admin/explore">← Kontrolni centar</Link><p>MEETOUTDOORS / ADMIN</p><h1>Pozovi domaćina.</h1><p>Pripremi profil, fotografije i ponude. Domaćin dobija pozivnicu, postavlja lozinku i lično potvrđuje dokumente i objavljivanje.</p></header>
    {configured===false&&<p className="hiError" role="alert">Slanje e-maila trenutno nije dostupno. Pripremljene pozivnice možeš sačuvati.</p>}
    {senderRestricted&&<p className="hiError" role="alert">Resend koristi testnu adresu @resend.dev. Za pozivnice drugim domaćinima potreban je verifikovan domen pošiljaoca.</p>}
    {error&&<p className="hiError" role="alert">{error}</p>}{notice&&<p className="hiNotice" role="status">{notice}</p>}
    <section className="hiCard"><h2>Novi domaćin</h2><form onSubmit={save} className="hiForm"><fieldset disabled={busy}>
      <div className="hiGrid">
      <InputField label="E-mail domaćina *" type="email" required value={email} onChange={setEmail} maxLength={254}/>
      <InputField label="Naziv domaćina *" required value={profile.full_name} onChange={v=>change("full_name",v)} maxLength={120}/>
      <InputField label="Grad" value={profile.city} onChange={v=>change("city",v)}/>
      <InputField label="Država" value={profile.country} onChange={v=>change("country",v)}/>
      <InputField label="Telefon" type="tel" value={profile.phone} onChange={v=>change("phone",v)}/>
      <InputField label="Instagram" type="url" value={profile.instagram_url} onChange={v=>change("instagram_url",v)}/>
      <InputField label="Web stranica" type="url" value={profile.website_url} onChange={v=>change("website_url",v)}/>
      <InputField label="Javna lokacija" value={profile.public_location} onChange={v=>change("public_location",v)}/>
      <InputField label="Geografska širina" type="number" step="any" min="-90" max="90" value={profile.latitude} onChange={v=>change("latitude",v)}/>
      <InputField label="Geografska dužina" type="number" step="any" min="-180" max="180" value={profile.longitude} onChange={v=>change("longitude",v)}/>
      </div>
      <label>Opis domaćina (80+ znakova za kompletan profil)<textarea rows={4} value={profile.bio} onChange={e=>change("bio",e.target.value)}/></label>
      <div className="hiGrid"><PhotoField label="Profilna fotografija" value={profile.avatar_url} onChange={v=>change("avatar_url",v)}/><PhotoField label="Naslovna fotografija" value={profile.cover_url} onChange={v=>change("cover_url",v)}/></div>
      <h3>Vrste usluga *</h3><div className="hiChecks">{PURPOSES.map(([v,label])=><label key={v}><input type="checkbox" checked={profile.host_purposes.includes(v)} onChange={()=>toggle("host_purposes",v)}/>{label}</label>)}</div>
      {profile.host_purposes.includes("adventures")&&<><h3>Aktivnosti</h3><div className="hiChecks">{ACTIVITIES.map(v=><label key={v}><input type="checkbox" checked={profile.activities.includes(v)} onChange={()=>toggle("activities",v)}/>{v}</label>)}</div></>}
      <h3>Pripremljene ponude ({listings.length}/20)</h3>
      {listings.map((l,i)=><section className="hiListing" key={l.key}><div className="hiRow"><strong>Ponuda {i+1}</strong><button className="hiSecondary" type="button" onClick={()=>setListings(ls=>ls.filter(x=>x.key!==l.key))}>Ukloni</button></div>
        <div className="hiGrid">
          <label>Vrsta ponude<select value={l.kind} onChange={e=>updateListing(l.key,"kind",e.target.value)}>{Object.entries(labels).map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label>
          <label>Kategorija *<select required value={l.category} onChange={e=>updateListing(l.key,"category",e.target.value)}><option value="">Izaberi</option>{(l.kind==="adventure"?profile.activities:CATEGORIES[l.kind]||[]).map(v=><option key={v}>{v}</option>)}</select></label>
          <InputField label="Naziv *" required maxLength={90} value={l.title} onChange={v=>updateListing(l.key,"title",v)}/>
          <InputField label="Lokacija *" required value={l.location} onChange={v=>updateListing(l.key,"location",v)}/>
          <InputField label={l.kind==="adventure"?"Cena po osobi *":l.kind==="accommodation"?"Cena po noći (prazno = na upit)":"Cena (prazno = na upit)"} type="number" required={l.kind==="adventure"} min="0" step="0.01" value={l.price} onChange={v=>updateListing(l.key,"price",v)}/>
          <label>Valuta<select value={l.currency} onChange={e=>updateListing(l.key,"currency",e.target.value)}><option>RSD</option><option>EUR</option></select></label>
          <InputField label="Kapacitet *" type="number" required min="1" max="99999" value={l.capacity} onChange={v=>updateListing(l.key,"capacity",v)}/>
          {l.kind==="adventure"?<InputField label="Trajanje (minuti) *" type="number" required min="1" max="99999" value={l.duration_minutes} onChange={v=>updateListing(l.key,"duration_minutes",v)}/>:l.kind!=="accommodation"&&<label>Jedinica cene<select value={l.pricing_unit} onChange={e=>updateListing(l.key,"pricing_unit",e.target.value)}>{[["per_person","po osobi"],["per_hour","po satu"],["per_day","po danu"],["per_item","po komadu"],["fixed","fiksna"]].map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label>}
        </div>
        {isSki(l)&&<SkiLessonFields value={l.ski_lesson} onChange={v=>updateListing(l.key,"ski_lesson",v)}/>}
        <label>Opis *<textarea required rows={3} maxLength={5000} value={l.description} onChange={e=>updateListing(l.key,"description",e.target.value)}/></label>
        <div className="hiGrid"><PhotoField label="Naslovna fotografija *" value={l.cover_url} onChange={v=>updateListing(l.key,"cover_url",v)}/><PhotoField label="Galerija" multiple value={l.gallery_urls} onChange={v=>updateListing(l.key,"gallery_urls",v)}/></div>
      </section>)}
      <button type="button" className="hiSecondary" disabled={listings.length>=20} onClick={()=>setListings(ls=>[...ls,{...newListing(),location:profile.city}])}>+ Dodaj ponudu</button>
      <p className="hiHint">Koristi samo podatke i fotografije koje je domaćin odobrio za javno prikazivanje. Neobjavljeni podaci ostaju u pozivnici do aktivacije.</p>
      <button type="submit" className="hiPrimary" disabled={busy}>{busy?"Čuvanje…":"Sačuvaj pripremljenu pozivnicu"}</button>
    </fieldset></form></section>
    <section className="hiCard"><div className="hiRow"><h2>Pripremljene pozivnice</h2><button type="button" className="hiSecondary" disabled={busy} onClick={refresh}>Osveži</button></div>
      {!items.length&&<p>Još nema pozivnica.</p>}
      {items.map(i=><article className="hiRow hiInvite" key={i.id}><div><strong>{i.name}</strong><p>{i.email}</p><small>{i.accepted_at?"Aktiviran nalog":i.sent_at?"Poslata — čeka aktivaciju":"Sačuvana — nije potvrđeno slanje"}{!i.accepted_at?" · "+i.listings+" ponuda":""}</small></div>{!i.accepted_at&&<button type="button" className="hiPrimary" disabled={busy||configured===false} onClick={()=>sendExisting(i.id)}>{i.sent_at?"Pošalji ponovo":"Pošalji pozivnicu"}</button>}</article>)}
    </section>
  </main>;
}
