import {useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {useLanguage} from "../i18n";

export function usePromotionMode(refresh=0){
 const [mode,setMode]=useState(null);
 useEffect(()=>{let active=true;supabase.from("platform_monetization").select("commission_enabled").eq("id",true).single().then(({data,error})=>{if(active)setMode(error?null:data?.commission_enabled===false);},()=>{if(active)setMode(null);});return()=>{active=false;};},[refresh]);
 return mode;
}
export function PromotionMessage(){
 const promo=usePromotionMode();const {language}=useLanguage();
 if(promo!==true)return null;
 const messages={sr:"Promotivni period: bez članarine i bez provizije za nove rezervacije.",en:"Promotional period: no membership fees or commission on new bookings.",de:"Aktionszeitraum: keine Mitgliedsgebühr oder Provision für neue Buchungen."};
 return <p style={{fontWeight:700,margin:"10px 0"}}>{messages[language]||messages.sr}</p>;
}
export default function AdminMonetization({refresh=0}){
 const [state,setState]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[reason,setReason]=useState(""),[confirmed,setConfirmed]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{let active=true;setError("");supabase.rpc("admin_ceo_monetization_status").then(({data,error})=>{if(active){setState(error?null:data);setError(error?.message||"");}},()=>{if(active)setError("Status monetizacije nije dostupan.");});return()=>{active=false;};},[refresh]);
 async function save(e){e.preventDefault();if(!state||busy||reason.trim().length<5||(!state.commission_enabled&&!confirmed))return;setBusy(true);setError("");setNotice("");try{const {data,error}=await supabase.rpc("admin_ceo_set_monetization",{p_enabled:!state.commission_enabled,p_reason:reason.trim()});if(error)throw error;setState(data);setReason("");setConfirmed(false);setNotice("Podešavanje je sačuvano.");}catch(e){setError(e.message||"Promena nije uspela.");}finally{setBusy(false);}}
 return <section className="ceoPanel" id="ceo-monetization"><span className="ceoKicker">MONETIZACIJA PLATFORME</span><h2>{state?state.commission_enabled?"Provizija aktivna":"Besplatni promotivni režim":"Učitavanje statusa…"}</h2>
 {error&&<p role="alert" className="ceoError">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {state&&<><div className="ceoMoneyGrid"><article className="ceoMoney"><h3>Standardna stopa platforme</h3><strong style={{fontSize:34}}>{state.commission_enabled?state.rate:0}%</strong><p>Standardna stopa: {state.rate}% · prve {state.free_bookings} realizacije izvan promotivnog perioda bez provizije.</p></article><article className="ceoMoney"><h3>Automatsko fakturisanje</h3><strong>{state.invoice_automation?"Aktivno":"Isključeno"}</strong><p>Promena provizije ne menja zakazane poslove.</p></article></div>
 <p className="ceoHint">Nove rezervacije nastale dok je promotivni režim aktivan ostaju bez provizije i nakon ponovne aktivacije. Ne troše tri redovne besplatne realizacije. Individualni dogovori domaćina važe samo kada je globalni režim uključen. Promena se evidentira u administratorskom dnevniku.</p>
 <h3>Rezultati promotivnog perioda (sve vreme)</h3>
 {state.promotion_totals?.length?<div className="ceoMoneyGrid">{state.promotion_totals.map(r=><article className="ceoMoney" key={r.currency}><h3>{r.currency}</h3><p>Realizovane rezervacije: {r.bookings}</p><p>Promet: {Number(r.turnover).toLocaleString("sr-Latn-RS")} {r.currency}</p><p>Teorijskih 10%: {Number(r.hypothetical_commission).toLocaleString("sr-Latn-RS")} {r.currency}</p><small>Ilustracija, nije dug niti procena nakon besplatnih rezervacija.</small></article>)}</div>:<p>Još nema realizovanih promotivnih rezervacija.</p>}
 <form onSubmit={save} style={{display:"grid",gap:12,marginTop:16}}><label className="ceoField">Razlog promene<input required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Upiši razlog promene"/></label>
 {!state.commission_enabled&&<label style={{display:"flex",gap:8,alignItems:"flex-start"}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Potvrđujem da su domaćini unapred obavešteni i da su ispunjeni pravni i poslovni uslovi za naplatu.</label>}
 <button className="ceoBtn primary" disabled={busy||reason.trim().length<5||(!state.commission_enabled&&!confirmed)}>{busy?"Čuvanje…":state.commission_enabled?"Isključi proviziju":"Aktiviraj proviziju 10%"}</button></form></>}
 </section>;
}
