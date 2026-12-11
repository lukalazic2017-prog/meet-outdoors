import React,{useEffect,useState} from "react";
import {Link,useParams,useSearchParams} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import HostBookingConfirmation from "../components/HostBookingConfirmation";
import HostBookingPricing from "../components/HostBookingPricing";
import HostCancellationSettings from "../components/HostCancellationSettings";
import HostAvailabilityCalendar from "../components/HostAvailabilityCalendar";
import "../components/HostAvailabilityCalendar.css";

const types={adventure:{field:"event_id",path:"event",label:"Avantura"},accommodation:{field:"accommodation_id",path:"accommodation",label:"Smeštaj"},service:{field:"offer_id",path:"service",label:"Usluga"},rental:{field:"offer_id",path:"rental",label:"Oprema"}};
export default function ListingBookingSettings(){
 const {category,resourceId}=useParams(),[params]=useSearchParams(),{profile,isHost,loading:authLoading}=useAuth();
 const type=Object.prototype.hasOwnProperty.call(types,category)?types[category]:null;
 const hostId=profile?.id,unit=params.get("unit"),[state,setState]=useState({key:"",rows:[],error:""}),[choice,setChoice]=useState(""),[revision,setRevision]=useState(0);
 const key=[category,resourceId,hostId,unit,revision].join(":");
 useEffect(()=>{let active=true;if(!type||!hostId||!isHost||!/^\d+$/.test(resourceId||""))return;
 supabase.from("packages").select("id,title,is_active,price,currency,capacity,booking_mode,duration_minutes,start_date,end_date,accommodation_unit_id,offer_variant_id").eq("host_id",hostId).eq("booking_category",category).eq(type.field,resourceId).order("title").then(({data,error})=>{if(active){setState({key,rows:data||[],error:error?.message||""});setChoice("");}},()=>{if(active)setState({key,rows:[],error:"Podešavanja nisu dostupna."});});return()=>{active=false;};
 },[key,type,hostId,isHost,resourceId,category]);
 const current=state.key===key, rows=current?state.rows:[], selected=rows.find(p=>p.id===choice)||(unit?rows.find(p=>String(p.accommodation_unit_id)===unit||String(p.offer_variant_id)===unit):rows.find(p=>p.is_active)||rows[0]);
 const back=type?"/"+type.path+"/"+resourceId:"/dashboard";
 if(authLoading)return <main className="mo-availability">Učitavanje…</main>;
 if(!hostId||!isHost)return <main className="mo-availability"><h2>Podešavanja su dostupna domaćinu.</h2><Link to="/login">Prijavi se</Link></main>;
 if(!type||!/^\d+$/.test(resourceId||""))return <main className="mo-availability">Ponuda nije dostupna. <Link to="/dashboard">Nazad</Link></main>;
 return <main style={{maxWidth:1100,margin:"24px auto",padding:"0 12px 80px"}}>
 <section className="mo-availability"><small>KORAK 2 · PODEŠAVANJA PONUDE</small><h1>Rezervacije i dostupnost</h1><p>Osnovna ponuda se čuva u prvom koraku. Ovde upravljate pravilima, tarifama i kalendarom baš te ponude. Promene se čuvaju pojedinačno, bez promene ranijih rezervacija.</p><Link to={back}>← Detalji ponude</Link> · <Link to="/dashboard#booking-setup">Spremnost naloga</Link> · <Link to="/host-bookings">Sve rezervacije</Link> <button type="button" onClick={()=>setRevision(v=>v+1)}>Osveži</button>
 {!current?<p>Učitavanje ponude…</p>:state.error?<p role="alert">{state.error}</p>:!rows.length?<p>Nema povezanog paketa. Proverite da li je ponuda vaša i da li su osnovni podaci sačuvani.</p>:<>
 <label style={{display:"grid",gap:6,margin:"16px 0"}}>Ponuda / jedinica / varijanta<select value={selected?.id||""} onChange={e=>setChoice(e.target.value)}>{!selected&&<option value="">Izaberite ponudu</option>}{rows.map(p=><option key={p.id} value={p.id}>{p.title} {p.is_active?"":"(rezervacije nisu aktivne)"}</option>)}</select></label>
 {!selected&&<p role="status">Izabrana jedinica ili varijanta još nema povezan paket. Proverite njena osnovna podešavanja.</p>}{selected&&<div><strong>{selected.title}</strong><p>Osnovna cena: {selected.price==null?"Na upit":selected.price+" "+selected.currency} · Kapacitet: {selected.capacity??"nije unet"}</p>{!selected.is_active?<><p role="status">Paket nije aktivan za rezervisanje. Proverite osnovna podešavanja i spremnost naloga pre naprednih podešavanja.</p>{category==="adventure"&&selected.booking_mode==="on_request"&&!selected.duration_minutes&&<p>Nedostaje trajanje avanture.</p>}{category==="adventure"&&<Link to={"/edit-event/"+resourceId}>Uredi osnovne podatke avanture</Link>}</>:<p>Osnovni paket je aktivan. Dostupnost gostima zavisi i od spremnosti naloga, termina i kapaciteta.</p>}</div>}
 </>}
 </section>
 {selected?.is_active&&<React.Fragment key={selected.id+":"+revision}><HostBookingConfirmation hostId={hostId} packageId={selected.id}/><HostBookingPricing hostId={hostId} packageId={selected.id}/><HostCancellationSettings hostId={hostId} packageId={selected.id}/><HostAvailabilityCalendar hostId={hostId} packageId={selected.id}/></React.Fragment>}
 </main>;
}