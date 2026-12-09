import React,{useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {financeDate} from "../utils/financeDates";
import {PromotionMessage,usePromotionMode} from "./MonetizationControl";

const box={background:"#f2f6f3",border:"1px solid #dce5e1",padding:16,borderRadius:14,marginBottom:16,color:"#153d3c"};
const tile={background:"white",border:"1px solid #dce5e1",borderRadius:12,padding:12};
const grid={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,180px),1fr))",gap:10};
const money=(v,c)=>Number(v||0).toLocaleString("sr-Latn-RS",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c;
const statusLabels={draft:"U pripremi",issued:"Izdat",overdue:"Dospelo",paid:"Plaćen",cancelled:"Storniran"};
export function AdminFinanceOverview({month,revision}){
 const [data,setData]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 useEffect(()=>{
  let active=true;setLoading(true);setError("");setData(null);
  if(!month){setLoading(false);return;}
  supabase.rpc("admin_preview_monthly_finances",{p_month:month+"-01"}).then(({data,error})=>{
    if(!active)return;setData(data||null);setError(error?.message||"");setLoading(false);
  });
  return()=>{active=false;};
 },[month,revision]);
 const groups=data?.groups||[];
 const currencies=["EUR","RSD"].map(currency=>{const items=groups.filter(r=>r.currency===currency);return {currency,bookings:items.reduce((s,r)=>s+Number(r.bookings),0),free:items.reduce((s,r)=>s+Number(r.free_bookings),0),turnover:items.reduce((s,r)=>s+Number(r.turnover),0),commission:items.reduce((s,r)=>s+Number(r.commission),0),unallocated:items.reduce((s,r)=>s+Number(r.unallocated),0)};});
 return <section style={box}>
  <h3 style={{marginTop:0}}>Kontrola pre izdavanja · {month||"—"}</h3>
  <p>Pregled realizovanih rezervacija u izabranom završenom mesecu. Valute se ne sabiraju.</p>
  {loading?<p role="status">Provera obračuna…</p>:error?<p role="alert">{error}</p>:data&&<>
   <div style={grid}>
    <div style={tile}><small>Podaci domaćina za fakturisanje</small><h3>{data.billing_ready_hosts}/{data.active_hosts}</h3></div>
    <div style={tile}><small>Potvrđene mejl adrese domaćina</small><h3>{data.verified_email_hosts}/{data.active_hosts}</h3></div>
    <div style={tile}><small>Podaci izdavaoca po valutama</small><h3>{data.issuer_currencies?.length||0}/2</h3><small>{data.issuer_currencies?.join(" · ")||"Nisu uneti"}</small></div>
   </div>
   {(data.billing_ready_hosts<data.active_hosts||data.issuer_currencies?.length<2)&&<p role="status" style={{color:"#923c26"}}>Pre izdavanja potrebno je da izdavalac i odgovarajući domaćin unesu stvarne podatke za fakturisanje.</p>}
   <div style={{...grid,marginTop:12}}>{currencies.map(v=><article key={v.currency} style={tile}><strong>{v.currency}</strong><p>Realizovane: {v.bookings} · Bez provizije: {v.free}</p><p>Promet: {money(v.turnover,v.currency)}</p><h3>Provizija: {money(v.commission,v.currency)}</h3><p>Nije u nacrtu ni izdatom obračunu: {money(v.unallocated,v.currency)}</p></article>)}</div>
   {!groups.length?<p>Nema realizovanih rezervacija u ovom mesecu. Nema obračuna za izdavanje.</p>:<details style={{marginTop:12}}><summary style={{cursor:"pointer",fontWeight:700}}>Pregled po domaćinima ({groups.length})</summary><div style={{display:"grid",gap:8,marginTop:10}}>{groups.map(r=><article key={r.host_id+r.currency} style={tile}><strong>{r.host_name} · {r.currency}</strong><p>{r.bookings} realizovanih · {r.free_bookings} bez provizije · {money(r.commission,r.currency)}</p><p>{r.invoice_status?statusLabels[r.invoice_status]||r.invoice_status:Number(r.commission)>0?"Nije generisan":"Bez iznosa za naplatu"}</p>
    {Number(r.commission)>0&&(!r.issuer_ready||!r.host_billing_ready)&&<p style={{color:"#923c26"}}>Nedostaje: {[!r.issuer_ready?"izdavalac":null,!r.host_billing_ready?"podaci domaćina":null].filter(Boolean).join(", ")}</p>}
    {r.needs_reconciliation&&<p role="alert" style={{color:"#923c26"}}>Izdati obračun ne odgovara ukupnoj evidenciji. Potrebna je ručna računovodstvena provera — ne izdavati duplikat.</p>}
   </article>)}</div></details>}
   <small>Prikaz je informativan. Ovo ne izdaje obračune, ne šalje mejlove i ne pokreće naplatu.</small>
  </>}
 </section>;
}
export function HostCommissionHistory(){
 const promo=usePromotionMode();
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0);
 const limit=25;
 useEffect(()=>{
  let active=true;setLoading(true);setError("");
  supabase.rpc("get_my_host_commission_history",{p_limit:limit,p_offset:page*limit}).then(({data,error})=>{if(!active)return;setData(data||null);setError(error?.message||"");setLoading(false);});
  return()=>{active=false;};
 },[page,refresh]);
 return <section className="moFinance">
  <div className="moFinanceHead"><div><small>TRANSPARENTAN OBRAČUN</small><h2>Evidencija provizija</h2></div><button type="button" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>Osveži</button></div>
  <PromotionMessage />
  <p>Rezervacije nastale tokom promotivnog perioda ostaju bez provizije. Izvan promocije primenjuju se standardni ili unapred dogovoreni individualni uslovi.</p>{data?.policy&&<p>Dogovorena stopa: <strong>{data.policy.configured_rate}%</strong> · trenutna stopa pre besplatne kvote: <strong>{data.policy.effective_rate}%</strong> · redovna kvota: {data.policy.free_limit}{data.policy.valid_until&&!data.policy.expired?` · važi do ${data.policy.valid_until}`:""}</p>}
  {loading?<p role="status">Učitavanje…</p>:error?<p role="alert">{error}</p>:data&&<>
    <p><strong>{promo===true?"Neograničeno tokom promocije":data.remaining_free_bookings}</strong> · redovne besplatne rezervacije: {data.remaining_free_bookings} · {data.total} realizovanih ukupno</p>
    {!data.entries?.length?<p>Još nema realizovanih rezervacija.</p>:<div style={{display:"grid",gap:10}}>{data.entries.map(r=><article key={r.booking_number} className="moInvoice"><small>Rezervacija #{r.booking_number} · {financeDate(r.completed_at)}</small><h3 style={{fontSize:17}}>{r.title||"Rezervacija"}</h3><p>Promet: {money(r.booking_amount,r.currency)} · Stopa: {r.commission_rate}%</p><strong>{r.is_free_booking?"Bez provizije":money(r.commission_amount,r.currency)}</strong><p>{r.invoice_status&&r.invoice_status!=="draft"&&r.invoice_id?<Link to={"/dashboard#invoice-"+r.invoice_id}>{r.invoice_number||"Obračun"} · {statusLabels[r.invoice_status]}</Link>:r.is_free_booking?(r.promotion_free?"Promotivna rezervacija":"Besplatna rezervacija"):r.invoice_status==="draft"?"Obračun u pripremi":"Još nije obračunato"}</p></article>)}</div>}
    <div style={{display:"flex",gap:10,marginTop:12,alignItems:"center"}}><button type="button" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Prethodna</button><span>{page+1} / {Math.max(1,Math.ceil(Number(data.total)/limit))}</span><button type="button" disabled={(page+1)*limit>=Number(data.total)||loading} onClick={()=>setPage(p=>p+1)}>Sledeća</button></div>
  </>}
 </section>;
}
