import "./MarketplaceRedesign.css";
import { Localized } from "../i18n";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";
import DemandArtwork from "./DemandArtwork";

const PAGE_SIZE = 18;
const TYPES = { all: "Sve", adventure: "Avanture", accommodation: "Smeštaj", mixed: "Kombinovano" };
const TYPE_LABELS = { adventure: "Avantura", accommodation: "Smeštaj", mixed: "Kombinovano" };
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
  const [items, setItems] = useState([]);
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

  const load = useCallback(async (nextPage = 0, append = false) => {
    if (!user?.id || !isHost) { setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const [market, hidden] = await Promise.all([
        supabase.rpc("get_marketplace_demands", { p_limit: PAGE_SIZE, p_offset: nextPage * PAGE_SIZE }),
        supabase.rpc("get_my_dismissed_demands"),
      ]);
      if (market.error) throw market.error;
      if (hidden.error) throw hidden.error;
      const rawRows = market.data || [];
      // Only use identities returned by the existing authorized demand APIs.
      const rows = await Promise.all(rawRows.map(async (row) => {
        let detail = row;
        if (!row.user_id && !row.requester_id) {
          const result = await supabase.rpc("get_host_adventure_demand", { p_intent_id: row.id });
          if (!result.error && result.data) detail = result.data;
        }
        const requesterId = detail.user_id || detail.requester_id;
        let requester = null;
        if (requesterId) {
          const result = await supabase.from("profiles").select("id,full_name,username,avatar_url").eq("id", requesterId).maybeSingle();
          if (!result.error) requester = result.data;
        }
        return {...row, requester, requestDescription: detail.description || detail.notes || row.description || ""};
      }));
      setItems((old) => append ? [...old, ...rows.filter((r) => !old.some((x) => x.id === r.id))] : rows);
      setDismissed((hidden.data || []).map((x) => x.intent_id));
      setHasMore(rows.length === PAGE_SIZE);
      setPage(nextPage);
    } catch (e) {
      setError(e.message || "Nije moguće učitati potražnje.");
    } finally { setLoading(false); }
  }, [user?.id, isHost]);

  useEffect(() => { if (!authLoading) load(0); }, [authLoading, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("sr");
    return items.filter((r) => (type === "all" || r.intent_type === type) &&
      (responseFilter === "all" || Boolean(r.already_responded) === (responseFilter === "responded")) &&
      (!q || [r.activity, r.location_text, r.requestDescription, TYPE_LABELS[r.intent_type]].some((v) => String(v || "").toLocaleLowerCase("sr").includes(q))))
      .sort((a, b) => sort === "oldest" ? new Date(a.created_at) - new Date(b.created_at) :
        sort === "budget" ? String(a.currency || "RSD").localeCompare(String(b.currency || "RSD")) || Number(b.budget_per_person ?? -1) - Number(a.budget_per_person ?? -1) :
        new Date(b.created_at) - new Date(a.created_at));
  }, [items, type, search, sort, responseFilter]);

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

  const canUse = Boolean(user && isHost);
  return <>
<main className="mo-marketplace">
      <div className="mo-shell">
        <div className="mo-topline"><Link to={canUse ? "/dashboard" : "/"}>{canUse ? "← Kontrolna tabla" : "← Početna"}</Link><span><span className="mo-live-dot"/> MEETOUTDOORS MARKETPLACE</span></div>
        <header className="mo-hero">
          <div className="mo-hero-copy"><span className="mo-eyebrow"><Icon name="spark" size={14}/> MEETOUTDOORS / MARKETPLACE</span>
            <h1>{canUse ? <>Ljudi traže.<br/><em>Ti kreiraš iskustvo.</em></> : <>Tvoja ideja.<br/><em>Njihova ponuda.</em></>}</h1>
            <p>{canUse ? "Pronađi putnike koji već znaju šta žele. Pregledaj potražnje, pošalji ponudu i pretvori interesovanje u novu rezervaciju." : "Reci nam kakvu avanturu ili smeštaj tražiš, a lokalni domaćini mogu da ti pošalju ponude."}</p>
            <div className="mo-hero-actions">{canUse ? <><button onClick={() => document.getElementById("mo-market-results")?.scrollIntoView({ behavior: "smooth" })}>Istraži potražnje <Icon name="arrow" size={17}/></button><Link to="/dashboard">Moja kontrolna tabla <Icon name="arrow" size={15}/></Link></> : <><Link className="mo-hero-primary" to={user?"/create-request":"/login"}>{user?"Objavi potražnju":"Prijavi se"} <Icon name="arrow" size={17}/></Link>{user&&<Link to="/my-requests">Moje potražnje →</Link>}</>}</div>
          </div>
          <div className="mo-hero-art" aria-hidden="true"><div className="mo-art-orbit"/><div className="mo-art-sun"/><div className="mo-ridge mo-ridge-back"/><div className="mo-ridge mo-ridge-mid"/><div className="mo-ridge mo-ridge-front"/><div className="mo-art-coordinate">EXPLORE · CONNECT · EXPERIENCE</div></div>
        </header>
        {canUse && <div className="mo-overview"><div><span className="mo-overview-icon"><Icon name="mountain" size={19}/></span><div><small>UČITANE POTRAŽNJE</small><strong>{items.length}<em>{hasMore ? "+" : ""}</em></strong></div></div><div><span className="mo-overview-icon"><Icon name="check" size={19}/></span><div><small>ODGOVORENO U LISTI</small><strong>{items.filter((r) => r.already_responded).length}</strong></div></div><div><span className="mo-overview-icon"><Icon name="eyeoff" size={19}/></span><div><small>SAKRIVENI ZAHTEVI</small><strong>{dismissed.length}</strong></div></div><div className="mo-overview-note"><span className="mo-live-dot"/> Novi zahtevi stižu direktno od korisnika <Icon name="arrow" size={17}/></div></div>}
        {authLoading ? <div className="mo-loading" role="status">Učitavanje naloga…</div> : !canUse ? <section className="mo-empty"><Icon name="mountain" size={30}/><h2>Pronađi ponudu po svojoj meri</h2><p>Pregled svih potražnji dostupan je domaćinima. Kao putnik možeš da objaviš svoju potražnju i pratiš primljene ponude.</p><Link to={user ? "/create-request" : "/login"}>{user ? "Kreiraj potražnju" : "Prijavi se"} <Icon name="arrow" size={16}/></Link></section> : <>
          <section className="mo-toolbar" id="mo-market-results"><div className="mo-toolbar-heading"><div><span className="mo-kicker">AKTUELNA POTRAŽNJA</span><h2>Aktuelne potražnje<span className="mo-heading-dot">.</span></h2></div><button className="mo-refresh" onClick={() => load(0)} disabled={loading} title="Osveži"><Icon name="refresh" size={17}/> <Localized text="Osveži" /></button></div>
            <div className="mo-controls"><div className="mo-search"><Icon name="search" size={19}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pretraži aktivnost, opis ili lokaciju…" aria-label="Pretraga učitanih potražnji"/></div><div className="mo-select-wrap"><Icon name="sliders" size={16}/><select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortiranje"><option value="newest">Najnovije</option><option value="oldest">Najstarije</option><option value="budget">Budžet (po valuti)</option></select></div></div>
            <div className="mo-filterbar"><div className="mo-tabs">{Object.entries(TYPES).map(([key, label]) => <button key={key} className={type === key ? "active" : ""} aria-pressed={type===key} onClick={() => setType(key)}>{label}</button>)}</div><div className="mo-view-switch"><button className={view === "active" ? "selected" : ""} aria-pressed={view==="active"} onClick={() => setView("active")}>Aktivno</button><button className={view === "hidden" ? "selected" : ""} aria-pressed={view==="hidden"} onClick={() => setView("hidden")}>Sakriveno <span>{dismissed.length}</span></button></div></div>
            {view === "active" && <div className="mo-response-filter" aria-label="Status ponude">{[["all","Sve potražnje"],["waiting","Čekaju ponudu"],["responded","Odgovoreno"]].map(([key,label])=><button key={key} aria-pressed={responseFilter===key} onClick={()=>setResponseFilter(key)}>{label}</button>)}</div>}
          </section>
          {error && <div className="mo-error" role="alert">{error} <button onClick={() => load(0)}><Localized text="Pokušaj ponovo" /></button></div>}
          {view === "active" ? <>
            <div className="mo-results-meta"><span>{loading && !items.length ? "Učitavamo..." : `${filtered.length} prikazanih potražnji`}</span><span>Budžet je prikazan po osobi, kada je naveden</span></div>
            <div className="mo-cards">{filtered.map((r) => {
              const kind = r.intent_type || "adventure";
              const responded = Boolean(r.already_responded);
              const title = r.activity || (kind === "accommodation" ? "Potraga za smeštajem" : kind === "mixed" ? "Kompletan outdoor doživljaj" : "Outdoor avantura");
              const hasBudget = r.budget_per_person !== null && r.budget_per_person !== undefined;
              return <article className={`mo-card mo-card--${kind} ${responded ? "mo-card--responded" : ""}`} key={r.id}>
                <div className="mo-requester">
                  <span className="mo-requester-avatar">{r.requester?.avatar_url ? <img src={r.requester.avatar_url} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }}/> : null}<span>{(r.requester?.full_name || r.requester?.username || "?").slice(0,1).toUpperCase()}</span></span>
                  <div><strong>{r.requester?.full_name || r.requester?.username || "MeetOutdoors korisnik"}</strong><small>{r.created_at ? new Date(r.created_at).toLocaleDateString("sr-Latn-RS") : "Objavljena potražnja"}</small></div>
                </div>
                <DemandArtwork demand={r} className="mo-card-photo" />
                <div className="mo-card-top">
                  <span className={`mo-type mo-type-${kind}`}><Icon name={kind === "accommodation" ? "house" : kind === "mixed" ? "spark" : "mountain"} size={14}/>{TYPE_LABELS[kind] || "Avantura"}</span>
                  <span className={responded ? "mo-replied" : "mo-open"}>{responded ? <Icon name="check" size={13}/> : <i/>}{responded ? "Ponuda poslata" : "Prima ponude"}</span>
                </div>
                <div className="mo-card-main">
                  <h3 title={title}><Link to={`/host/demand/${r.id}`}>{title}</Link></h3>
                  <div className="mo-location"><Icon name="pin" size={16}/><span>{r.location_text || "Lokacija po dogovoru"}</span></div>
                </div>
                {r.requestDescription && <p className="mo-request-description">{r.requestDescription}</p>}
                <div className="mo-card-facts">
                  <div className="mo-fact"><span className="mo-fact-icon"><Icon name="calendar" size={17}/></span><div><small>TERMIN</small><strong>{period(r.start_date, r.end_date)}</strong></div></div>
                  <div className="mo-fact"><span className="mo-fact-icon"><Icon name="users" size={17}/></span><div><small>BROJ OSOBA</small><strong>{r.people_count ?? "—"} {Number(r.people_count) === 1 ? "osoba" : "osoba"}</strong></div></div>
                </div>
                <div className="mo-card-bottom">
                  <div className="mo-budget"><small>{hasBudget ? "BUDŽET PO OSOBI" : "PLANIRANI BUDŽET"}</small><strong>{money(r.budget_per_person, r.currency)}</strong></div>
                  <div className="mo-card-actions"><button className="mo-hide" title="Sakrij ovu potražnju" aria-label="Sakrij ovu potražnju" disabled={Boolean(busyId)} onClick={() => dismiss(r.id)}><Icon name="eyeoff" size={17}/></button><Link className="mo-offer-link" to={`/host/demand/${r.id}`}>{responded ? "Detalji" : "Pošalji ponudu"}<Icon name="arrow" size={17}/></Link></div>
                </div>
              </article>;
            })}</div>
            {!loading && !filtered.length && <section className="mo-empty"><Icon name="search" size={28}/><h3>Trenutno nema rezultata</h3><p>{search || type !== "all" || responseFilter !== "all" ? "Probaj drugu pretragu ili kategoriju." : "Nove potražnje će se pojaviti ovde čim ih korisnici kreiraju."}</p><button onClick={() => { setSearch(""); setType("all"); setResponseFilter("all"); }}>Obriši filtere</button></section>}
            {loading && <div className="mo-loading"><span className="mo-spinner"/> Učitavamo potražnje...</div>}
            {hasMore && !loading && <div className="mo-loadmore"><button onClick={() => load(page + 1, true)}>Učitaj još potražnji <Icon name="arrow" size={16}/></button></div>}
            
          </> : <section className="mo-hidden-section"><div className="mo-hidden-head"><h3>Sakrivene potražnje</h3><p>Vrati zahtev u Marketplace kada poželiš da ga ponovo razmotriš.</p></div>{dismissed.length ? <div className="mo-hidden-list">{dismissed.map((id) => <div key={id} className="mo-hidden-row"><span><Icon name="eyeoff" size={17}/> Sakriven zahtev <small>{id.slice(0, 8)}…</small></span><button disabled={Boolean(busyId)} onClick={() => restore(id)}><Icon name="refresh" size={15}/> Vrati u pregled</button></div>)}</div> : <div className="mo-hidden-empty">Nema sakrivenih potražnji.</div>}</section>}
        </>}
      </div>
    </main>
  </>;
}
