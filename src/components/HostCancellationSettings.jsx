import React from "react";
import "./HostAvailabilityCalendar.css";
export const cancellationReasons={change_of_plans:"Promena planova",weather:"Vremenski uslovi",safety:"Bezbednosni razlozi",host_unavailable:"Domaćin nije dostupan",other:"Drugi razlog",unspecified:"Razlog nije naveden"};
const classifications={withdrawn:"Povučen zahtev",within_notice:"Otkazano u roku",late_notice:"Kasno otkazivanje",host_cancelled:"Otkazao domaćin",weather_or_safety:"Vremenski ili bezbednosni razlog (prijavljen)"};
const hoursLabel=h=>Number(h)===0?"Do početka termina":Number(h)===168?"7 dana pre početka":h+" sati pre početka";
export function CancellationPolicy({hours,start}){
 if(hours==null)return null;
 const deadline=start?new Date(new Date(start).getTime()-Number(hours)*3600000):null;
 return <div style={{border:"1px solid #dce5e1",borderRadius:12,padding:12,margin:"8px 0"}}><strong>Uslovi otkazivanja</strong><p>Rok za blagovremeno otkazivanje: {hoursLabel(hours)}.{deadline&&Number.isFinite(deadline.getTime())&&<> ({deadline.toLocaleString("sr-Latn-RS")})</>}</p><small>Zahtev na čekanju može se povući pre početka termina. Posle roka otkazivanje se evidentira kao kasno. MeetOutdoors ne naplaćuje automatske penale niti vrši povraćaj novca. U slučaju lošeg vremena ili rizika navedite razlog.</small></div>;
}
export function CancellationRecord({booking}){
 if(booking.status!=="cancelled"||!booking.cancellation_actor)return null;
 return <div style={{padding:"10px 0"}}><strong>{classifications[booking.cancellation_classification]||"Otkazano"}</strong><p>{booking.cancellation_actor==="host"?"Otkazao domaćin":"Otkazao gost"} · {cancellationReasons[booking.cancellation_reason_code]||"Razlog nije naveden"}</p>{booking.cancellation_reason&&<p>{booking.cancellation_reason}</p>}</div>;
}
export function CancellationReasonFields({role,value,onChange,busy}){
 return <div style={{display:"grid",gap:8,margin:"10px 0"}}><label>Razlog otkazivanja<select style={{display:"block",width:"100%",padding:8}} value={value.code} disabled={busy} onChange={e=>onChange({...value,code:e.target.value})}><option value="">Izaberi razlog</option>{Object.entries(cancellationReasons).filter(([k])=>k!=="unspecified"&&(role==="host"||k!=="host_unavailable")).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>{value.code==="other"?"Obrazloženje (obavezno)":"Dodatno obrazloženje (opciono)"}<textarea style={{display:"block",width:"100%",minHeight:60}} maxLength={500} disabled={busy} value={value.note} onChange={e=>onChange({...value,note:e.target.value})}/></label><small>Ne unosite osetljive lične podatke. Obe strane mogu videti razlog.</small></div>;
}
export const validCancellationReason=v=>!!v.code&&(v.code!=="other"||v.note.trim().length>=3);
export default function HostCancellationSettings(){
 return <section className="mo-availability"><header><div><small>MEETOUTDOORS / REZERVACIJE</small><h2>Pravila otkazivanja</h2><p>Jedinstveni rok za sve nove rezervacije.</p></div></header><div className="mo-av-body"><div className="mo-av-list"><h3>24 sata pre početka</h3><CancellationPolicy hours={24}/><p>Pravilo važi za smeštaj, avanture, usluge i iznajmljivanje. Postojeće rezervacije zadržavaju uslove prihvaćene prilikom rezervisanja.</p></div></div></section>;
}
