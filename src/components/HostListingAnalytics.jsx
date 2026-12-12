import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./HostBusinessOverview.css";
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Belgrade"}).format(new Date());
const defaults=()=>({from:today().slice(0,7)+"-01",to:today()});
const labels={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
const fmt=n=>Number(n||0).toLocaleString("sr-Latn-RS");
const cell=v=>{let s=String(v??"");if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export default function HostListingAnalytics({hostId}){
 const [form,setForm]=useState(defaults),[range,setRange]=useState(defaults),[rev,setRev]=useState(0),[data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let live=true;setData(null);if(!hostId){setLoading(false);return undefined;}setLoading(true);setError("");supabase.rpc("get_my_listing_analytics",{p_from:range.from,p_to:range.to}).then(({data,error})=>{if(!live)return;if(error)setError(error.message);else setData(data);setLoading(false);}).catch(e=>{if(live){setError(e.message);setLoading(false);}});return()=>{live=false;};},[hostId,range,rev]);
 const submit=e=>{e.preventDefault();if(!form.from||!form.to||form.to<form.from||(Date.parse(form.to)-Date.parse(form.from))/86400000>365){setError("Izaberi period do 366 dana.");return;}setRange({...form});};
 const csv=()=>{if(!data)return;const rows=[["Ponuda","Kategorija","Evidentirani pregledi","Online rezervacije","Potvrđene ili realizovane","Otkazane","Ručne rezervacije"],...(data.offers||[]).map(o=>[o.title,labels[o.category],o.views,o.requests,o.accepted,o.cancelled,o.manual])];const url=URL.createObjectURL(new Blob(["\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="meetoutdoors-analitika-"+range.from+"-"+range.to+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const offers=data?.offers||[],max=Math.max(1,...offers.map(o=>Number(o.views)));
 return <section className="mo-biz" id="listing-analytics" aria-label="Analitika interesovanja"><header><div><small>MEETOUTDOORS · INSIGHTS</small><h2>Interesovanje i rezultati ponuda</h2><p>Prati koje ponude privlače pažnju i koliko rezervacija dobijaš.</p></div></header>
 <form className="mo-biz-filters" onSubmit={submit}><label>Od<input required type="date" value={form.from} max={form.to} onChange={e=>setForm(f=>({...f,from:e.target.value}))}/></label><label>Do<input required type="date" value={form.to} min={form.from} onChange={e=>setForm(f=>({...f,to:e.target.value}))}/></label><button disabled={loading}>Prikaži period</button><button type="button" disabled={loading} onClick={()=>setRev(v=>v+1)}>Osveži</button><button type="button" disabled={!data||loading} onClick={csv}>Izvezi CSV</button></form>
 <small>Pregledi: prijavljeni korisnici sa saglasnošću, najviše jedan po ponudi dnevno. Ne predstavljaju sve posetioce. Rezervacije su grupisane prema datumu kreiranja i trenutnom statusu, ne po datumu realizacije.</small>
 {error&&<p role="alert" className="mo-biz-error">{error}</p>}
 {loading?<p role="status">Učitavanje analitike…</p>:data&&<>
 <div className="mo-biz-metrics">{[["Evidentirani pregledi","views"],["Online rezervacije","requests"],["Potvrđene / realizovane","accepted"],["Ručne rezervacije","manual"]].map(([l,k])=><article key={k}><small>{l}</small><strong>{fmt(data[k])}</strong></article>)}<article><small>Udeo potvrđenih / realizovanih online rezervacija</small><strong>{Number(data.requests)>0?(100*data.accepted/data.requests).toFixed(1)+"%":"—"}</strong></article></div>
 <section className="mo-biz-section"><h3>Popularnost ponuda</h3>{!offers.length?<p>Nema ponuda.</p>:offers.slice(0,10).map(o=><article key={o.category+":"+o.id} className="mo-biz-occupancy"><div><strong>{o.title}</strong><span>{fmt(o.views)} pregleda</span></div><div className="mo-biz-track"><div style={{width:(100*Number(o.views)/max)+"%"}}/></div><small>{labels[o.category]} · {fmt(o.requests)} online rezervacija</small></article>)}</section>
 <section className="mo-biz-section"><h3>Rezultati svih ponuda</h3><div className="mo-biz-table"><table><thead><tr>{["Ponuda","Pregledi","Online","Potvrđeno / realizovano","Otkazano","Ručno"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{offers.map(o=><tr key={o.category+":"+o.id}><td><b>{o.title}</b><small>{labels[o.category]}</small></td>{["views","requests","accepted","cancelled","manual"].map(k=><td key={k}>{fmt(o[k])}</td>)}</tr>)}</tbody></table></div><small>Ovo nije konverzija pojedinačnih posetilaca. Pregledi i rezervacije nisu povezani sa identitetom korisnika u izveštaju.</small></section>
 </>}
 </section>;
}
