import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./HostAvailabilityCalendar.css";

const blank={label:"",from:"",to:"",days:[1,2,3,4,5,6,7],price:"",priority:30};
const weekdays=["Po","Ut","Sr","Če","Pe","Su","Ne"];
const categories={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
const units={per_person:"po osobi",per_night:"po noći",per_hour:"po satu",per_day:"po danu",per_item:"po komadu",fixed:"fiksno"};
export default function HostBookingPricing({hostId,packageId}){
 const [offers,setOffers]=useState([]),[selected,setSelected]=useState(""),[form,setForm]=useState(blank),[discount,setDiscount]=useState({nights:7,percent:0}),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[removeId,setRemoveId]=useState(null);
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc("get_my_booking_pricing");if(error)throw error;return (Array.isArray(data)?data:[]).filter(p=>!packageId||p.package_id===packageId);},[packageId]);
 useEffect(()=>{let active=true;setLoading(true);setSelected("");setOffers([]);setNotice("");setError("");load().then(data=>{if(active){setOffers(data);if(packageId&&data.length){setSelected(packageId);setDiscount({nights:data[0].discount?.min_nights||7,percent:data[0].discount?.percent_off||0});}}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[hostId,load,packageId]);
 const offer=offers.find(x=>x.package_id===selected);
 function choose(id){const p=offers.find(x=>x.package_id===id);setSelected(id);setForm(blank);setDiscount({nights:p?.discount?.min_nights||7,percent:p?.discount?.percent_off||0});setNotice("");setError("");setRemoveId(null);}
 async function act(fn,success){if(busy)return;setBusy(true);setError("");setNotice("");try{await fn();setOffers(await load());setNotice(success);}catch(e){setError(e.message||"Izmena nije uspela.");}finally{setBusy(false);}}
 function add(e){e.preventDefault();if(!offer||!form.days.length||form.price==="")return;void act(async()=>{const {error}=await supabase.rpc("add_my_booking_rate",{p_package_id:selected,p_label:form.label,p_valid_from:form.from||null,p_valid_to:form.to||null,p_weekdays:form.days,p_unit_price:Number(form.price),p_priority:Number(form.priority)});if(error)throw error;setForm(blank);},"Tarifa je sačuvana.");}
 function remove(id){void act(async()=>{const {data,error}=await supabase.rpc("remove_my_booking_rate",{p_rule_id:id});if(error||!data)throw error||new Error("Tarifa nije dostupna.");setRemoveId(null);},"Tarifa je uklonjena.");}
 function saveDiscount(e){e.preventDefault();void act(async()=>{const {error}=await supabase.rpc("set_my_booking_discount",{p_package_id:selected,p_min_nights:Number(discount.nights),p_percent_off:Number(discount.percent)});if(error)throw error;},"Popust je sačuvan.");}
 return <section className="mo-availability" aria-label="Cenovnik i tarife">
 <header><div><small>UPRAVLJANJE CENAMA</small><h2>Cenovnik i tarife</h2><p>Postavite vikend, sezonske i posebne cene. Promene ne utiču na već rezervisane iznose.</p></div></header>
 {error&&<p role="alert" className="mo-av-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {loading?<p>Učitavanje…</p>:!offers.length?<p>Dodajte aktivnu ponudu da biste postavili tarife.</p>:<>
 <label style={{display:"grid",gap:6}}>Ponuda<select disabled={busy} value={selected} onChange={e=>choose(e.target.value)}><option value="">Izaberite ponudu</option>{offers.map(p=><option key={p.package_id} value={p.package_id}>{categories[p.category]||p.category} — {p.title}</option>)}</select></label>
 {offer&&<><p><strong>Osnovna cena: {offer.price} {offer.currency}</strong> {units[offer.pricing_unit]||offer.pricing_unit}</p><p className="mo-av-muted">Kod smeštaja se računa svaka noć posebno. Kod drugih ponuda važi tarifa datuma početka. Veći prioritet ima prednost; pri istom prioritetu važi poslednja dodata tarifa.</p>
 <div className="mo-av-body"><form onSubmit={add}><h3>Dodaj posebnu cenu</h3>
 <label>Vrsta tarife<select value={form.priority} onChange={e=>{const priority=Number(e.target.value);setForm(f=>({...f,priority,days:priority===10?[5,6,7]:[1,2,3,4,5,6,7]}));}}><option value={10}>Vikend / radni dan (10)</option><option value={30}>Sezona (30)</option><option value={60}>Praznik / poseban datum (60)</option><option value={90}>Najviši prioritet (90)</option></select></label>
 <label>Naziv<input required maxLength={80} value={form.label} onChange={e=>setForm(f=>({...f,label:e.target.value}))} placeholder="npr. Nova godina"/></label>
 <label>Od datuma (opciono)<input type="date" value={form.from} onChange={e=>setForm(f=>({...f,from:e.target.value}))}/></label>
 <label>Do datuma (uključujući taj dan)<input type="date" min={form.from||undefined} value={form.to} onChange={e=>setForm(f=>({...f,to:e.target.value}))}/></label>
 <div style={{display:"flex",flexWrap:"wrap",gap:5,marginBottom:10}}>{weekdays.map((day,i)=><button type="button" key={day} aria-pressed={form.days.includes(i+1)} style={form.days.includes(i+1)?{background:"#233d32",color:"white"}:{}} onClick={()=>setForm(f=>({...f,days:f.days.includes(i+1)?f.days.filter(d=>d!==i+1):[...f.days,i+1]}))}>{day}</button>)}</div>
 <label>Cena ({offer.currency})<input type="number" min="0" max="999999999999" step="0.01" required value={form.price} onChange={e=>setForm(f=>({...f,price:e.target.value}))}/></label>
 <button className="mo-av-primary" disabled={busy||!form.days.length} type="submit">{busy?"Čuvanje…":"Dodaj tarifu"}</button>
 </form><div className="mo-av-list"><h3>Aktivne i zakazane tarife</h3>{!offer.rules?.length?<p className="mo-av-muted">Nema posebnih cena. Važi osnovna cena.</p>:offer.rules.map(r=><article key={r.id}><strong>{r.label} — {r.unit_price} {r.currency}</strong><small>{r.valid_from?r.valid_from+" – "+r.valid_to:"Tokom cele godine"} · {r.weekdays.map(d=>weekdays[d-1]).join(", ")} · prioritet {r.priority}</small>{r.currency!==offer.currency&&<p>Ne primenjuje se: valuta ponude je promenjena.</p>}{removeId===r.id?<div className="mo-av-actions"><button disabled={busy} onClick={()=>remove(r.id)}>Potvrdi uklanjanje</button><button disabled={busy} onClick={()=>setRemoveId(null)}>Odustani</button></div>:<button type="button" disabled={busy} onClick={()=>setRemoveId(r.id)}>Ukloni</button>}</article>)}</div></div>
 {offer.category==="accommodation"&&<form onSubmit={saveDiscount} className="mo-av-body" style={{alignItems:"end"}}><label>Popust od broja noći<input type="number" min="2" max="365" required value={discount.nights} onChange={e=>setDiscount(f=>({...f,nights:e.target.value}))}/></label><label>Popust % (0 = isključen)<input type="number" min="0" max="90" step="0.01" required value={discount.percent} onChange={e=>setDiscount(f=>({...f,percent:e.target.value}))}/></label><button className="mo-av-primary" disabled={busy}>Sačuvaj popust</button></form>}
 </>}</>}
 </section>;
}