import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
const names={
"meetoutdoors-expired-bookings":["Istek zahteva","Oslobađa kapacitet kada istekne rok odgovora.",false],
"meetoutdoors-booking-schedule-reminders":["Podsetnici pred termin i istek zahteva","Domaćin: do 2 sata pred istek zahteva; obe strane: do 24 sata pred potvrđeni termin.",true],
"meetoutdoors-booking-outcome-reminders":["Potvrda realizacije","Podsetnici nakon završetka rezervacije.",true],
"meetoutdoors-missing-booking-confirmations":["Prosleđivanje administratoru","Otvara proveru kada potvrda realizacije nedostaje sedam dana.",true],
"meetoutdoors-host-profile-completion":["Dopuna profila domaćina","Postojeći sistem podsetnika za kompletiranje profila.",false]};
const kinds={booking_response_due:"Rok odgovora",booking_start_host:"Pred početak – domaćin",booking_start_guest:"Pred početak – korisnik"};
const fmt=v=>v?new Date(v).toLocaleString("sr-Latn-RS",{timeZone:"Europe/Belgrade"}):"—";
export default function AdminBookingAutomation({refresh}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(null),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError("");setConfirm(null);supabase.rpc("admin_booking_automation_status").then(({data,error})=>{if(active){setData(error?null:data);setError(error?.message||"");setLoading(false);}},()=>{if(active){setError("Pregled nije dostupan.");setLoading(false);}});return()=>{active=false;};},[refresh,revision]);
 async function toggle(){if(!confirm||busy)return;setBusy(true);setError("");try{const {data,error}=await supabase.rpc("admin_set_booking_automation",{p_job:confirm.name,p_active:!confirm.active});if(error||data!==true)throw error||new Error("Promena nije potvrđena.");setConfirm(null);setRevision(v=>v+1);}catch(e){setError(e.message||"Promena nije uspela.");}finally{setBusy(false);}}
 return <section className="ceoPanel"><small className="ceoKicker">OPERATIVNA KONTROLA</small><h2>Automatizacija rezervacija</h2><p>Upravljanje isključivo nefinansijskim zadacima. Provizije i fakturisanje nisu deo ovih kontrola.</p><button type="button" className="ceoBtn" disabled={busy||loading} onClick={()=>setRevision(v=>v+1)}>Osveži status</button>
 {error&&<p role="alert">{error}</p>}{loading?<p role="status">Učitavanje…</p>:data&&<>
 <div style={{display:"grid",gap:12,margin:"16px 0"}}>{data.jobs.map(j=>{const [label,desc,editable]=names[j.name]||[j.name,"",false];return <article key={j.name} style={{border:"1px solid #dce5e1",borderRadius:12,padding:14}}><strong>{label} · {j.active?"Uključeno":"Isključeno"}</strong><p>{desc}</p><small>Poslednje izvršenje: {fmt(j.last_start)} · {j.last_status||"Nema izvršenja"}.</small>{editable&&<div style={{marginTop:10}}><button type="button" className="ceoBtn" disabled={busy} onClick={()=>setConfirm(j)}>{j.active?"Isključi":"Uključi"}</button></div>}{!editable&&<p><small>Postojeći osnovni sistem, bez promene iz ovog panela.</small></p>}</article>;})}</div>
 {confirm&&<div role="alert" style={{border:"1px solid #9eaa9a",padding:14,borderRadius:10}}><strong>{confirm.active?"Isključiti":"Uključiti"}: {names[confirm.name]?.[0]}?</strong><p>{confirm.active?"Sledeća automatska izvršenja biće zaustavljena.":"Zadatak može poslati obaveštenja ili otvoriti proveru za postojeće rezervacije koje ispunjavaju uslove."}</p><button type="button" disabled={busy} onClick={()=>setConfirm(null)}>Odustani</button>{" "}<button type="button" disabled={busy} onClick={toggle}>{busy?"Čuvanje…":"Potvrdi promenu"}</button></div>}
 <h3>Evidencija novih podsetnika</h3>{data.sent.length?data.sent.map(x=><p key={x.kind}>{kinds[x.kind]||x.kind}: <b>{x.count}</b></p>):<p>Još nema evidentiranih podsetnika.</p>}
 <h3>Poslednje promene automatizacije</h3>{data.audit.length?data.audit.map((x,i)=><p key={i}>{fmt(x.created_at)} · {names[x.job_name]?.[0]||x.job_name}: {x.old_active?"uključeno":"isključeno"} → {x.new_active?"uključeno":"isključeno"}</p>):<p>Nema promena iz panela.</p>}
 <small>Obaveštenja se šalju unutar aplikacije. Status izvršenja nije potvrda da je korisnik pročitao poruku.</small></>}
 </section>;
}