import BookingAssignedStaff from "./BookingAssignedStaff";
import React,{useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
import "./BookingReceipt.css";
export default function BookingReceipt({booking}){
 const [contact,setContact]=useState(null),[state,setState]=useState("loading"),[revision,setRevision]=useState(0);
 const confirmed=["approved","confirmed"].includes(booking.status);
 const id=booking.id;
 useEffect(()=>{let active=true;setContact(null);if(!confirmed||!id){setState("idle");return undefined;}
  setState("loading");
  supabase.rpc("get_booking_private_contacts",{p_booking_id:id}).then(({data,error})=>{if(!active)return;setContact(error?null:(Array.isArray(data)?data[0]:data));setState(error?"error":"ready");}).catch(()=>{if(active)setState("error");});
  return()=>{active=false;};
 },[confirmed,id,revision]);
 const phone=String(contact?.phone||"").replace(/[^\d+]/g,"");
 const link="/my-bookings"+(id?"#booking-"+id:"");
 return <section className="mo-receipt" aria-live="polite">
   <small>MEETOUTDOORS · BOOKING</small>
   <h3><Localized text={confirmed?"Rezervacija je potvrđena.":"Zahtev za rezervaciju je primljen."}/></h3>
   <p><Localized text={confirmed?"Sve je spremno. Detalji i pravila dostupni su u tvojim rezervacijama.":"Čeka se potvrda domaćina. Ovo nije konačna potvrda."}/></p>
   {booking.confirmation_code&&<div className="mo-receipt-number"><small><Localized text="Broj rezervacije"/></small><strong>{booking.confirmation_code}</strong></div>}
   {booking.total_amount!=null&&<p><Localized text="Ukupna cena"/>: <strong>{Number(booking.total_amount).toLocaleString()} {booking.currency}</strong></p>}
   {!confirmed&&booking.response_deadline_at&&<p><Localized text="Rok potvrde:"/> {new Date(booking.response_deadline_at).toLocaleString()}</p>}
   {confirmed&&<div className="mo-receipt-contact"><strong><Localized text="Kontakt domaćina"/></strong>{contact?.full_name&&<p>{contact.full_name}</p>}
   {phone?<a href={"tel:"+phone}><Localized text="Pozovi domaćina"/> · {contact.phone}</a>:state==="loading"?<p><Localized text="Učitavanje…"/></p>:<p><Localized text="Kontakt trenutno nije dostupan."/>{state==="error"&&<button type="button" onClick={()=>setRevision(v=>v+1)}><Localized text="Osveži"/></button>}</p>}
   <small><Localized text="Plaćanje direktno domaćinu."/></small><BookingAssignedStaff bookingId={id}/></div>}
   <Link className="mo-receipt-link" to={link}><Localized text="Moje rezervacije"/> →</Link>
 </section>;
}
