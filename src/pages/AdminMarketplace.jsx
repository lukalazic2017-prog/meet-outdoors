import React,{useEffect,useRef,useState} from "react";
import {Link,Navigate} from "react-router-dom";
import {ArrowLeft,ArrowRight,RefreshCw,Search,Inbox,Send,Handshake,CheckCircle2,Clock,AlertTriangle,X,MapPin,CalendarDays,Users,Wallet} from "lucide-react";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import {demandCategories,displayMoney,groupBudget} from "../utils/marketplaceFlow";
import {outcomeLabels,reportLabel} from "../components/MarketplaceOutcome";
import "./AdminMarketplace.css";

const pageSize=30;
const stages={no_offers:"Bez ponuda",receiving:"Prima ponude",no_pending:"Nema aktivnih ponuda",awaiting:"Čeka potvrdu obe strane",one_report:"Čeka jednu potvrdu",realized:"Realizovano",not_realized:"Nije realizovano",conflict:"Neslaganje u ishodu",closed:"Zatvoreno"};
const offerLabels={pending:"Na čekanju",accepted:"Prihvaćena",rejected:"Odbijena",withdrawn:"Povučena"};
const category=v=>demandCategories.find(c=>c.id===v)?.title||"Potražnja";
const displayDate=v=>v?new Intl.DateTimeFormat("sr-Latn-RS",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Belgrade"}).format(new Date(v)):"—";
const displayDay=v=>v?new Intl.DateTimeFormat("sr-Latn-RS",{dateStyle:"medium",timeZone:"Europe/Belgrade"}).format(new Date(v+"T12:00:00")):"Fleksibilno";
const term=d=>d.start_date&&d.end_date&&d.start_date!==d.end_date?`${displayDay(d.start_date)} – ${displayDay(d.end_date)}`:displayDay(d.start_date||d.end_date);
const name=p=>p?.full_name||p?.username||"Nepoznat profil";
function Person({person,kind}){
  const link=person?.username?`/${kind==="host"||person.role==="host"?"h":"u"}/${encodeURIComponent(person.username)}`:null;
  const body=<><span className="amAvatar">{name(person).split(/\s+/).slice(0,2).map(w=>w[0]).join("").toUpperCase()}{person?.avatar_url&&<img src={person.avatar_url} alt="" onError={e=>{e.currentTarget.style.display="none";}}/>}</span><span><strong>{name(person)}</strong>{person?.username&&<small>@{person.username}</small>}</span></>;
  return link?<Link to={link} className="amPerson">{body}</Link>:<div className="amPerson">{body}</div>;
}
const Stage=({stage})=><span className={`amBadge ${stage}`}>{stages[stage]||stage||"—"}</span>;
const metrics=[
 {key:"total",label:"Sve potražnje",icon:Inbox,filter:"all"},
 {key:"no_offers",label:"Bez ijedne ponude",icon:AlertTriangle,filter:"no_offers"},
 {key:"receiving",label:"Prima ponude",icon:Send,filter:"receiving"},
 {key:"awaiting",label:"Čeka potvrdu ishoda",icon:Handshake,filter:"awaiting"},
 {key:"realized",label:"Realizovano",icon:CheckCircle2,filter:"realized"},
 {key:"not_realized",label:"Nije realizovano",icon:X,filter:"not_realized"}
];
function Detail({detail,onClose,error,loading,onRedispatched}){
  const [dispatching,setDispatching]=useState(false),[dispatchResult,setDispatchResult]=useState(null),[dispatchError,setDispatchError]=useState("");
  async function redispatch(){
    if(dispatching||!detail?.id)return;
    setDispatching(true);setDispatchError("");setDispatchResult(null);
    try{
      const {data,error}=await supabase.rpc("admin_marketplace_redispatch",{p_intent_id:detail.id});
      if(error||!data||!Number.isInteger(data.eligible_hosts)||!Number.isInteger(data.new_notifications))throw Error("Provera nije potvrđena. Pokušaj ponovo.");
      setDispatchResult(data);onRedispatched();
    }catch(e){setDispatchError(e.message||"Provera nije uspela.");}finally{setDispatching(false);}
  }
  if(loading)return <section className="amDetail" role="status">Učitavamo detalje…</section>;
  if(error)return <section className="amDetail" role="alert">{error}<button type="button" onClick={onClose}>Zatvori</button></section>;
  if(!detail)return null;
  return <section className="amDetail" aria-label="Detalji potražnje">
   <header className="amDetailHead"><div><span className="amKicker">DETALJI POTRAŽNJE · {category(detail.intent_type)}</span><h2>{detail.activity||category(detail.intent_type)}</h2><p>Objavljeno {displayDate(detail.created_at)} · Verzija {detail.revision}</p></div><button type="button" className="amIconButton" aria-label="Zatvori detalje" onClick={onClose}><X size={21}/></button></header>
   <div className="amDetailFacts"><div><small>Autor potražnje</small><Person person={detail.requester}/></div><div><small>Lokacija</small><strong>{detail.location_text||"Po dogovoru"}</strong></div><div><small>Termin</small><strong>{term(detail)}</strong></div><div><small>Broj osoba</small><strong>{detail.people_count}</strong></div><div><small>Budžet grupe</small><strong>{displayMoney(groupBudget(detail.budget_per_person,detail.people_count),detail.currency)}</strong><small>{displayMoney(detail.budget_per_person,detail.currency)} po osobi</small></div><div><small>Domaćini sa evidentiranim obaveštenjem</small><strong>{detail.notified_hosts}</strong><small>Ne predstavlja potvrdu isporuke</small></div></div>
   {detail.status==="open"&&<div className="amDispatch"><div><strong>Aktiviraj odgovarajuće domaćine</strong><p>Proverava aktivne ponude i lokaciju. Novi relevantni domaćini dobijaju obaveštenje; već obavešteni ne dobijaju duplikat.</p></div><button type="button" className="amOpen" disabled={dispatching} onClick={redispatch}><RefreshCw size={16}/>{dispatching?"Provera…":"Proveri i obavesti"}</button>{dispatchResult&&<div className="amDispatchResult" role="status">{dispatchResult.eligible_hosts===0?"Trenutno nema odgovarajućih domaćina. Potražnja ostaje otvorena za buduće ponude.":`Relevantnih domaćina: ${dispatchResult.eligible_hosts}. Novih obaveštenja: ${dispatchResult.new_notifications}.`}</div>}{dispatchError&&<div className="amDispatchResult" role="alert">{dispatchError}</div>}</div>}
   {(detail.notes||detail.difficulty||detail.has_car!=null)&&<div className="amNotes"><strong>Dodatni detalji</strong>{detail.notes&&<p>{detail.notes}</p>}{detail.difficulty&&<small>Nivo težine: {detail.difficulty} · </small>}{detail.has_car!=null&&<small>Sopstveni prevoz: {detail.has_car?"Da":"Ne"}</small>}</div>}
   <div className="amOffersHead"><h3>Poslate ponude ({detail.offers?.length||0})</h3><span>Jedan zapis po domaćinu</span></div>
   {!detail.offers?.length?<div className="amEmpty"><Inbox size={28}/><strong>Nijedan domaćin još nije poslao ponudu.</strong><p>Ovo je prilika za direktno aktiviranje domaćina.</p></div>:detail.offers.map(o=><article className={`amOffer ${o.status}`} key={o.id}><div className="amOfferHead"><Person person={o.host} kind="host"/><span className={`amBadge ${o.status}`}>{offerLabels[o.status]||o.status}</span></div><div className="amOfferMeta"><span>Poslato {displayDate(o.created_at)}</span><span>Poslednja izmena {displayDate(o.updated_at)}</span>{o.accepted_at&&<span>Prihvaćeno {displayDate(o.accepted_at)}</span>}</div><p className="amOfferMessage">{o.message||"Bez dodatnog opisa."}</p><div className="amOfferPrice"><div><small>Po osobi</small><strong>{displayMoney(o.proposed_price,o.currency)}</strong></div><div><small>{Number(o.intent_revision)===Number(detail.revision)?"Okvirno ukupno":"Procena za sadašnji broj osoba"}</small><strong>{displayMoney(groupBudget(o.proposed_price,detail.people_count),o.currency)}</strong></div><div><small>Vrsta ponude</small><strong>{o.listing_title||"Ručna ponuda"}</strong></div></div>{o.outcome&&<div className="amOutcome"><Stage stage={o.outcome.status}/><strong>{outcomeLabels[o.outcome.status]}</strong>{o.outcome.booking_id?<p>Izvor: rezervacija · {({pending:"Na čekanju",approved:"Potvrđena",confirmed:"Potvrđena",completed:"Realizovana",cancelled:"Otkazana",rejected:"Odbijena",expired:"Istekla",not_completed:"Nerealizovana"})[o.outcome.booking_status]||o.outcome.booking_status} · ID: {o.outcome.booking_id}</p>:<div><span>Korisnik: <b>{reportLabel(o.outcome.user_outcome)}</b>{o.outcome.user_reported_at&&<small>{displayDate(o.outcome.user_reported_at)}</small>}</span><span>Domaćin: <b>{reportLabel(o.outcome.host_outcome)}</b>{o.outcome.host_reported_at&&<small>{displayDate(o.outcome.host_reported_at)}</small>}</span></div>}</div>}</article>)}
  </section>;
}
export default function AdminMarketplace(){
  const {isAdmin,loading:authLoading}=useAuth();
  const [draft,setDraft]=useState(""),[query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[type,setType]=useState("all"),[page,setPage]=useState(0),[version,setVersion]=useState(0);
  const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const [selected,setSelected]=useState(null),[detail,setDetail]=useState(null),[detailError,setDetailError]=useState(""),[detailLoading,setDetailLoading]=useState(false);
  const detailRef=useRef(null);
  useEffect(()=>{
    if(!isAdmin)return;let active=true;setLoading(true);setError("");
    supabase.rpc("admin_marketplace_list",{p_query:query,p_stage:filter,p_type:type,p_limit:pageSize,p_offset:page*pageSize}).then(({data,error})=>{if(!active)return;if(error||!data){setError("Pregled trenutno nije dostupan. Pokušaj ponovo.");}else setData(data);}).catch(()=>{if(active)setError("Pregled trenutno nije dostupan.");}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[isAdmin,query,filter,type,page,version]);
  useEffect(()=>{
    if(!isAdmin||!selected)return;let active=true;setDetailLoading(true);setDetailError("");setDetail(null);
    supabase.rpc("admin_marketplace_detail",{p_intent_id:selected}).then(({data,error})=>{if(!active)return;if(error||!data)setDetailError("Detalji potražnje trenutno nisu dostupni.");else setDetail(data);}).catch(()=>{if(active)setDetailError("Detalji potražnje trenutno nisu dostupni.");}).finally(()=>{if(active)setDetailLoading(false);});
    return()=>{active=false;};
  },[isAdmin,selected,version]);
  const chooseFilter=v=>{setPage(0);setFilter(v);setSelected(null);};
  const show=id=>{setSelected(id);if(detailRef.current)detailRef.current.scrollIntoView?.({behavior:"smooth",block:"start"});};
  if(authLoading)return <main className="amPage" role="status">Provera administratorskog pristupa…</main>;
  if(!isAdmin)return <Navigate to="/admin-login" replace/>;
  const summary=data?.summary||{},items=data?.items||[],total=data?.filtered_total||0;
  return <main className="amPage"><div className="amWrap">
   <Link className="amBack" to="/admin/explore"><ArrowLeft size={17}/> Kontrolni centar</Link>
   <header className="amHero"><div><span className="amKicker">MEETOUTDOORS / MARKETPLACE CONTROL</span><h1>Prati svaku potražnju.</h1><p>Od prvog zahteva do potvrde realizacije — ko traži, ko nudi i gde dogovor zastaje.</p></div><button type="button" className="amRefresh" onClick={()=>setVersion(v=>v+1)} disabled={loading}><RefreshCw size={18}/> Osveži podatke</button></header>
   <div className="amMetrics">{metrics.map(({key,label,icon:Icon,filter:target})=><button type="button" className={`amMetric ${filter===target?"selected":""} ${key}`} key={key} aria-pressed={filter===target} onClick={()=>chooseFilter(target)}><Icon size={21}/><small>{label}</small><strong>{data?summary[key]??0:"—"}</strong></button>)}</div>
   <div className="amActivity"><div><Send size={18}/><strong>{summary.offers??"—"}</strong><span>evidentiranih ponuda</span></div><div><Users size={18}/><strong>{summary.hosts_sent??"—"}</strong><span>domaćina poslalo ponudu</span></div><div><Clock size={18}/><strong>{summary.offers_last_7d??"—"}</strong><span>novih zapisa ponuda u 7 dana</span></div><div><Handshake size={18}/><strong>{summary.matched??"—"}</strong><span>izabranih ponuda</span></div></div>
   <aside className="amHint"><AlertTriangle size={19}/><div><strong>Prihvaćeno nije isto što i realizovano.</strong><p>Povezane rezervacije koriste svoj status realizacije; ostali dogovori koriste potvrde obe strane. Ovaj pregled nije dokaz uplate.</p></div></aside>
   <section className="amList"><header><div><h2>Pregled potražnji</h2><p>{loading?"Učitavanje…":`${total} rezultata`}</p></div><form onSubmit={e=>{e.preventDefault();setQuery(draft);setPage(0);setSelected(null);}} className="amSearch"><label htmlFor="am-query" className="amSr">Pretraži zahteve i domaćine</label><input id="am-query" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Aktivnost, lokacija, ime…"/><button aria-label="Pretraži" type="submit"><Search size={19}/></button></form></header>
    <div className="amFilters"><label>Status<select value={filter} onChange={e=>chooseFilter(e.target.value)}><option value="all">Svi statusi</option>{Object.entries(stages).map(([k,v])=><option value={k} key={k}>{k==="awaiting"?"Čeka potvrdu ishoda":v}</option>)}</select></label><label>Kategorija<select value={type} onChange={e=>{setType(e.target.value);setPage(0);setSelected(null);}}><option value="all">Sve kategorije</option>{demandCategories.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label></div>
    {error?<div className="amEmpty" role="alert">{error}<button type="button" onClick={()=>setVersion(v=>v+1)}>Pokušaj ponovo</button></div>:loading?<div className="amEmpty" role="status">Učitavanje potražnji…</div>:items.length===0?<div className="amEmpty"><Inbox size={31}/><strong>Nema potražnji u ovom prikazu.</strong><button onClick={()=>{chooseFilter("all");setType("all");setDraft("");setQuery("");}} type="button">Prikaži sve</button></div>:<div className="amRows">{items.map(d=><article key={d.id} className={`amRow ${selected===d.id?"selected":""}`}>
      <div className="amRowTitle"><span className="amKicker">{category(d.intent_type)}</span><h3>{d.activity||category(d.intent_type)}</h3><div className="amFacts"><span><MapPin size={14}/>{d.location_text||"Po dogovoru"}</span><span><CalendarDays size={14}/>{term(d)}</span><span><Users size={14}/>{d.people_count}</span><span><Wallet size={14}/>{displayMoney(groupBudget(d.budget_per_person,d.people_count),d.currency)}</span></div><Person person={d.requester}/></div>
      <div className="amRowStats"><Stage stage={d.stage}/><strong>{d.offers_count} ponuda</strong><span>{d.pending_count} na čekanju</span><small>Objavljeno: {displayDate(d.created_at)}</small>{d.last_offer_at&&<small>Poslednja aktivnost ponude: {displayDate(d.last_offer_at)}</small>}</div><button type="button" className="amOpen" onClick={()=>show(d.id)}>Detalji <ArrowRight size={16}/></button>
    </article>)}</div>}
    {total>pageSize&&<nav className="amPagination" aria-label="Stranice potražnji"><button type="button" disabled={page===0||loading} onClick={()=>{setPage(p=>p-1);setSelected(null);}}>Prethodna</button><span>{page+1} / {Math.ceil(total/pageSize)}</span><button type="button" disabled={(page+1)*pageSize>=total||loading} onClick={()=>{setPage(p=>p+1);setSelected(null);}}>Sledeća</button></nav>}
   </section>
   <div ref={detailRef} className="amDetailAnchor">{selected&&<Detail key={selected} detail={detail} error={detailError} loading={detailLoading} onClose={()=>setSelected(null)} onRedispatched={()=>setVersion(v=>v+1)}/>}</div>
   <footer className="amDisclaimer">Prikazane su postojeće potražnje i poslednje stanje ponude svakog domaćina. Trajno obrisani zahtevi nisu sačuvani u ovom pregledu.</footer>
  </div></main>;
}
