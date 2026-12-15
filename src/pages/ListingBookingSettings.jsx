import {HostLessonPassEditor} from "../components/LessonPasses";
import HostTeamOfferPricing from "../components/HostTeamOfferPricing";
import HostWeeklyHours from "../components/HostWeeklyHours";
import React,{useEffect,useState} from "react";
import {Link,useParams,useSearchParams} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import HostBookingConfirmation from "../components/HostBookingConfirmation";
import HostBookingPricing from "../components/HostBookingPricing";
import HostCancellationSettings from "../components/HostCancellationSettings";
import HostAvailabilityCalendar from "../components/HostAvailabilityCalendar";
import "../components/HostAvailabilityCalendar.css";

function OptionalSettings({title,children}){return <details style={{margin:"14px 0",padding:14,border:"1px solid #dce5e1",borderRadius:14,background:"#fff"}}><summary style={{cursor:"pointer",fontWeight:700,color:"#233d32",padding:6}}>{title}</summary><div style={{marginTop:12}}>{children}</div></details>;}
const types={adventure:{field:"event_id",path:"event",label:"Avantura"},accommodation:{field:"accommodation_id",path:"accommodation",label:"Smeštaj"},service:{field:"offer_id",path:"service",label:"Usluga"},rental:{field:"offer_id",path:"rental",label:"Oprema"}};
export default function ListingBookingSettings(){
 const {category,resourceId}=useParams(),[params]=useSearchParams(),{profile,isHost,loading:authLoading}=useAuth();
 const type=Object.prototype.hasOwnProperty.call(types,category)?types[category]:null;
 const hostId=profile?.id,unit=params.get("unit"),[state,setState]=useState({key:"",rows:[],error:""}),[choice,setChoice]=useState(""),[revision,setRevision]=useState(0);
 const key=[category,resourceId,hostId,unit,revision].join(":");
 useEffect(()=>{let active=true;if(!type||!hostId||!isHost||!/^\d+$/.test(resourceId||""))return;
 supabase.from("packages").select("id,title,is_active,price,currency,capacity,booking_mode,duration_minutes,start_date,end_date,accommodation_unit_id,offer_variant_id").eq("host_id",hostId).eq("booking_category",category).eq(type.field,resourceId).order("title").then(({data,error})=>{if(active){setState({key,rows:data||[],error:error?.message||""});setChoice("");}},()=>{if(active)setState({key,rows:[],error:"Podešavanja nisu dostupna."});});return()=>{active=false;};
 },[key,type,hostId,isHost,resourceId,category]);
 const [readiness,setReadiness]=useState({key:"",data:null,error:""});
 useEffect(()=>{let active=true;if(!hostId||!isHost)return;supabase.rpc("get_my_host_booking_setup").then(({data,error})=>{if(active)setReadiness({key,data:data?{profile_complete:data.profile_complete,legal_accepted:data.legal_accepted,commercial_accepted:data.commercial_accepted,commercial_required:data.commercial_required,can_receive_bookings:data.can_receive_bookings}:null,error:error?.message||""});},()=>{if(active)setReadiness({key,data:null,error:"Provera naloga nije dostupna."});});return()=>{active=false;};},[hostId,isHost,key]);
 const ready=readiness.key===key?readiness.data:null;
 const current=state.key===key, rows=current?state.rows:[], selected=rows.find(p=>p.id===choice)||(unit?rows.find(p=>String(p.accommodation_unit_id)===unit||String(p.offer_variant_id)===unit):rows.find(p=>p.is_active)||rows[0]);
 const back=type?"/"+type.path+"/"+resourceId:"/dashboard";
 if(authLoading)return <main className="mo-availability">Učitavanje…</main>;
 if(!hostId||!isHost)return <main className="mo-availability"><h2>Podešavanja su dostupna domaćinu.</h2><Link to="/login">Prijavi se</Link></main>;
 if(!type||!/^\d+$/.test(resourceId||""))return <main className="mo-availability">Ponuda nije dostupna. <Link to="/dashboard">Nazad</Link></main>;
 return <main style={{maxWidth:1100,margin:"24px auto",padding:"0 12px 80px"}}>
 <section className="mo-availability"><small>PODEŠAVANJA PONUDE</small><h1>Termini i rezervacije</h1><p>Osnovna ponuda je sačuvana. Podesi raspoloživost ako želiš. Ostale opcije možeš promeniti kasnije.</p><Link to="/dashboard" style={{display:"inline-block",padding:"10px 16px",margin:"8px 8px 12px 0",borderRadius:10,background:"#233d32",color:"white",textDecoration:"none",fontWeight:700}}>Gotovo · Poslovni panel →</Link><Link to={back}>← Detalji ponude</Link> · <Link to="/dashboard#booking-setup">Spremnost naloga</Link> · <Link to="/host-bookings">Sve rezervacije</Link> <button type="button" onClick={()=>setRevision(v=>v+1)}>Osveži</button>
 <details open={ready?.can_receive_bookings?undefined:true} style={{border:"1px solid #dce5e1",borderRadius:12,padding:12,margin:"16px 0"}}><summary style={{cursor:"pointer",fontWeight:650}}>{ready?.can_receive_bookings?"✓ Nalog je spreman za rezervacije":"Spremnost naloga za rezervacije"}</summary>{ready?<><p>{ready.can_receive_bookings?"Nalog ispunjava uslove za rezervisanje.":"Rezervacije još nisu omogućene za nalog."}</p><ul><li>{ready.profile_complete?"✓ Profil je kompletan":"Dopunite profil i kontakt podatke."} {!ready.profile_complete&&<Link to="/edit-profile">Uredi profil</Link>}</li><li>{ready.legal_accepted?"✓ Pravni i bezbednosni uslovi prihvaćeni":"Potvrdite pravne i bezbednosne uslove."}</li><li>{ready.commercial_required===false?"✓ Komercijalni uslovi nisu obavezni dok je provizija 0%":ready.commercial_accepted?"✓ Komercijalni uslovi prihvaćeni":"Prihvatite komercijalne uslove u panelu."} {ready.commercial_required!==false&&!ready.commercial_accepted&&<Link to="/dashboard#booking-setup">Otvori uslove</Link>}</li></ul></>:<p role="status">{readiness.key===key&&readiness.error?readiness.error:"Proveravamo nalog…"}</p>}</details>
 {!current?<p>Učitavanje ponude…</p>:state.error?<p role="alert">{state.error}</p>:!rows.length?<p>Nema povezanog paketa. Proverite da li je ponuda vaša i da li su osnovni podaci sačuvani.</p>:<>
 {(rows.length>1||!selected)&&<label style={{display:"grid",gap:6,margin:"16px 0"}}>Izaberi ponudu<select value={selected?.id||""} onChange={e=>setChoice(e.target.value)}>{!selected&&<option value="">Izaberite ponudu</option>}{rows.map(p=><option key={p.id} value={p.id}>{p.title} {p.is_active?"":"(rezervacije nisu aktivne)"}</option>)}</select></label>}
 {!selected&&<p role="status">Izabrana jedinica ili varijanta još nema povezan paket. Proverite njena osnovna podešavanja.</p>}{selected&&<div><strong>{selected.title}</strong><p>Osnovna cena: {selected.price==null?"Na upit":selected.price+" "+selected.currency} · Kapacitet: {selected.capacity??"nije unet"}</p>{!selected.is_active?<><p role="status">Paket nije aktivan za rezervisanje. Proverite osnovna podešavanja i spremnost naloga pre naprednih podešavanja.</p>{category==="adventure"&&selected.booking_mode==="on_request"&&!selected.duration_minutes&&<p>Nedostaje trajanje avanture.</p>}{category==="adventure"&&<Link to={"/edit-event/"+resourceId}>Uredi osnovne podatke avanture</Link>}</>:<p>Osnovni paket je aktivan. Dostupnost gostima zavisi i od spremnosti naloga, termina i kapaciteta.</p>}</div>}
 </>}
 </section>
 {selected?.is_active&&<React.Fragment key={selected.id+":"+revision}>{category!=="accommodation"&&selected.booking_mode!=="fixed"&&<HostWeeklyHours packageId={selected.id}/>}<HostAvailabilityCalendar hostId={hostId} packageId={selected.id}/>{["service","adventure"].includes(category)&&<OptionalSettings title="Tim i individualni cenovnici (opciono)"><HostTeamOfferPricing packageId={selected.id}/></OptionalSettings>}{category==="service"&&selected.booking_mode==="flexible"&&<OptionalSettings title="Paketi časova (opciono)"><HostLessonPassEditor packageId={selected.id} currency={selected.currency}/></OptionalSettings>}<OptionalSettings title="Dodatna pravila i posebne cene"><HostBookingConfirmation hostId={hostId} packageId={selected.id}/><HostBookingPricing hostId={hostId} packageId={selected.id}/><HostCancellationSettings hostId={hostId} packageId={selected.id}/></OptionalSettings><Link to="/dashboard" style={{display:"inline-block",padding:"12px 18px",borderRadius:10,background:"#233d32",color:"white",textDecoration:"none"}}>Gotovo · Poslovni panel →</Link></React.Fragment>}
 </main>;
}