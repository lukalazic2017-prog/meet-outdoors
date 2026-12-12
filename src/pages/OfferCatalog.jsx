import { responsivePhoto } from "../utils/responsivePhoto";
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Snowflake } from "lucide-react";
import { SKI_CATEGORY, skiLabel } from "../utils/skiLessons";
import "../components/SkiLessonFields.css";
import { supabase } from "../supabaseClient";

const CONFIG = {
  rental: { title:"Oprema za tvoju sledeću avanturu.", label:"Iznajmljivanje opreme", text:"Pronađi opremu lokalnih domaćina i izaberi ponudu za svoje putovanje.", photo:"https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=1400&q=80" },
  service: { title:"Lokalni ljudi. Posebna iskustva.", label:"Outdoor usluge", text:"Istraži usluge domaćina i pronađi podršku za svaki korak svog outdoor iskustva.", photo:"https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=1400&q=80" }
};
const PAGE_SIZE = 24;
export function catalogPrice(offer) {
  if (offer.price_on_request || offer.price_from == null || !Number.isFinite(Number(offer.price_from))) return "Cena na upit";
  const currency = offer.currency || "EUR";
  try { return "Od " + new Intl.NumberFormat("sr-Latn-RS", { style:"currency", currency, maximumFractionDigits:2 }).format(Number(offer.price_from)); }
  catch { return `Od ${offer.price_from} ${currency}`; }
}
export function filterCatalog(items, query, category, order) {
  const search = query.trim().toLocaleLowerCase("sr");
  return items.filter(o => (!category || o.category === category) && (!search || [o.title,o.location,o.category,o.description,o.host?.full_name].some(v => String(v || "").toLocaleLowerCase("sr").includes(search))))
    .sort((a,b) => order === "title" ? String(a.title).localeCompare(String(b.title),"sr") : new Date(b.created_at) - new Date(a.created_at));
}

export default function OfferCatalog({ kind }) {
  const config = CONFIG[kind];
  const [items,setItems] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [category,setCategory] = useState("");
  const [order,setOrder] = useState("newest");
  const [limit,setLimit] = useState(PAGE_SIZE);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        // RLS remains the authority; only active offers and active host profiles
        // are eligible for public catalog display.
        const [offers,hosts] = await Promise.all([
          supabase.from("host_offers").select("id,host_id,offer_type,title,category,description,location,price_from,price_on_request,currency,cover_url,gallery_urls,created_at,ski_lesson").eq("offer_type",kind).eq("is_active",true).order("created_at",{ascending:false}),
          supabase.from("profiles").select("id,username,full_name,avatar_url").eq("role","host").eq("account_status","active")
        ]);
        if (offers.error) throw offers.error;
        if (hosts.error) throw hosts.error;
        const hostMap = new Map((hosts.data || []).map(h => [h.id,h]));
        if (!cancelled) setItems((offers.data || []).filter(o => hostMap.get(o.host_id)?.username).map(o => ({ ...o, host:hostMap.get(o.host_id) })));
      } catch(e) { if (!cancelled) setError(e.message || "Učitavanje ponuda nije uspelo."); }
      finally { if (!cancelled) setLoading(false); }
    }
    load(); return () => { cancelled = true; };
  }, [kind,retry]);
  const categories = useMemo(() => [...new Set([...items.map(o=>o.category).filter(Boolean),...(kind==="service"?[SKI_CATEGORY]:[])])].sort((a,b)=>a.localeCompare(b,"sr")), [items,kind]);
  const filtered = useMemo(() => filterCatalog(items,query,category,order), [items,query,category,order]);
  useEffect(() => setLimit(PAGE_SIZE),[query,category,order]);
  return <main className="publicCatalog">
    <header className="publicCatalogHero" style={{backgroundImage:`linear-gradient(95deg,#102f2cf5,#173d37bb 54%,#173d3724),url("${config.photo}")`}}>
      <span className="publicKicker">MEETOUTDOORS / {config.label}</span><h1>{config.title}</h1><p>{config.text}</p><div className="publicCatalogStat"><strong>{loading ? "…" : items.length}</strong> ponuda u katalogu</div>
    </header>
    <nav className="publicCatalogNav" aria-label="Otkrij ponude"><Link to="/events">Avanture</Link><Link to="/stays">Smeštaj</Link><Link to="/hosts?offer=rental" aria-current={kind==="rental"?"page":undefined}>Iznajmljivanje</Link><Link to="/hosts?offer=service" aria-current={kind==="service"?"page":undefined}>Usluge</Link><Link to="/hosts">Svi domaćini</Link></nav>
    {kind==="service"&&<section className="ski-catalog-banner"><div className="ski-catalog-icon"><Snowflake size={26}/></div><div><small>ZIMSKA SEZONA</small><h2>Nađi svog ski instruktora.</h2><p>Individualni i grupni časovi, deca i odrasli, svi nivoi znanja.</p></div><div className="ski-catalog-actions"><button type="button" onClick={()=>{setQuery("");setCategory(SKI_CATEGORY);}}>Prikaži ski časove</button><Link to="/create-request?type=ski">Kreiraj ski potražnju →</Link></div></section>}
    <section className="publicCatalogFilters" aria-label="Filteri ponuda"><label>Pretraga<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ponuda, mesto ili domaćin"/></label><label>Kategorija<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Sve kategorije</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Sortiraj<select value={order} onChange={e=>setOrder(e.target.value)}><option value="newest">Najnovije</option><option value="title">Naziv A–Ž</option></select></label></section>
    <div className="publicCatalogResults"><div><span className="publicKicker">{config.label}</span><h2>Istraži ponude</h2></div><span aria-live="polite">{loading?"Učitavanje…":`${filtered.length} rezultata`}</span>{(query||category)&&<button onClick={()=>{setQuery("");setCategory("");}}>Obriši filtere</button>}</div>
    {loading ? <div className="publicCatalogEmpty" role="status">Učitavamo ponude…</div> : error ? <div className="publicCatalogEmpty" role="alert"><h2>Nismo uspeli da učitamo ponude</h2><p>{error}</p><button onClick={()=>setRetry(n=>n+1)}>Pokušaj ponovo</button></div> : !filtered.length ? <div className="publicCatalogEmpty"><h2>{items.length?"Nema ponuda za ove filtere":"Još nema objavljenih ponuda"}</h2><p>{items.length?"Probaj drugu kategoriju ili pretragu.":"Pogledaj profile lokalnih domaćina i njihove druge ponude."}</p>{items.length?<button onClick={()=>{setQuery("");setCategory("");}}>Obriši filtere</button>:<Link to="/hosts">Istraži domaćine →</Link>}</div> : <>
      <section className="publicCatalogGrid">{filtered.slice(0,limit).map(o => <article className="publicCatalogCard" key={o.id}>
        <Link className="publicCatalogPhoto" to={`/${kind}/${o.id}`} aria-label={`Otvori ${o.title}`}><img loading="lazy" decoding="async" {...responsivePhoto(o.cover_url || o.gallery_urls?.[0] || config.photo)} alt={o.title}/><span>{o.category || config.label}</span></Link>
        <div className="publicCatalogBody"><span className="publicCatalogLocation">⌖ {o.location || "Lokacija po dogovoru"}</span><h3><Link to={`/${kind}/${o.id}`}>{o.title}</Link></h3>{o.description && <p>{o.description}</p>}{o.ski_lesson&&<div className="ski-tags">{["discipline","format","audience"].map(k=><span key={k}>{skiLabel(k,o.ski_lesson[k])}</span>)}</div>}
          <Link className="publicCatalogHost" to={`/h/${o.host.username}`}>{o.host.avatar_url?<img loading="lazy" decoding="async" {...responsivePhoto(o.host.avatar_url,[64,96,160],"48px")} alt=""/>:<span>{(o.host.full_name||o.host.username).slice(0,1).toUpperCase()}</span>}<div><small>Domaćin</small><strong>{o.host.full_name||o.host.username}</strong></div></Link>
          <footer><strong>{catalogPrice(o)}</strong><Link to={`/${kind}/${o.id}`}>Detalji →</Link></footer>
        </div>
      </article>)}</section>{filtered.length>limit&&<div className="publicCatalogMore"><button onClick={()=>setLimit(n=>n+PAGE_SIZE)}>Prikaži još ponuda</button></div>}
    </>}
  </main>;
}
