import "../pages/HostCreation.css";
import React from "react";
import { Localized } from "../i18n";

const definitions = {
  stay: [["currency","Valuta","currency","EUR"],["booking_capacity","Broj raspoloživih jedinica","int","1",1],["booking_timezone","Vremenska zona ponude","text","Europe/Belgrade"],["check_in_time","Vreme dolaska","time","14:00"],["check_out_time","Vreme odlaska","time","10:00"],["min_nights","Minimalno noćenja","int","1",1],["max_nights","Maksimalno noćenja (opciono)","int","",1]],
  unit: [["currency","Valuta (prazno: valuta smeštaja)","currency",""],["booking_capacity","Broj istovetnih jedinica","int","1",1],["check_in_time","Vreme dolaska (opciono)","time",""],["check_out_time","Vreme odlaska (opciono)","time",""],["min_nights","Minimalno noćenja (opciono)","int","",1],["max_nights","Maksimalno noćenja (opciono)","int","",1]],
  offer: [["currency","Valuta","currency","EUR"],["pricing_unit","Način obračuna cene","pricing","fixed"],["booking_capacity","Ukupan raspoloživ kapacitet","int","1",1],["max_people","Najviše učesnika po jedinici / instruktoru (opciono)","int","",1],["capacity_mode","Kapacitet opcija","capacity","shared"],["booking_timezone","Vremenska zona ponude","text","Europe/Belgrade"],["min_booking_minutes","Minimalno trajanje (minuti)","int","",1],["max_booking_minutes","Maksimalno trajanje (minuti)","int","",1],["min_advance_minutes","Rezervacija najmanje minuta unapred","int","0",0],["max_quantity_per_booking","Maksimalna količina po rezervaciji","int","",1]],
  variant: [["currency","Valuta (prazno: valuta ponude)","currency",""],["pricing_unit","Način obračuna (prazno: ponuda)","pricing",""],["min_booking_minutes","Minimalno trajanje (minuti)","int","",1],["max_booking_minutes","Maksimalno trajanje (minuti)","int","",1],["min_advance_minutes","Najava unapred (minuti)","int","",0],["max_quantity_per_booking","Maksimalna količina po rezervaciji","int","",1]],
};
const options={currency:[["EUR","EUR"],["RSD","RSD"]],pricing:[["fixed","Fiksna cena"],["per_person","Po osobi"],["per_hour","Po satu"],["per_day","Po danu (24h)"],["per_item","Po komadu"]],capacity:[["shared","Zajednički kapacitet svih opcija"],["independent","Nezavisan kapacitet po opciji"]]};
export function bookingSettings(kind, row = {}) {
  return Object.fromEntries(definitions[kind].map(([key,,,fallback])=>[key,row[key]==null ? fallback : String(row[key]).slice(0,key.endsWith("_time") ? 5 : undefined)]));
}
export function bookingSettingsPayload(kind, form) {
  const source=bookingSettings(kind,form);
  const values=Object.fromEntries(definitions[kind].map(([key,label,type,fallback,min])=>{
    const value=source[key].trim();
    if(!value && fallback!=="")throw Error(label+": obavezno polje.");
    if(key==="max_people" && value && Number(value)>100)throw Error("Najviše 100 učesnika po jedinici.");
    if(type==="int" && value && (!Number.isSafeInteger(Number(value))||Number(value)<min||Number(value)>2147483647))throw Error(label+": neispravna vrednost.");
    if(options[type] && value && !options[type].some(([v])=>v===value))throw Error(label+": neispravna vrednost.");
    if(type==="time" && value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error(label+": neispravno vreme.");
    if(key==="booking_timezone"){try{new Intl.DateTimeFormat("sr",{timeZone:value});}catch{throw Error("Unesite validnu IANA vremensku zonu, npr. Europe/Belgrade.");}}
    return [key,value===""?null:type==="int"?Number(value):value];
  }));
  for(const [min,max] of [["min_nights","max_nights"],["min_booking_minutes","max_booking_minutes"]]){
    if(values[min]!=null&&values[max]!=null&&values[max]<values[min])throw Error("Maksimum ne može biti manji od minimuma.");
  }
  return values;
}
export default function BookingSettingsFields({kind,form,setForm}){
  const values=bookingSettings(kind,form);
  const basicKeys=kind==="stay"?["currency","booking_capacity","check_in_time","check_out_time"]:kind==="offer"?["currency","pricing_unit","booking_capacity","max_people","min_booking_minutes","max_booking_minutes"]:kind==="unit"?["booking_capacity"]:["currency","pricing_unit"];
  const fields=definitions[kind];
  const render=([key,label,type,fallback,min])=><label key={key}>
    <Localized text={label}/>
    {options[type]?<select value={values[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))} required={fallback!==""}>{fallback===""&&<option value=""><Localized text="Nasledi"/></option>}{options[type].map(([v,name])=><option key={v} value={v}><Localized text={name}/></option>)}</select>:<input value={values[key]} type={type==="int"?"number":type} min={min} step={type==="int"?1:undefined} required={fallback!==""} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/>}
  </label>;
  return <fieldset className="creationBookingSettings">
    <legend><Localized text="Rezervacije"/></legend>
    <p><Localized text="Podesi cenu, trajanje i raspoloživost. Dodatna pravila možeš promeniti kasnije."/></p>
    <div className="creationBookingGrid">{fields.filter(([key])=>basicKeys.includes(key)).map(render)}</div>
    <details style={{marginTop:12,padding:10,border:"1px solid #dce5e1",borderRadius:10}}><summary style={{cursor:"pointer",fontWeight:650}}><Localized text="Dodatna podešavanja (opciono)"/></summary><div className="creationBookingGrid" style={{marginTop:10}}>{fields.filter(([key])=>!basicKeys.includes(key)).map(render)}</div></details>
  </fieldset>;
}
