import React,{useRef,useState} from "react";
import {Link,useSearchParams} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {useLanguage} from "../i18n";
import "./BookingSearch.css";

const labels={accommodation:["Smeštaj","Stays","Unterkünfte"],adventure:["Avanture","Adventures","Abenteuer"],service:["Usluge","Services","Dienstleistungen"],rental:["Oprema","Rentals","Ausrüstung"]};
const routes={accommodation:"accommodation",adventure:"event",service:"service",rental:"rental"};
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Belgrade",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const nextDay=d=>{const v=new Date((d||today())+"T12:00:00Z");if(!Number.isFinite(v.getTime()))return today();v.setUTCDate(v.getUTCDate()+1);return v.toISOString().slice(0,10);};
function localStamp(iso,timezone){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));
 return p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute;
}
function resultLink(r){
 const p=new URLSearchParams({bookingPackage:r.package_id,bookingGuests:String(r.guests),bookingQuantity:String(r.quantity),bookingStart:localStamp(r.start_at,r.timezone),bookingEnd:localStamp(r.end_at,r.timezone),bookingStartIso:r.start_at});
 return "/"+routes[r.category]+"/"+r.resource_id+"?"+p.toString()+(r.category==="adventure"?"#event-booking":"");
}
export default function BookingSearch(){
 const {language}=useLanguage(),[params]=useSearchParams();
 const lang=language==="de"?2:language==="en"?1:0, t=(sr,en,de)=>[sr,en,de][lang];
 const locale=["sr-Latn-RS","en-GB","de-DE"][lang];
 const [form,setForm]=useState(()=>({category:Object.prototype.hasOwnProperty.call(labels,params.get("type"))?params.get("type"):"accommodation",destination:(params.get("location")||"").slice(0,120),start:nextDay(today()),end:nextDay(nextDay(today())),startTime:"10:00",endTime:"12:00",guests:2,quantity:1}));
 const [results,setResults]=useState([]),[cursor,setCursor]=useState(null),[applied,setApplied]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[searched,setSearched]=useState(false),[sort,setSort]=useState("default");
 const request=useRef(0);
 const stay=form.category==="accommodation",adventure=form.category==="adventure";
 function change(key,value){setForm(f=>({...f,[key]:value}));}
 async function search(e,more=false){
  e?.preventDefault();if(busy)return;
  const f=more?applied:{...form};if(!f)return;
  const id=++request.current;setBusy(true);setError("");
  if(!more){setResults([]);setCursor(null);setApplied(f);setSearched(false);}
  try{
   const start=f.start+"T"+(f.category==="accommodation"?"00:00":f.startTime);
   const end=f.category==="adventure"?null:f.end+"T"+(f.category==="accommodation"?"00:00":f.endTime);
   const {data,error}=await supabase.rpc("search_available_bookings",{p_category:f.category,p_destination:f.destination.trim(),p_start_local:start,p_end_local:end,p_guests:Number(f.guests),p_quantity:f.category==="adventure"?1:Number(f.quantity),p_after:more?cursor:null});
   if(error)throw error;if(id!==request.current)return;
   setResults(old=>more?[...old,...(data?.items||[])]:data?.items||[]);setCursor(data?.next_cursor||null);setSearched(true);
  }catch(e){if(id===request.current)setError(e.message||t("Pretraga nije uspela.","Search failed.","Suche fehlgeschlagen."));}finally{if(id===request.current)setBusy(false);}
 }
 const sorted=sort==="price"?[...results].sort((a,b)=>a.currency.localeCompare(b.currency)||Number(a.total)-Number(b.total)):results;
 const date=(iso,timezone)=>new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short",timeZone:timezone}).format(new Date(iso));
 return <main className="mo-bs">
 <header className="mo-bs-hero"><span>MEETOUTDOORS · BOOKING</span><h1>{t("Pronađi slobodan termin.","Find your available dates.","Finde verfügbare Termine.")}</h1><p>{t("Izaberi destinaciju, termin i broj osoba. Uporedi dostupne ponude i ukupne cene.","Choose a destination, dates and guests. Compare available offers and total prices.","Wähle Reiseziel, Termin und Gäste. Vergleiche verfügbare Angebote und Gesamtpreise.")}</p></header>
 <form className="mo-bs-form" onSubmit={search}>
  <div className="mo-bs-tabs" role="group" aria-label={t("Kategorija","Category","Kategorie")}>{Object.entries(labels).map(([key,names])=><button type="button" key={key} disabled={busy} aria-pressed={form.category===key} onClick={()=>change("category",key)}>{names[lang]}</button>)}</div>
  <fieldset disabled={busy}><label>{t("Destinacija","Destination","Reiseziel")}<input maxLength={120} value={form.destination} onChange={e=>change("destination",e.target.value)} placeholder={t("Tara, Kopaonik, Niš…","Tara, Kopaonik, Niš…","Tara, Kopaonik, Niš…")}/></label>
  <label>{stay?t("Dolazak","Check-in","Anreise"):t("Datum početka","Start date","Startdatum")}<input type="date" required min={today()} value={form.start} onChange={e=>setForm(f=>({...f,start:e.target.value,end:f.end<e.target.value?nextDay(e.target.value):f.end}))}/></label>
  {!stay&&<label>{t("Vreme početka","Start time","Startzeit")}<input type="time" required value={form.startTime} onChange={e=>change("startTime",e.target.value)}/></label>}
  {!adventure&&<label>{stay?t("Odlazak","Check-out","Abreise"):t("Datum završetka","End date","Enddatum")}<input type="date" required min={stay?nextDay(form.start):form.start} value={form.end} onChange={e=>change("end",e.target.value)}/></label>}
  {!stay&&!adventure&&<label>{t("Vreme završetka","End time","Endzeit")}<input type="time" required value={form.endTime} onChange={e=>change("endTime",e.target.value)}/></label>}
  <label>{t("Broj osoba","Guests","Personen")}<input type="number" min="1" max="100" required value={form.guests} onChange={e=>change("guests",e.target.value)}/></label>
  {!adventure&&<label>{stay?t("Broj jedinica","Units","Einheiten"):t("Količina","Quantity","Menge")}<input type="number" min="1" max="100" required value={form.quantity} onChange={e=>change("quantity",e.target.value)}/></label>}
  <button className="mo-bs-primary" type="submit">{busy?t("Pretraga…","Searching…","Suche…"):t("Pretraži dostupno","Search availability","Verfügbarkeit suchen")}</button>
  </fieldset>
  <small>{adventure?t("Za fiksne avanture tražimo izabrani dan, a za avanture na zahtev izabrano lokalno vreme.":"Fixed adventures match the selected day; on-request adventures match the selected local time.","Feste Abenteuer entsprechen dem gewählten Tag; Termine auf Anfrage der gewählten Ortszeit."):t("Vreme se tumači u lokalnoj vremenskoj zoni ponude. Konačna provera sledi pre rezervacije.","Times use the offer's local time zone. Availability is rechecked before booking.","Zeiten gelten in der Ortszeit des Angebots. Vor der Buchung erfolgt eine erneute Prüfung.")}</small>
 </form>
 {error&&<p role="alert" className="mo-bs-error">{error}</p>}
 {applied&&searched&&<section aria-live="polite"><div className="mo-bs-results-head"><div><h2>{results.length} {t("pronađenih ponuda","offers found","Angebote gefunden")}</h2><p>{labels[applied.category][lang]} · {applied.destination||t("Sve destinacije","All destinations","Alle Reiseziele")} · {applied.start} · {applied.guests} {t("osoba","guests","Personen")}</p></div><label>{t("Sortiraj učitane ponude","Sort loaded offers","Geladene Angebote sortieren")}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="default">{t("Podrazumevano","Default","Standard")}</option><option value="price">{t("Cena po valuti","Price by currency","Preis nach Währung")}</option></select></label></div>
 {!results.length&&!cursor&&<div className="mo-bs-empty"><h3>{t("Nema dostupnih ponuda za ovaj termin.","No offers available for these dates.","Keine Angebote für diesen Termin.")}</h3><p>{t("Promeni datum ili destinaciju, ili objavi svoju potražnju.","Change dates or destination, or post a request.","Ändere Datum oder Reiseziel oder erstelle eine Anfrage.")}</p><Link to={"/create-request?location="+encodeURIComponent(applied.destination)}>{t("Objavi potražnju","Post a request","Anfrage erstellen")}</Link></div>}
 <div className="mo-bs-grid">{sorted.map(r=><article key={r.package_id} className="mo-bs-card">{r.image&&<img src={r.image} alt="" loading="lazy"/>}<div className="mo-bs-card-body"><span className="mo-bs-pill">{r.confirmation_mode==="instant"?t("Instant rezervacija","Instant booking","Sofortbuchung"):t("Na zahtev","On request","Auf Anfrage")}</span><h3>{r.title}</h3>{r.package_title!==r.title&&<p>{r.package_title}</p>}<p>{r.location}{r.country&&" · "+r.country}</p><p>{date(r.start_at,r.timezone)} – {date(r.end_at,r.timezone)}</p><small>{t("Trenutno dostupno","Currently available","Derzeit verfügbar")}: {r.available} · {r.timezone}</small><div className="mo-bs-price"><div><small>{t("Ukupna cena","Total price","Gesamtpreis")}</small><strong>{new Intl.NumberFormat(locale,{style:"currency",currency:r.currency}).format(Number(r.total))}</strong></div><Link to={resultLink(r)}>{t("Pogledaj i rezerviši","View and book","Ansehen und buchen")}</Link></div></div></article>)}</div>
 {cursor&&<button type="button" className="mo-bs-more" disabled={busy} onClick={()=>search(null,true)}>{busy?t("Učitavanje…","Loading…","Laden…"):t("Proveri još ponuda","Check more offers","Weitere Angebote prüfen")}</button>}
 <p className="mo-bs-foot">{t("Rezultat nije rezervacija. Cena i kapacitet se ponovo proveravaju pre potvrde.","A search result is not a reservation. Price and capacity are rechecked before confirmation.","Ein Suchergebnis ist keine Buchung. Preis und Kapazität werden vor der Bestätigung erneut geprüft.")}</p>
 </section>}
 </main>;
}