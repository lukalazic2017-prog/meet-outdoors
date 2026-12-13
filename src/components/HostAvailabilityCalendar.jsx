import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {supabase} from "../supabaseClient";
import "./HostAvailabilityCalendar.css";

const zone="Europe/Belgrade";
const empty={packages:[],blocks:[],bookings:[]};
const format=new Intl.DateTimeFormat("sr-Latn-RS",{dateStyle:"medium",timeStyle:"short",timeZone:zone});
const dateKey=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:zone});
const key=(date)=>{const p=Object.fromEntries(dateKey.formatToParts(date).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;};
const utcKey=d=>d.toISOString().slice(0,10);
const monthOf=d=>new Date(Date.UTC(d.getFullYear(),d.getMonth(),1));
const label={accommodation:"Smeštaj",adventure:"Avantura",service:"Usluga",rental:"Iznajmljivanje"};
const blank={packageId:"",start:"",end:"",reason:"Privatna rezervacija / nedostupnost"};

export default function HostAvailabilityCalendar({hostId,refreshKey,packageId}){
 const [month,setMonth]=useState(()=>monthOf(new Date()));
 const [data,setData]=useState(empty);
 const [form,setForm]=useState(()=>({...blank,packageId:packageId||""}));
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [selectedDay,setSelectedDay]=useState("");
 const [removeId,setRemoveId]=useState(null);
 const [editId,setEditId]=useState(null);
 const seq=useRef(0);
 const load=useCallback(async()=>{
  const id=++seq.current;setLoading(true);setError("");
  // Pad UTC month boundaries so local-midnight bookings remain visible.
  const start=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),0));
  const end=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,2));
  const {data:result,error:err}=await supabase.rpc("get_my_availability_calendar",{p_start:start.toISOString(),p_end:end.toISOString()});
  if(id!==seq.current)return;
  if(err){setData(empty);setError(err.message||"Kalendar nije dostupan.");}
  else {const value=result||empty;setData({...value,packages:value.packages.filter(p=>!packageId||p.id===packageId)});}
  setLoading(false);
 },[month,packageId]);
 const invalidate=useCallback(()=>{seq.current+=1;},[]);
 useEffect(()=>{void load();return invalidate;},[load,hostId,refreshKey,invalidate]);
 const rows=useMemo(()=>[
  ...data.blocks.map(x=>({...x,kind:"block"})),
  ...data.bookings.map(x=>({...x,kind:"booking"}))
 ].sort((a,b)=>a.starts_at.localeCompare(b.starts_at)),[data]);
 const first=(month.getUTCDay()+6)%7;
 const count=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
 const days=Array.from({length:count},(_,i)=>utcKey(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),i+1))));
 const onDay=(row,d)=>key(new Date(row.starts_at))<=d&&key(new Date(new Date(row.ends_at).getTime()-1))>=d;
 const visible=rows.filter(r=>selectedDay?onDay(r,selectedDay):days.some(d=>onDay(r,d)));
 const selected=data.packages.find(p=>p.id===form.packageId);
 function edit(row){const p=data.packages.find(p=>p.id===row.package_id);if(!p)return;const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:p.timezone||zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});const local=v=>{const x=Object.fromEntries(fmt.formatToParts(new Date(v)).map(x=>[x.type,x.value]));return x.year+"-"+x.month+"-"+x.day+"T"+x.hour+":"+x.minute;};setForm({packageId:p.id,start:local(row.starts_at),end:local(row.ends_at),reason:row.reason});setEditId(row.id);setRemoveId(null);setError("");setNotice("");}
 function shift(n){setSelectedDay("");setMonth(m=>new Date(Date.UTC(m.getUTCFullYear(),m.getUTCMonth()+n,1)));}
 async function add(e){
  e.preventDefault();if(busy||!selected)return;
  setBusy(true);setError("");setNotice("");
  try{
   const {error:err}=await supabase.rpc(editId?"replace_my_availability_block":"add_my_availability_block",{...(editId?{p_block_id:editId}:{p_package_id:form.packageId}),p_start_local:form.start,p_end_local:form.end,p_reason:form.reason});
   if(err)throw err;
   setNotice("Termin je blokiran. Nove rezervacije u tom periodu nisu moguće.");
   setEditId(null);setForm(f=>({...blank,packageId:f.packageId}));await load();
  }catch(err){setError(err.message||"Blokiranje nije uspelo.");}finally{setBusy(false);}
 }
 async function remove(id){
  if(busy)return;setBusy(true);setError("");setNotice("");
  try{
   const {data:ok,error:err}=await supabase.rpc("remove_my_availability_block",{p_block_id:id});
   if(err||!ok)throw err||new Error("Blokada više nije dostupna.");
   setRemoveId(null);setNotice("Blokada je uklonjena.");await load();
  }catch(err){setError(err.message||"Uklanjanje nije uspelo.");}finally{setBusy(false);}
 }
 return <section className="mo-availability" aria-label="Kalendar dostupnosti">
  <header><div><small>UPRAVLJANJE KAPACITETIMA</small><h2>Kalendar dostupnosti</h2><p>Rezervacije i blokirani termini na jednom mestu. Evidentirajte i termine zauzete van MeetOutdoors-a.</p></div><button type="button" onClick={()=>void load()} disabled={loading||busy}>Osveži</button></header>
  <div className="mo-av-month"><button type="button" onClick={()=>shift(-1)} aria-label="Prethodni mesec">‹</button><strong>{new Intl.DateTimeFormat("sr-Latn-RS",{month:"long",year:"numeric",timeZone:"UTC"}).format(month)}</strong><button type="button" onClick={()=>shift(1)} aria-label="Sledeći mesec">›</button></div>
  <div className="mo-av-grid">
   {["Po","Ut","Sr","Če","Pe","Su","Ne"].map(d=><small key={d}>{d}</small>)}
   {Array.from({length:first},(_,i)=><span key={"empty"+i}/>)}
   {days.map((d,i)=>{const items=rows.filter(r=>onDay(r,d));return <button type="button" key={d} aria-pressed={selectedDay===d} aria-label={d+", "+items.length+" zapisa"} onClick={()=>setSelectedDay(s=>s===d?"":d)}><span>{i+1}</span><span className="mo-av-dots">{items.some(r=>r.kind==="block")&&<i className="block"/>}{items.some(r=>r.status==="pending")&&<i className="pending"/>}{items.some(r=>r.kind==="booking"&&r.status!=="pending")&&<i className="confirmed"/>}</span></button>;})}
  </div>
  <div className="mo-av-legend"><span>● Blokirano</span><span>● Na čekanju</span><span>● Potvrđeno</span></div>
  <p className="mo-av-muted">Prikaz vremena: Srbija. Kalendar prikazuje sve vaše rezervacije i blokade, uključujući povezane resurse. Oznake prikazuju zauzete termine; ne znače da je ceo kapacitet rasprodat.</p>
  {error&&<p role="alert" className="mo-av-error">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  <div className="mo-av-body">
   <form onSubmit={add}>
    <h3>{editId?"Izmeni blokirani termin":"Blokiraj termin"}</h3>
    <label>Ponuda<select required value={form.packageId} disabled={busy||loading||!!editId} onChange={e=>setForm(f=>({...f,packageId:e.target.value}))}><option value="">Izaberite ponudu</option>{data.packages.map(p=><option key={p.id} value={p.id}>{label[p.category]} — {p.title}</option>)}</select></label>
    <p className="mo-av-muted">Blokira ceo izabrani resurs, uključujući povezane ponude koje dele kapacitet. Vreme unosa: {selected?.timezone||zone}.</p>
    <label>Od<input type="datetime-local" required value={form.start} onChange={e=>setForm(f=>({...f,start:e.target.value}))}/></label>
    <label>Do<input type="datetime-local" required value={form.end} min={form.start||undefined} onChange={e=>setForm(f=>({...f,end:e.target.value}))}/></label>
    <label>Razlog (privatno)<input required maxLength={200} value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))}/></label>
    <button className="mo-av-primary" type="submit" disabled={busy||loading||!selected}>{busy?"Obrada…":editId?"Sačuvaj izmenu":"Blokiraj ceo kapacitet"}</button>{editId&&<button type="button" disabled={busy} onClick={()=>{setEditId(null);setForm(f=>({...blank,packageId:f.packageId}));}}>Odustani od izmene</button>}
    {!loading&&!data.packages.length&&<p className="mo-av-muted">Dodajte aktivnu ponudu da biste mogli da upravljate terminima.</p>}
   </form>
   <div className="mo-av-list"><h3>{selectedDay||"Termini ovog meseca"}</h3>{selectedDay&&<button type="button" onClick={()=>setSelectedDay("")}>Prikaži ceo mesec</button>}
    {loading?<p>Učitavanje…</p>:!visible.length?<p className="mo-av-muted">Nema evidentiranih termina za ovaj period.</p>:visible.map(row=><article key={row.kind+row.id}><strong>{row.title}</strong><small>{format.format(new Date(row.starts_at))} – {format.format(new Date(row.ends_at))}</small><span>{row.kind==="block"?"Blokirano · "+row.reason:row.status==="pending"?"Rezervacija na čekanju":row.source&&row.source!=="platform"?"Ručna rezervacija":"Potvrđena rezervacija"}</span>{row.kind==="block"&&(removeId===row.id?<div className="mo-av-actions"><button type="button" disabled={busy} onClick={()=>void remove(row.id)}>Potvrdi uklanjanje</button><button type="button" disabled={busy} onClick={()=>setRemoveId(null)}>Odustani</button></div>:<div className="mo-av-actions"><button type="button" disabled={busy||!!editId||!data.packages.some(p=>p.id===row.package_id)} onClick={()=>edit(row)}>Izmeni</button><button type="button" disabled={busy||!!editId} onClick={()=>setRemoveId(row.id)}>Ukloni blokadu</button></div>)}</article>)}
   </div>
  </div>
 </section>;
}
