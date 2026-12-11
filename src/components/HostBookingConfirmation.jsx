import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";

const copy={
 request:"Na zahtev — ručno odobravanje",
 instant:"Instant — automatska potvrda"
};
const categories={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
export default function HostBookingConfirmation({hostId,packageId}){
 const [offers,setOffers]=useState([]),[selected,setSelected]=useState(""),[mode,setMode]=useState("request"),[hours,setHours]=useState(24),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
 useEffect(()=>{let active=true;setLoading(true);setError("");setNotice("");setSelected("");supabase.rpc("get_my_booking_confirmation_settings").then(({data,error})=>{if(!active)return;const list=(Array.isArray(data)?data:[]).filter(p=>!packageId||p.package_id===packageId);setOffers(list);if(packageId&&list.length){setSelected(packageId);setMode(list[0].confirmation_mode||"request");setHours(list[0].response_hours||24);}setError(error?.message||"");setLoading(false);});return()=>{active=false;};},[hostId,packageId]);
 const offer=offers.find(x=>x.package_id===selected);
 function choose(id){const o=offers.find(x=>x.package_id===id);setSelected(id);setMode(o?.confirmation_mode||"request");setHours(o?.response_hours||24);setNotice("");setError("");}
 async function save(e){e.preventDefault();if(busy||!offer)return;setBusy(true);setError("");setNotice("");try{const {data,error}=await supabase.rpc("set_my_booking_confirmation_setting",{p_package_id:selected,p_mode:mode,p_response_hours:hours});if(error)throw error;setOffers(old=>old.map(x=>x.package_id===selected?{...x,...data}:x));setNotice("Podešavanje je sačuvano za buduće rezervacije.");}catch(e){setError(e.message||"Podešavanje nije sačuvano.");}finally{setBusy(false);}}
 return <section className="mo-availability" aria-label="Način potvrde rezervacija">
 <header><div><small>PODEŠAVANJA REZERVACIJA</small><h2>Kako potvrđujete rezervacije?</h2><p>Izaberite posebno za svaku ponudu. Postojeće rezervacije zadržavaju svoja pravila.</p></div></header>
 {error&&<p role="alert" className="mo-av-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {loading?<p>Učitavanje…</p>:!offers.length?<p>Dodajte aktivnu ponudu da biste podesili potvrđivanje.</p>:<div className="mo-av-body"><form onSubmit={save}>
 <label>Ponuda<select value={selected} disabled={busy} required onChange={e=>choose(e.target.value)}><option value="">Izaberite ponudu</option>{offers.map(x=><option key={x.package_id} value={x.package_id}>{categories[x.category]||x.category} — {x.title}</option>)}</select></label>
 {offer&&<><label>Način potvrđivanja<select value={mode} disabled={busy} onChange={e=>setMode(e.target.value)}>{Object.entries(copy).map(([key,value])=><option key={key} value={key}>{value}</option>)}</select></label>
 {mode==="request"?<label>Rok odgovora<select value={hours} disabled={busy} onChange={e=>setHours(Number(e.target.value))}>{[2,6,12,24,48].map(h=><option key={h} value={h}>{h} sati</option>)}</select></label>:<p className="mo-av-muted">Uključite samo kada garantujete dostupnost i realizaciju. Redovno ažurirajte kalendar. Plaćanje ostaje direktno domaćinu.</p>}
 <button className="mo-av-primary" disabled={busy} type="submit">{busy?"Čuvanje…":"Sačuvaj podešavanje"}</button></>}
 </form><div className="mo-av-list"><h3>Kako funkcioniše?</h3><article><strong>Instant rezervacija</strong><span>Slobodan kapacitet se odmah potvrđuje, bez vašeg ručnog odobrenja.</span></article><article><strong>Na zahtev</strong><span>Termin se privremeno drži do izabranog roka, najkasnije do početka aktivnosti.</span></article><article><strong>Postojeće rezervacije</strong><span>Promena podešavanja važi samo za nove rezervacije.</span></article></div></div>}
 </section>;
}