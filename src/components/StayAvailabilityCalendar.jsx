import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./StayAvailabilityCalendar.css";

const words={
 sr:{prev:"Prethodni mesec",next:"Sledeći mesec",available:"Dostupno",unavailable:"Nedostupno za izabrane uslove",unknown:"Nije provereno",loading:"Proveravamo datume…",error:"Kalendar trenutno nije dostupan. Pokušajte ponovo.",retry:"Pokušaj ponovo",min:"Minimalni boravak",nights:"noći",arrival:"Oznake dolaska važe za minimalan boravak, izabrani broj gostiju i jedinica.",departure:"Datumi odlaska proveravaju ceo boravak od izabranog dolaska.",final:"Cena i dostupnost se ponovo proveravaju pre potvrde."},
 en:{prev:"Previous month",next:"Next month",available:"Available",unavailable:"Unavailable for selected criteria",unknown:"Not checked",loading:"Checking dates…",error:"Calendar is temporarily unavailable. Please retry.",retry:"Try again",min:"Minimum stay",nights:"nights",arrival:"Arrival dates are checked for the minimum stay and selected guests and units.",departure:"Departure dates check the full stay from the selected arrival.",final:"Price and availability are rechecked before confirmation."},
 de:{prev:"Vorheriger Monat",next:"Nächster Monat",available:"Verfügbar",unavailable:"Für gewählte Kriterien nicht verfügbar",unknown:"Nicht geprüft",loading:"Termine werden geprüft…",error:"Kalender vorübergehend nicht verfügbar. Bitte erneut versuchen.",retry:"Erneut versuchen",min:"Mindestaufenthalt",nights:"Nächte",arrival:"Anreisetermine gelten für den Mindestaufenthalt und die gewählte Anzahl von Gästen und Einheiten.",departure:"Abreisetermine prüfen den gesamten Aufenthalt ab der gewählten Anreise.",final:"Preis und Verfügbarkeit werden vor der Buchung erneut geprüft."}
};
const monthStart=d=>d.slice(0,7)+"-01";
const shift=(d,n)=>{const x=new Date(d+"T12:00:00Z");x.setUTCMonth(x.getUTCMonth()+n);return x.toISOString().slice(0,10);};
const dateAdd=(d,n)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
export default function StayAvailabilityCalendar({value,onChange,min,today,packageId,guests,quantity,arrival,locale,language,disabled}){
 const w=words[language]||words.sr;
 const [month,setMonth]=useState(()=>{const candidate=monthStart(value||min||today),lower=monthStart(min||today),upper=monthStart(dateAdd(today,730));return candidate<lower?lower:candidate>upper?upper:candidate;});
 const [state,setState]=useState({key:"",data:null,error:false}),[revision,setRevision]=useState(0);
 const valid=!!packageId&&Number.isInteger(Number(guests))&&Number(guests)>=1&&Number(guests)<=100&&Number.isInteger(Number(quantity))&&Number(quantity)>=1&&Number(quantity)<=100;
 const key=[packageId,month,guests,quantity,arrival||"",revision].join(":");
 useEffect(()=>{
  let active=true;
  if(!valid)return;
  const timeout=setTimeout(async()=>{
   try{
    const {data,error}=await supabase.rpc("get_stay_calendar_availability",{p_package_id:packageId,p_month_start:month,p_guests:Number(guests),p_quantity:Number(quantity),p_arrival:arrival||null});
    if(active)setState({key,data:error?null:data,error:!!error||!data});
   }catch{if(active)setState({key,data:null,error:true});}
  },200);
  return()=>{active=false;clearTimeout(timeout);};
 },[valid,key,packageId,month,guests,quantity,arrival]);
 const current=state.key===key?state:null, data=current?.data;
 const dates=new Map((data?.days||[]).map(d=>[d.date,d.status]));
 const date=new Date(month+"T12:00:00Z"),year=date.getUTCFullYear(),m=date.getUTCMonth(),offset=(date.getUTCDay()+6)%7,count=new Date(Date.UTC(year,m+1,0)).getUTCDate();
 const endMonth=monthStart(dateAdd(today,730));
 return <div className="mo-stay-calendar">
  <div className="mo-sc-head"><button type="button" disabled={disabled||month<=monthStart(min||today)} aria-label={w.prev} onClick={()=>setMonth(v=>shift(v,-1))}>‹</button><strong>{date.toLocaleDateString(locale,{month:"long",year:"numeric",timeZone:"UTC"})}</strong><button type="button" disabled={disabled||month>=endMonth} aria-label={w.next} onClick={()=>setMonth(v=>shift(v,1))}>›</button></div>
  <div className="mo-sc-grid">
   {Array.from({length:7},(_,i)=><small key={"w"+i}>{new Date(Date.UTC(2024,0,1+i)).toLocaleDateString(locale,{weekday:"short",timeZone:"UTC"})}</small>)}
   {Array.from({length:offset},(_,i)=><span key={"blank"+i}/>)}
   {Array.from({length:count},(_,i)=>{const day=month.slice(0,7)+"-"+String(i+1).padStart(2,"0"),status=day<min?"unavailable":dates.get(day)||"unknown";return <button type="button" key={day} data-status={status} aria-label={day+" · "+w[status]} title={w[status]} aria-pressed={day===value} disabled={disabled||status!=="available"} onClick={()=>onChange(day)}>{i+1}</button>;})}
  </div>
  <div className="mo-sc-legend"><span className="mo-sc-open">{w.available}</span><span className="mo-sc-closed">{w.unavailable}</span></div>
  {valid&&!current&&<small role="status">{w.loading}</small>}
  {current?.error&&<div role="alert"><small>{w.error}</small> <button type="button" onClick={()=>setRevision(v=>v+1)}>{w.retry}</button></div>}
  {data&&<small>{w.min}: {data.min_nights} {w.nights}. {arrival?w.departure:w.arrival}</small>}
  <small>{w.final}</small>
 </div>;
}