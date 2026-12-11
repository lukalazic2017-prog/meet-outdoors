import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {useLanguage} from "../i18n";
import "./HostAvailabilityCalendar.css";
const defaults=()=>Array.from({length:7},(_,i)=>i<5?{start:540,end:1020}:null);
const labels={
sr:["Radno vreme ponude","Ponavlja se svake nedelje. Ceo termin mora biti unutar radnog vremena. Za višednevno iznajmljivanje bez ograničenja ostavite isključeno.","Ograniči rezervacije radnim vremenom","Ponedeljak","Utorak","Sreda","Četvrtak","Petak","Subota","Nedelja","Otvoreno","Od","Do","Sačuvaj","Sačuvano. Postojeće rezervacije nisu promenjene.","Učitavanje…","Podešavanja nisu dostupna.","Početak mora biti pre završetka.","Lokalno vreme ponude","Pokušaj ponovo"],
en:["Offer opening hours","Repeats every week. The entire booking must fit within opening hours. Leave disabled for unrestricted multi-day rentals.","Restrict bookings to opening hours","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday","Open","From","To","Save","Saved. Existing bookings are unchanged.","Loading…","Settings unavailable.","Start must be before end.","Offer local time","Retry"],
de:["Öffnungszeiten des Angebots","Wiederholt sich jede Woche. Die gesamte Buchung muss innerhalb der Öffnungszeiten liegen. Für uneingeschränkte mehrtägige Mieten deaktiviert lassen.","Buchungen auf Öffnungszeiten beschränken","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag","Geöffnet","Von","Bis","Speichern","Gespeichert. Bestehende Buchungen bleiben unverändert.","Wird geladen…","Einstellungen nicht verfügbar.","Beginn muss vor Ende liegen.","Ortszeit des Angebots","Erneut versuchen"]};
const time=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
function TimeSelect({value,end,onChange,disabled,label}){
 const values=[...new Set([...Array.from({length:48},(_,i)=>end?(i+1)*30:i*30),value])].sort((a,b)=>a-b);
 return <label style={{display:"grid",gap:4,minWidth:80}}>{label}<select value={value} disabled={disabled} onChange={e=>onChange(Number(e.target.value))}>{values.map(v=><option key={v} value={v}>{time(v)}</option>)}</select></label>;
}
export default function HostWeeklyHours({packageId}){
 const {language}=useLanguage(),w=labels[language]||labels.sr;
 const [state,setState]=useState(null),[enabled,setEnabled]=useState(false),[hours,setHours]=useState(defaults),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;setState(null);setError("");setNotice("");supabase.rpc("get_my_booking_weekly_hours",{p_package_id:packageId}).then(({data,error})=>{if(!active)return;if(error||!data){setError(error?.message||"");setState({error:true});return;}setEnabled(!!data.enabled);setHours(data.hours||defaults());setState(data);},()=>{if(active)setState({error:true});});return()=>{active=false;};},[packageId,revision]);
 const change=(i,v)=>{setHours(old=>old.map((x,j)=>i===j?v:x));setNotice("");};
 async function save(e){e.preventDefault();if(!state||state.error||busy)return;setError("");setNotice("");if(enabled&&hours.some(x=>x&&x.start>=x.end)){setError(w[17]);return;}setBusy(true);try{const {data,error}=await supabase.rpc("set_my_booking_weekly_hours",{p_package_id:packageId,p_enabled:enabled,p_hours:enabled?hours:null});if(error||!data)throw error||new Error(w[16]);setNotice(w[14]);}catch(e){setError(e.message||w[16]);}finally{setBusy(false);}}
 return <section className="mo-availability" aria-label={w[0]}><header><div><small>MEETOUTDOORS</small><h2>{w[0]}</h2><p>{w[1]}</p></div></header>
 {error&&<p role="alert" className="mo-av-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!state?<p>{w[15]}</p>:state.error?<div><p>{w[16]}</p><button type="button" onClick={()=>setRevision(v=>v+1)}>{w[19]}</button></div>:<form onSubmit={save}><p><small>{w[18]}: {state.timezone}</small></p><label><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>{setEnabled(e.target.checked);setNotice("");}}/> {w[2]}</label>
 {enabled&&<div style={{display:"grid",gap:8,margin:"12px 0"}}>{hours.map((x,i)=><div key={i} style={{display:"flex",flexWrap:"wrap",alignItems:"end",gap:10,borderBottom:"1px solid #dce5e1",padding:"8px 0"}}><strong style={{minWidth:100,flex:1}}>{w[i+3]}</strong><label><input type="checkbox" checked={!!x} disabled={busy} onChange={e=>change(i,e.target.checked?{start:540,end:1020}:null)}/> {w[10]}</label>{x&&<><TimeSelect label={w[11]} value={x.start} disabled={busy} onChange={v=>change(i,{...x,start:v})}/><TimeSelect label={w[12]} end value={x.end} disabled={busy} onChange={v=>change(i,{...x,end:v})}/></>}</div>)}</div>}
 <button type="submit" className="mo-av-primary" disabled={busy}>{busy?w[15]:w[13]}</button></form>}
 </section>;
}