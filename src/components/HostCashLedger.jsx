import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Belgrade"}).format(new Date());
const start=()=>today().slice(0,7)+"-01";
const blank=()=>({kind:"receipt",amount:"",currency:"RSD",entry_date:today(),description:"",booking_id:""});
const labels={receipt:"Uplata gosta",expense:"Trošak",refund:"Povraćaj novca"};
const money=(n,c)=>Number(n).toLocaleString("sr-Latn-RS",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c;
const fields="id,booking_id,manual_booking_id,kind,amount,currency,entry_date,description,voided_at,created_at";
export default function HostCashLedger({hostId}){
 const [rows,setRows]=useState([]),[bookings,setBookings]=useState([]),[form,setForm]=useState(blank),[range,setRange]=useState(()=>({from:start(),to:today()})),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[voidId,setVoidId]=useState(null);
 const load=useCallback(async()=>{if(!hostId)return;setLoading(true);setError("");try{
  const list=[];for(let offset=0;;offset+=500){const {data,error}=await supabase.from("host_cash_entries").select(fields).eq("host_id",hostId).gte("entry_date",range.from).lte("entry_date",range.to).order("entry_date",{ascending:false}).order("id").range(offset,offset+499);if(error)throw error;list.push(...(data||[]));if(!data||data.length<500)break;if(offset>=19500)throw Error("Izaberi kraći period za pregled.");}
  const b=await supabase.from("bookings").select("id,confirmation_code,currency,packages:package_id(title)").eq("host_id",hostId).order("created_at",{ascending:false}).limit(200);
  if(b.error)throw b.error;const manual=await supabase.rpc("get_my_manual_bookings");if(manual.error)throw manual.error;setRows(list);setBookings([...(b.data||[]).map(x=>({...x,key:"platform:"+x.id})),...(manual.data||[]).slice(0,200).map(x=>({...x,key:"manual:"+x.id,packages:{title:x.title}}))]);
 }catch(e){setError(e.message);setRows([]);}finally{setLoading(false);}},[hostId,range.from,range.to]);
 useEffect(()=>{void load();},[load]);
 async function save(e){e.preventDefault();if(busy||!hostId)return;setBusy(true);setError("");setNotice("");try{
  const amount=Number(form.amount);if(!Number.isFinite(amount)||amount<=0||amount>=1e12||!form.description.trim())throw Error("Unesi ispravan iznos i opis.");
  const {error}=await supabase.from("host_cash_entries").insert({host_id:hostId,booking_id:form.booking_id.startsWith("platform:")?form.booking_id.slice(9):null,manual_booking_id:form.booking_id.startsWith("manual:")?form.booking_id.slice(7):null,kind:form.kind,amount,currency:form.currency,entry_date:form.entry_date,description:form.description.trim()});if(error)throw error;
  setForm(blank());await load();setNotice("Stavka je evidentirana. Proveri izabrani period.");
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 async function voidEntry(id){if(busy)return;setBusy(true);setError("");setNotice("");try{const {data,error}=await supabase.from("host_cash_entries").update({voided_at:new Date().toISOString()}).eq("host_id",hostId).eq("id",id).is("voided_at",null).select("id").maybeSingle();if(error||!data)throw error||Error("Stavka više nije dostupna.");setVoidId(null);await load();setNotice("Stavka je stornirana, istorija je sačuvana.");}catch(e){setError(e.message);}finally{setBusy(false);}}
 const totals={};for(const r of rows){if(r.voided_at)continue;const t=totals[r.currency]||(totals[r.currency]={receipt:0,expense:0,refund:0});t[r.kind]+=Number(r.amount);}
 function exportCsv(){const cell=v=>{let s=String(v??"");if("=+-@".includes(Array.from(s).find(c=>c.charCodeAt(0)>31&&!/\s/.test(c))||"\uFFFF"))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const data=[["Datum","Vrsta","Iznos","Valuta","Opis","Online rezervacija ID","Ručna rezervacija ID","Stornirano"],...rows.map(r=>[r.entry_date,labels[r.kind],r.amount,r.currency,r.description,r.booking_id,r.manual_booking_id,r.voided_at||""])].map(r=>r.map(cell).join(";")).join("\r\n");const url=URL.createObjectURL(new Blob(["\ufeff"+data],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="meetoutdoors-uplate-troskovi-"+range.from+"-"+range.to+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="moFinance" id="cash-ledger"><div className="moFinanceHead"><div><small>MEETOUTDOORS BUSINESS</small><h2><Localized text="Uplate i troškovi"/></h2><p>Interna evidencija stvarnog novca. Ne menja status plaćanja rezervacije, proviziju niti poreske fakture.</p></div><button type="button" disabled={busy||loading} onClick={exportCsv}>Izvezi CSV</button></div>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <div className="moFinanceFilters"><label>Od <input type="date" value={range.from} max={range.to} onChange={e=>{if(e.target.value)setRange(r=>({...r,from:e.target.value}));}}/></label><label>Do <input type="date" min={range.from} value={range.to} onChange={e=>{if(e.target.value)setRange(r=>({...r,to:e.target.value}));}}/></label></div>
  {Object.entries(totals).map(([c,t])=><div key={c} className="moFinanceGrid">{[["Primljene uplate",t.receipt],["Troškovi",t.expense],["Povraćaji",t.refund],["Neto novčani tok",t.receipt-t.expense-t.refund]].map(([label,n])=><div key={label} className="moMetric"><small>{label}</small><strong>{money(n,c)}</strong></div>)}</div>)}
  <form onSubmit={save} style={{display:"grid",gap:10,margin:"18px 0"}}><fieldset disabled={busy} style={{display:"grid",gap:10,border:0,padding:0,minWidth:0}}>
   <h3>Nova stavka</h3><label>Vrsta <select value={form.kind} onChange={e=>setForm(f=>({...f,kind:e.target.value}))}>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label>Rezervacija (opciono, do 200 po izvoru) <select value={form.booking_id} onChange={e=>{const b=bookings.find(b=>b.key===e.target.value);setForm(f=>({...f,booking_id:e.target.value,currency:b?.currency||f.currency}));}}><option value="">Bez povezane rezervacije</option>{bookings.map(b=><option key={b.key} value={b.key}>{b.confirmation_code} · {b.packages?.title||"Ponuda"} · {b.key.startsWith("manual:")?"Ručna":"Online"}</option>)}</select></label>
   <label>Iznos <input type="number" min="0.01" max="999999999999" step="0.01" required value={form.amount} onChange={e=>setForm(f=>({...f,amount:e.target.value}))}/></label>
   <label>Valuta <select value={form.currency} disabled={!!form.booking_id} onChange={e=>setForm(f=>({...f,currency:e.target.value}))}><option>RSD</option><option>EUR</option></select></label>
   <label>Datum <input type="date" required value={form.entry_date} onChange={e=>setForm(f=>({...f,entry_date:e.target.value}))}/></label>
   <label>Opis <input required maxLength={200} value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))}/></label>
   <button type="submit" disabled={busy}>Evidentiraj</button></fieldset></form>
  {loading?<p>Učitavanje…</p>:!rows.length?<p>Nema stavki za izabrani period.</p>:<div className="moInvoiceGrid">{rows.map(r=><article className="moInvoice" key={r.id}><small>{r.entry_date} · {labels[r.kind]}{r.voided_at?" · Stornirano":""}</small><h3>{money(r.amount,r.currency)}</h3><p>{r.description}</p>{!r.voided_at&&(voidId===r.id?<><button disabled={busy} onClick={()=>voidEntry(r.id)}>Potvrdi storno</button><button disabled={busy} onClick={()=>setVoidId(null)}>Odustani</button></>:<button disabled={busy} onClick={()=>setVoidId(r.id)}>Storniraj</button>)}</article>)}</div>}
 </section>;
}
