import "./MarketplaceRedesign.css";
import { Localized } from "../i18n";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";
import DemandArtwork from "./DemandArtwork";

const PAGE_SIZE = 18;
const TYPES = { all: "Sve", adventure: "Avanture", accommodation: "Smeštaj", service: "Usluge", rental: "Iznajmljivanje", mixed: "Kombinovano" };
const TYPE_LABELS = { adventure: "Avantura", accommodation: "Smeštaj", service: "Usluga", rental: "Iznajmljivanje", mixed: "Kombinovano" };
const typeIcon = kind => ({accommodation:"house",mixed:"spark",service:"spark",rental:"wallet"}[kind] || "mountain");
const initials = name => (name?.trim() || "MO").split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase();
const month = value => value ? new Intl.DateTimeFormat("sr-Latn-RS",{month:"long",year:"numeric"}).format(new Date(value+"-01T12:00:00")) : "Fleksibilno";
const published = value => {
  if (!value) return "Aktuelna potražnja";
  const minutes = Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/60000));
  if (minutes < 1) return "Upravo objavljeno";
  if (minutes < 60) return `Pre ${minutes} min`;
  if (minutes < 1440) return `Pre ${Math.floor(minutes/60)} h`;
  return new Date(value).toLocaleDateString("sr-Latn-RS");
};
const money = (v, c = "RSD") => {
  if (v === null || v === undefined || v === "") return "Po dogovoru";
  try { return new Intl.NumberFormat("sr-Latn-RS", { style: "currency", currency: c || "RSD", maximumFractionDigits: 2 }).format(Number(v)); }
  catch { return `${Number(v).toLocaleString("sr-Latn-RS")} ${c || "RSD"}`; }
};
const date = (v) => {
  if (!v) return "Fleksibilno";
  const d = new Date(`${v}T12:00:00`);
  return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat("sr-Latn-RS", { day: "numeric", month: "short", year: "numeric" }).format(d);
};
const period = (a, b) => !a && !b ? "Fleksibilan termin" : a && b && a !== b ? `${date(a)} – ${date(b)}` : date(a || b);
const Icon = ({ name, size = 18 }) => {
  const paths = {
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    users: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m1 2a5 5 0 0 1 4 5v2"/></>,
    wallet: <><rect x="2" y="5" width="20" height="15" rx="3"/><path d="M2 9h20m-6 5h3"/></>,
    eye: <><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
    eyeoff: <><path d="M3 3l18 18M10.6 6.1A11 11 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.7M6.3 6.3C3.6 8.1 2 12 2 12s3.6 6 10 6c1.6 0 3-.4 4.2-1"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M18 9a7 7 0 0 0-12-2L4 9m2 6a7 7 0 0 0 12 2l2-2"/></>,
    mountain: <><path d="m2 20 7-12 4 6 3-4 6 10H2Z"/><path d="m7 11 2 2 2-2"/></>,
    house: <><path d="m3 11 9-8 9 8M5 10v11h14V10M9 21v-7h6v7"/></>,
    spark: <><path d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3L12 2Z"/></>,
    sliders: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="16" cy="17" r="2" fill="currentColor" stroke="none"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.spark}</svg>;
};

export default function Marketplace() {
  const { user, isHost, loading: authLoading } = useAuth();
  const canUse = Boolean(user && isHost);
  const [feedMode,setFeedMode] = useState("all");
  const [items, setItems] = useState([]);
  const [loadedFor,setLoadedFor] = useState(null);
  const sessionKey = canUse ? `${user.id}:${feedMode}` : "public";
  const loadVersion = useRef(0);
  const invalidateLoad = useCallback(() => { loadVersion.current += 1; }, []);
  const [dismissed, setDismissed] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [view, setView] = useState("active");
  const [sort, setSort] = useState("newest");
  const [responseFilter, setResponseFilter] = useState("all");
  const [dateFilter,setDateFilter] = useState("all");
  const [budgetFilter,setBudgetFilter] = useState("all");

  const load = useCallback(async (nextPage = 0, append = false, quiet = false) => {
    const version = ++loadVersion.current;
    if (!quiet) { setLoading(true); setError(""); }
    try {
      const args = { p_limit: PAGE_SIZE, p_offset: nextPage * PAGE_SIZE };
      const [market, hidden] = await Promise.all([
        canUse ? supabase.rpc("get_host_marketplace_cards", {...args,p_ranked:feedMode==="recommended"})
          : supabase.rpc("get_public_marketplace_cards",args),
        canUse ? supabase.rpc("get_my_dismissed_demands") : Promise.resolve({data:[],error:null}),
      ]);
      if (version !== loadVersion.current) return;
      if (market.error) throw market.error;
      if (hidden.error) throw hidden.error;
      const rows = (market.data || []).map((row,index) => canUse ? row : ({
        intent_type:row.intent_type,activity:row.activity,location_text:row.location_text,
        people_count:row.people_count,budget_per_person:row.budget_per_person,currency:row.currency,
        start_month:row.start_month,previewOrder:nextPage*PAGE_SIZE+index,id:`preview-${nextPage}-${index}`
      }));
      setLoadedFor(sessionKey);
      setItems((old) => append ? [...old, ...rows.filter((r) => !old.some((x) => x.id === r.id))] : rows);
      setDismissed((hidden.data || []).map((x) => x.intent_id));
      setHasMore(rows.length === PAGE_SIZE);
      setPage(nextPage);
    } catch (e) {
      if (!quiet && version === loadVersion.current) setError(e.message || "Nije moguće učitati potražnje.");
    } finally { if (version === loadVersion.current) setLoading(false); }
  }, [canUse, feedMode, sessionKey]);

  useEffect(() => { if (!authLoading) { setItems([]); setDismissed([]); setPage(0); setHasMore(false); setView("active"); setResponseFilter("all"); load(0); } return invalidateLoad; }, [authLoading, load, user?.id, invalidateLoad]);

  useEffect(() => {
    if (authLoading || loading || busyId || page !== 0 || view !== "active") return;
    const refreshVisible = () => { if (document.visibilityState === "visible") load(0,false,true); };
    const timer = window.setInterval(refreshVisible,60000);
    window.addEventListener("focus",refreshVisible);
    return () => { window.clearInterval(timer); window.removeEventListener("focus",refreshVisible); };
  }, [authLoading,loading,busyId,page,view,load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("sr");
    return (loadedFor===sessionKey?items:[]).filter((r) => (type === "all" || r.intent_type === type) &&
      (dateFilter==="all" || (dateFilter==="flexible" ? !r.start_date&&!r.end_date&&!r.start_month : Boolean(r.start_date||r.end_date||r.start_month))) &&
      (budgetFilter==="all" || (budgetFilter==="specified" ? r.budget_per_person!=null : r.budget_per_person==null)) &&
      (!canUse || responseFilter === "all" || Boolean(r.already_responded) === (responseFilter === "responded")) &&
      (!q || [r.activity, r.location_text, TYPE_LABELS[r.intent_type]].some((v) => String(v || "").toLocaleLowerCase("sr").includes(q))))
      .sort((a, b) => canUse && feedMode === "recommended" && sort === "newest" ? Number(b.match_score||0)-Number(a.match_score||0) || new Date(b.created_at)-new Date(a.created_at) : sort === "oldest" ? (canUse?new Date(a.created_at) - new Date(b.created_at):b.previewOrder-a.previewOrder) :
        sort === "budget" ? String(a.currency || "RSD").localeCompare(String(b.currency || "RSD")) || Number(b.budget_per_person ?? -1)*Math.max(1,Number(b.people_count)||1) - Number(a.budget_per_person ?? -1)*Math.max(1,Number(a.people_count)||1) :
        (canUse?new Date(b.created_at) - new Date(a.created_at):a.previewOrder-b.previewOrder));
  }, [items, type, search, sort, responseFilter, canUse, feedMode, loadedFor, sessionKey,dateFilter,budgetFilter]);

  async function dismiss(id) {
    if (busyId) return;
    setBusyId(id); setError("");
    try {
      const { error: e } = await supabase.rpc("reject_adventure_demand", { p_intent_id: id });
      if (e) throw e;
      setItems((old) => old.filter((x) => x.id !== id));
      setDismissed((old) => [...new Set([...old, id])]);
      // Popunjavamo listu ponovnim učitavanjem nakon filtriranja na serveru.
      await load(0);
    } catch (e) { setError(e.message || "Zahtev nije moguće sakriti."); }
    finally { setBusyId(null); }
  }
  async function restore(id) {
    if (busyId) return;
    setBusyId(id); setError("");
    try {
      const { error: e } = await supabase.rpc("restore_dismissed_demand", { p_intent_id: id });
      if (e) throw e;
      setDismissed((old) => old.filter((x) => x !== id));
      await load(0);
    } catch (e) { setError(e.message || "Zahtev nije moguće vratiti."); }
    finally { setBusyId(null); }
  }

  return <>
<main className="mo-marketplace">
      <div className="mo-shell">
        <div className="mo-topline"><Link to={canUse ? "/dashboard" : "/"}>{canUse ? "← Kontrolna tabla" : "← Početna"}</Link><span><span className="mo-live-dot"/> MEETOUTDOORS MARKETPLACE</span></div>
        <header className="mo-hero">
          <div className="mo-hero-copy"><span className="mo-eyebrow"><Icon name="spark" size={14}/> MEETOUTDOORS / MARKETPLACE</span>
            <h1>{canUse ? <>Ljudi traže.<br/><em>Ti kreiraš iskustvo.</em></> : <>Stvarne potražnje.<br/><em>Prilike za domaćine.</em></>}</h1>
            <p>{canUse ? "Pronađi putnike koji već znaju šta žele. Pregledaj potražnje, pošalji ponudu i pretvori interesovanje u novu rezervaciju." : "Pogledaj šta ljudi traže. Pridruži se kao domaćin i pretvori njihove planove u nova iskustva."}</p>
            <div className="mo-hero-actions">{canUse ? <><button onClick={() => document.getElementById("mo-market-results")?.scrollIntoView({ behavior: "smooth" })}>Istraži potražnje <Icon name="arrow" size={17}/></button><Link to="/dashboard">Moja kontrolna tabla <Icon name="arrow" size={15}/></Link></> : <><Link className="mo-hero-primary" to={user?"/create-request":"/signup?role=host"}>{user?"Objavi potražnju":"Postani domaćin"} <Icon name="arrow" size={17}/></Link>{user?<Link to="/my-requests">Moje potražnje →</Link>:<Link to="/login">Već imaš nalog? Prijavi se →</Link>}</>}</div>
          </div>
          <div className="mo-hero-art" aria-hidden="true"><div className="mo-art-orbit"/><div className="mo-art-sun"/><div className="mo-ridge mo-ridge-back"/><div className="mo-ridge mo-ridge-mid"/><div className="mo-ridge mo-ridge-front"/><div className="mo-art-coordinate">EXPLORE · CONNECT · EXPERIENCE</div></div>
        </header>
        {canUse && <div className="mo-overview"><div><span className="mo-overview-icon"><Icon name="mountain" size={19}/></span><div><small>UČITANE POTRAŽNJE</small><strong>{loadedFor===sessionKey ? items.length : 0}<em>{hasMore ? "+" : ""}</em></strong></div></div><div><span className="mo-overview-icon"><Icon name="check" size={19}/></span><div><small>ODGOVORENO U LISTI</small><strong>{loadedFor===sessionKey ? items.filter((r) => r.already_responded).length : 0}</strong></div></div><div><span className="mo-overview-icon"><Icon name="eyeoff" size={19}/></span><div><small>SAKRIVENI ZAHTEVI</small><strong>{dismissed.length}</strong></div></div><div className="mo-overview-note"><span className="mo-live-dot"/> Novi zahtevi stižu direktno od korisnika <Icon name="arrow" size={17}/></div></div>}
        {!authLoading && !canUse && <div className="mo-public-callout"><div><Icon name="eye" size={21}/><span><strong>Javni pregled stvarnih potražnji</strong><small>Detalji autora i slanje ponuda dostupni su samo domaćinima.{user && <> Svoje pristigle ponude možeš uporediti u <Link to="/my-requests">Mojim potražnjama</Link>.</>}</small></span></div>{!user && <Link to="/signup?role=host">Otvori nalog domaćina <Icon name="arrow" size={16}/></Link>}</div>}
        {authLoading ? <div className="mo-loading" role="status">Učitavanje naloga…</div> : <>
          <section className="mo-toolbar" id="mo-market-results"><div className="mo-toolbar-heading"><div><span className="mo-kicker">AKTUELNA POTRAŽNJA</span><h2>Aktuelne potražnje<span className="mo-heading-dot">.</span></h2></div><button className="mo-refresh" onClick={() => load(0)} disabled={loading} title="Osveži"><Icon name="refresh" size={17}/> <Localized text="Osveži" /></button></div>
            {canUse && <div className="mo-feed-tabs"><button aria-pressed={feedMode==="all"} disabled={Boolean(busyId)} onClick={()=>{setSort("newest");setFeedMode("all");}}>Sve prilike</button><button aria-pressed={feedMode==="recommended"} disabled={Boolean(busyId)} onClick={()=>{setSort("newest");setFeedMode("recommended");}}><Icon name="spark" size={16}/> Za tebe</button></div>}<div className="mo-controls"><div className="mo-search"><Icon name="search" size={19}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pretraži aktivnost ili lokaciju…" aria-label="Pretraga učitanih potražnji"/></div><div className="mo-select-wrap"><Icon name="sliders" size={16}/><select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortiranje"><option value="newest">Najnovije</option><option value="oldest">Najstarije</option><option value="budget">Budžet (po valuti)</option></select></div></div>
            <div className="mo-filterbar"><div className="mo-tabs">{Object.entries(TYPES).map(([key, label]) => <button key={key} className={type === key ? "active" : ""} aria-pressed={type===key} onClick={() => setType(key)}>{label}</button>)}</div>{canUse && <div className="mo-view-switch"><button className={view === "active" ? "selected" : ""} aria-pressed={view==="active"} onClick={() => setView("active")}>Aktivno</button><button className={view === "hidden" ? "selected" : ""} aria-pressed={view==="hidden"} onClick={() => setView("hidden")}>Sakriveno <span>{dismissed.length}</span></button></div>}</div>
            {(!canUse||view==="active") && <div className="mo-extra-filters"><label>Termin<select aria-label="Filter termina" value={dateFilter} onChange={e=>setDateFilter(e.target.value)}><option value="all">Svi termini</option><option value="specified">Određen termin</option><option value="flexible">Fleksibilno</option></select></label><label>Budžet<select aria-label="Filter budžeta" value={budgetFilter} onChange={e=>setBudgetFilter(e.target.value)}><option value="all">Svi budžeti</option><option value="specified">Naveden budžet</option><option value="agreement">Po dogovoru</option></select></label></div>}{canUse && view === "active" && <div className="mo-response-filter" aria-label="Status ponude">{[["all","Sve potražnje"],["waiting","Čekaju ponudu"],["responded","Odgovoreno"]].map(([key,label])=><button key={key} aria-pressed={responseFilter===key} onClick={()=>setResponseFilter(key)}>{label}</button>)}</div>}
          </section>
          {error && <div className="mo-error" role="alert">{error} <button onClick={() => load(0)}><Localized text="Pokušaj ponovo" /></button></div>}
          {!canUse || view === "active" ? <>
            <div className="mo-results-meta"><span>{loading && !items.length ? "Učitavamo..." : `${filtered.length} prikazanih potražnji`}</span><span>Ukupan budžet je procena prema broju osoba</span></div>
            <div className="mo-cards">{filtered.map((r) => {
              const kind = r.intent_type || "adventure";
              const responded = canUse && Boolean(r.already_responded);
              const title = r.activity || (kind === "accommodation" ? "Potraga za smeštajem" : kind === "mixed" ? "Kompletan outdoor doživljaj" : kind === "service" ? "Outdoor usluga" : kind==="rental" ? "Iznajmljivanje opreme" : "Outdoor avantura");
              const hasBudget = r.budget_per_person !== null && r.budget_per_person !== undefined;
              const name = canUse ? r.requester?.full_name?.trim() : null;
              const total = hasBudget && Number(r.people_count)>0 ? Number(r.budget_per_person)*Number(r.people_count) : null;
              return <article className={`mo-card mo-card--${kind} ${responded ? "mo-card--responded" : ""}`} key={r.id}>
                <div className="mo-requester">
                  <span className="mo-requester-avatar">{canUse ? <><span>{initials(name)}</span>{r.requester?.avatar_url && <img src={r.requester.avatar_url} alt="" loading="lazy" onError={(e)=>{e.currentTarget.style.display="none";}}/>}</>:<Icon name="users" size={19}/>}</span>
                  <div><strong>{canUse ? name || "MeetOutdoors korisnik" : "Stvarna potražnja"}</strong><small>{published(canUse?r.created_at:null)}</small></div>
                  <span className={responded ? "mo-replied" : "mo-open"}>{responded ? <Icon name="check" size={13}/> : <i/>}{responded ? "Ponuda poslata" : "Prima ponude"}</span>
                </div>
                <DemandArtwork demand={r} className="mo-card-photo" />
                <div className="mo-card-top"><span className={`mo-type mo-type-${kind}`}><Icon name={typeIcon(kind)} size={14}/>{TYPE_LABELS[kind] || "Avantura"}</span>{canUse && Number(r.match_score)>=50 && <span className="mo-match" title={r.match_reason}><Icon name="spark" size={13}/> Relevantno za tebe</span>}</div>
                <div className="mo-card-main">
                  <h3 title={title}>{canUse?<Link to={`/host/demand/${r.id}`}>{title}</Link>:title}</h3>
                  <div className="mo-location"><Icon name="pin" size={16}/><span>{r.location_text || "Lokacija po dogovoru"}</span></div>
                </div>
                <div className="mo-card-facts">
                  <div className="mo-fact"><span className="mo-fact-icon"><Icon name="calendar" size={17}/></span><div><small>TERMIN</small><strong>{canUse?period(r.start_date, r.end_date):month(r.start_month)}</strong></div></div>
                  <div className="mo-fact"><span className="mo-fact-icon"><Icon name="users" size={17}/></span><div><small>BROJ OSOBA</small><strong>{r.people_count ?? "—"} {Number(r.people_count) === 1 ? "osoba" : "osoba"}</strong></div></div>
                </div>
                <div className="mo-card-bottom">
                  <div className="mo-budget"><small>{total!==null ? "PREDVIĐENI UKUPNI BUDŽET" : "PLANIRANI BUDŽET"}</small><strong>{money(total??r.budget_per_person,r.currency)}</strong>{hasBudget && <span>{money(r.budget_per_person,r.currency)} po osobi</span>}</div>
                  <div className="mo-card-actions">{canUse ? <><button className="mo-hide" title="Sakrij ovu potražnju" aria-label="Sakrij ovu potražnju" disabled={Boolean(busyId)} onClick={() => dismiss(r.id)}><Icon name="eyeoff" size={17}/></button><Link className="mo-offer-link" to={`/host/demand/${r.id}`}>{responded ? "Detalji" : "Pošalji ponudu"}<Icon name="arrow" size={17}/></Link></> : !user ? <Link className="mo-offer-link" to="/signup?role=host">Postani domaćin i pošalji ponudu <Icon name="arrow" size={17}/></Link> : <span className="mo-private-note">Nalog domaćina je potreban za ponudu</span>}</div>
                </div>
              </article>;
            })}</div>
            {!loading && !filtered.length && <section className="mo-empty"><Icon name="search" size={28}/><h3>Trenutno nema rezultata</h3><p>{search || type !== "all" || responseFilter !== "all" || dateFilter!=="all" || budgetFilter!=="all" ? "Probaj drugu pretragu ili kategoriju." : "Nove potražnje će se pojaviti ovde čim ih korisnici kreiraju."}</p><button onClick={() => { setSearch(""); setType("all"); setResponseFilter("all");setDateFilter("all");setBudgetFilter("all"); }}>Obriši filtere</button></section>}
            {loading && <div className="mo-loading"><span className="mo-spinner"/> Učitavamo potražnje...</div>}
            {hasMore && !loading && <div className="mo-loadmore"><button onClick={() => load(page + 1, true)}>Učitaj još potražnji <Icon name="arrow" size={16}/></button></div>}
            
          </> : <section className="mo-hidden-section"><div className="mo-hidden-head"><h3>Sakrivene potražnje</h3><p>Vrati zahtev u Marketplace kada poželiš da ga ponovo razmotriš.</p></div>{dismissed.length ? <div className="mo-hidden-list">{dismissed.map((id) => <div key={id} className="mo-hidden-row"><span><Icon name="eyeoff" size={17}/> Sakriven zahtev <small>{id.slice(0, 8)}…</small></span><button disabled={Boolean(busyId)} onClick={() => restore(id)}><Icon name="refresh" size={15}/> Vrati u pregled</button></div>)}</div> : <div className="mo-hidden-empty">Nema sakrivenih potražnji.</div>}</section>}
        </>}
      </div>
    </main>
  </>;
}
