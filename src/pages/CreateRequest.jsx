import React, { useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Mountain, House, Compass, Backpack, Layers, ChevronRight, ChevronLeft, MapPin, CalendarDays, Users, Wallet, Check, ShieldCheck, Sparkles, Snowflake } from "lucide-react";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";
import { demandCategories, demandValidation, displayMoney, groupBudget } from "../utils/marketplaceFlow";
import { skiChoices, skiRequestTitle } from "../utils/skiLessons";
import "./MarketplaceFlow.css";
import "../components/SkiLessonFields.css";

const icons={mountain:Mountain,house:House,compass:Compass,backpack:Backpack,layers:Layers};
const initial={type:"adventure",activity:"",location:"",start:"",end:"",people:"1",budget:"",currency:"RSD",difficulty:"",car:"",notes:"",ski:"",skiDiscipline:"skiing",skiFormat:"",skiAudience:"",skiLevel:"",skiSessions:"",skiDuration:"",skiStay:"",stayPeople:"1",stayBudget:""};
const steps=["Šta tražiš","Termin i budžet","Pregled i objava"];
const formatDay=v=>v?new Intl.DateTimeFormat("sr-Latn-RS",{day:"numeric",month:"short",year:"numeric"}).format(new Date(v+"T12:00:00")):"";
const dateSummary=(a,b)=>a&&b&&a!==b?`${formatDay(a)} – ${formatDay(b)}`:formatDay(a||b)||"Fleksibilno";
export default function CreateRequest(){
  const {user,loading:authLoading}=useAuth();
  const navigate=useNavigate();
  const routerLocation=useLocation();
  const [params]=useSearchParams();
  const loc=(params.get("location")||"").trim().slice(0,200);
  const [form,setForm]=useState(()=>{
    const draft=routerLocation.state?.requestDraft;
    const safe=Object.fromEntries(Object.keys(initial).filter(key=>typeof draft?.[key]==="string").map(key=>[key,draft[key]]));
    return {...initial,location:loc,...(params.get("type")==="ski"?{type:"service",ski:"yes"}:{}),...safe};
  });
  const [step,setStep]=useState(routerLocation.state?.requestDraft?3:1);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const formRef=useRef(null);
  const lock=useRef(false);
  const set=(key,value)=>{setForm(prev=>({...prev,[key]:value}));setError("");};
  const ski=form.ski==="yes"&&form.type==="service";
  const pair=ski&&form.skiStay==="yes";
  const combined=form.type==="mixed";
  const separateStay=pair||combined;
  const activity=ski?skiRequestTitle(form):form.activity;
  const category=demandCategories.find(item=>item.id===form.type)||demandCategories[0];
  const total=groupBudget(form.budget,form.people);
  const navigateStep=(value)=>{setStep(value);setError("");formRef.current?.scrollIntoView?.({behavior:"smooth",block:"start"});};
  async function submit(event){
    event.preventDefault();
    if(lock.current||authLoading)return;
    const message=demandValidation({...form,activity},step)||
      (ski&&[form.skiSessions,form.skiDuration].some(v=>v!==""&&(!Number.isInteger(Number(v))||Number(v)<1||Number(v)>1000))?"Unesi ispravan broj i trajanje časova.":"")||
      (separateStay&&step>=2&&(!Number.isInteger(Number(form.stayPeople))||Number(form.stayPeople)<1||Number(form.stayPeople)>1000||(form.stayBudget!==""&&(!Number.isFinite(Number(form.stayBudget))||Number(form.stayBudget)<0)))?"Unesi ispravan broj gostiju i budžet smeštaja.":"");
    if(message){setError(message);return;}
    if(step<3){navigateStep(step+1);return;}
    if(!user){navigate("/login",{state:{requestLocation:form.location,requestDraft:form}});return;}
    lock.current=true;setSaving(true);setError("");
    try {
      const common={
        p_activity:activity.trim()||null,p_location_text:form.location.trim()||null,
        p_start_date:form.start||null,p_end_date:form.end||null,p_people_count:Number(form.people),
        p_budget_per_person:form.budget===""?null:Number(form.budget),p_currency:form.currency,
        p_has_car:form.car===""?null:form.car==="yes",p_notes:form.notes.trim()||null
      };
      const {data,error:rpcError}=combined?await supabase.rpc("create_marketplace_plan",{p_parts:[{type:"adventure",activity:activity.trim(),people:Number(form.people),budget:common.p_budget_per_person,difficulty:form.difficulty||null,notes:common.p_notes},{type:"accommodation",activity:null,people:Number(form.stayPeople),budget:form.stayBudget===""?null:Number(form.stayBudget),notes:null}],p_location_text:common.p_location_text,p_start_date:common.p_start_date,p_end_date:common.p_end_date,p_currency:common.p_currency,p_has_car:common.p_has_car}):pair?await supabase.rpc("create_ski_trip_demands",{...common,p_stay_people:Number(form.stayPeople),p_stay_budget:form.stayBudget===""?null:Number(form.stayBudget)}):await supabase.rpc("create_manual_outdoor_demand",{...common,p_intent_type:form.type,p_difficulty:["adventure","mixed"].includes(form.type)?form.difficulty||null:null});
      if(rpcError)throw rpcError;
      if(!data?.success||!data?.intent_id)throw Error("Zahtev nije potvrđen. Pokušaj ponovo.");
      if(pair&&!data.stay_intent_id)throw Error("Objava smeštaja nije potvrđena.");
      if(combined&&data.requests?.length!==2)throw Error("Objava obe potražnje nije potvrđena.");
      navigate(separateStay?"/my-requests":`/agent/request/${data.intent_id}`,{replace:true,state:{published:true,hostsNotified:data.hosts_notified}});
    }catch(e){setError(e.message||"Potražnja nije kreirana.");}
    finally{lock.current=false;setSaving(false);}
  }
  return <main className="cr-page mf-create"><div className="cr-wrap">
    <Link className="mf-back" to={user?"/my-requests":"/marketplace"}><ChevronLeft size={17}/> {user?"Moje potražnje":"Marketplace"}</Link>
    <header className="cr-head mf-create-hero"><div><span className="mf-overline"><Sparkles size={15}/> TVOJE ISKUSTVO PO TVOJOJ MERI</span><h1>Ispričaj nam svoj sledeći plan.</h1><p>Ti biraš šta želiš. Domaćini ti šalju konkretne ponude, a odluka je uvek tvoja.</p></div><div className="mf-hero-mark"><Mountain size={66} strokeWidth={1}/></div></header>
    <div className="mf-steps" aria-label="Koraci kreiranja">{steps.map((label,i)=><div key={label} className={step===i+1?"current":step>i+1?"done":""} aria-current={step===i+1?"step":undefined}><span>{step>i+1?<Check size={17}/>:String(i+1).padStart(2,"0")}</span><strong>{label}</strong></div>)}</div>
    <div className="mf-create-grid">
      <form className="cr-panel mf-form" ref={formRef} onSubmit={submit}>
        <span className="mf-kicker">KORAK {step} OD 3</span>
        {step===1&&<>
          <h2>Šta želiš da pronađeš?</h2><p className="mf-muted">Izaberi kategoriju koja najbolje opisuje tvoj plan.</p>
          <div className="cr-categories">{demandCategories.map(c=>{const Icon=icons[c.icon];return <button key={c.id} type="button" className={`cr-choice ${form.type===c.id&&!ski?"active":""}`} aria-pressed={form.type===c.id&&!ski} onClick={()=>{setForm(f=>({...f,type:c.id,ski:"",stayPeople:c.id==="mixed"?f.people:f.stayPeople}));setError("");}}><span className={`cr-choice-icon cr-choice-icon-${c.id}`}><Icon size={23}/></span><strong>{c.title}</strong><small>{c.description}</small>{form.type===c.id&&!ski&&<Check className="mf-choice-check" size={17}/>}</button>;})}<button type="button" className={`cr-choice ${ski?"active":""}`} aria-pressed={ski} onClick={()=>{setForm(f=>({...f,type:"service",ski:"yes",stayPeople:f.people}));setError("");}}><span className="cr-choice-icon" style={{background:"#e1f2ff",color:"#1a638a"}}><Snowflake size={23}/></span><strong>Ski časovi</strong><small>Skijanje, snowboard, škola i instruktori</small>{ski&&<Check className="mf-choice-check" size={17}/>}</button></div>
          {form.type==="mixed"&&<p className="mf-info">Objavićemo zasebne potražnje za avanturu i smeštaj. Prihvataš ponude nezavisno, od istog ili različitih domaćina.</p>}
          {ski?<fieldset className="ski-editor"><legend><Snowflake size={17}/> Časovi po tvojoj meri</legend><div className="ski-grid">
          {[[ "skiDiscipline","discipline","Disciplina"],["skiFormat","format","Vrsta časa"],["skiAudience","audience","Za koga"],["skiLevel","level","Nivo znanja"]].map(([key,choices,label])=><label key={key}>{label}<select value={form[key]} onChange={e=>set(key,e.target.value)}>{key!=="skiDiscipline"&&<option value="">Svejedno</option>}{skiChoices[choices].filter(([id])=>key!=="skiDiscipline"||id!=="both").map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>)}
          <label>Broj časova (opciono)<input type="number" min="1" max="1000" value={form.skiSessions} onChange={e=>set("skiSessions",e.target.value)} placeholder="Npr. 5"/></label><label>Minuta po času (opciono)<input type="number" min="1" max="1000" value={form.skiDuration} onChange={e=>set("skiDuration",e.target.value)} placeholder="Npr. 60"/></label></div>
          <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={pair} onChange={e=>set("skiStay",e.target.checked?"yes":"")}/> Potreban mi je i smeštaj</label>
          {pair&&<p>Objavićemo dve odvojene potražnje. Ski instruktor i izdavalac smeštaja mogu da pošalju ponude nezavisno.</p>}</fieldset>:<>
          <label className="cr-label" htmlFor="cr-activity">{form.type==="accommodation"?"Kakav smeštaj tražiš? (opciono)":"Šta tačno tražiš?"}</label>
          <input id="cr-activity" className="cr-field" maxLength={300} required={form.type!=="accommodation"} value={form.activity} onChange={e=>set("activity",e.target.value)} list={form.type!=="accommodation"?"cr-activity-options":undefined} placeholder={form.type==="rental"?"Npr. dva MTB bicikla":form.type==="service"?"Npr. instruktor skijanja":form.type==="accommodation"?"Npr. brvnara za četiri osobe":"Npr. vođena tura na Staroj planini"}/>{form.type!=="accommodation"&&<datalist id="cr-activity-options"><option value={form.type==="service"?"Instruktor streličarstva":form.type==="rental"?"Streličarska oprema":"Streličarstvo"}/></datalist>}</>}
          <label className="cr-label" htmlFor="cr-location">Gde želiš da ideš?</label><input id="cr-location" className="cr-field" maxLength={300} value={form.location} onChange={e=>set("location",e.target.value)} placeholder="Npr. Kopaonik, Tara ili okolina Niša"/><small className="mf-muted">Ostavi prazno ako je lokacija fleksibilna.</small>
        </>}
        {step===2&&<>
          <h2>Isplaniraj termin i budžet.</h2><p className="mf-muted">Ne moraš znati sve unapred. Možeš ostaviti termin i cenu otvorene.</p>
          <div className="cr-grid"><div><label className="cr-label" htmlFor="cr-start">Od datuma</label><input id="cr-start" className="cr-field" type="date" value={form.start} onChange={e=>set("start",e.target.value)}/></div><div><label className="cr-label" htmlFor="cr-end">Do datuma</label><input id="cr-end" className="cr-field" type="date" min={form.start||undefined} value={form.end} onChange={e=>set("end",e.target.value)}/></div></div>
          <button className="mf-text-button" type="button" onClick={()=>setForm(f=>({...f,start:"",end:""}))}>Nemam fiksan termin</button>
          <label className="cr-label" htmlFor="cr-people">{ski?"Broj polaznika ski časova":"Broj osoba"}</label><div className="mf-stepper"><button aria-label="Smanji broj osoba" type="button" disabled={Number(form.people)<=1} onClick={()=>set("people",String(Math.max(1,Number(form.people||1)-1)))}>−</button><input id="cr-people" type="number" className="cr-field" min="1" max="1000" required value={form.people} onChange={e=>set("people",e.target.value)}/><button aria-label="Povećaj broj osoba" type="button" disabled={Number(form.people)>=1000} onClick={()=>set("people",String(Math.min(1000,Number(form.people||0)+1)))}>+</button></div>
          <div className="cr-grid"><div><label className="cr-label" htmlFor="cr-budget">{combined?"Budžet avanture po osobi":"Budžet po osobi"}</label><input id="cr-budget" className="cr-field" type="number" min="0" step="0.01" value={form.budget} onChange={e=>set("budget",e.target.value)} placeholder="Po dogovoru"/></div><div><label className="cr-label" htmlFor="cr-currency">Valuta</label><select id="cr-currency" className="cr-field" value={form.currency} onChange={e=>set("currency",e.target.value)}><option value="RSD">RSD</option><option value="EUR">EUR</option>{form.currency==="USD"&&<option value="USD">USD</option>}</select></div></div>
          <div className="mf-total"><div><small>Okvirni budžet cele grupe</small><strong>{displayMoney(total,form.currency)}</strong></div><Wallet size={23}/></div>
          {separateStay&&<fieldset className="ski-editor"><legend><House size={17}/> Smeštaj</legend><p>Za istu lokaciju i period, ali sa posebnim budžetom i brojem gostiju.</p><div className="ski-grid"><label>Broj gostiju<input type="number" min="1" max="1000" required value={form.stayPeople} onChange={e=>set("stayPeople",e.target.value)}/></label><label>Budžet smeštaja po osobi ({form.currency})<input type="number" min="0" step="0.01" value={form.stayBudget} onChange={e=>set("stayBudget",e.target.value)} placeholder="Po dogovoru"/></label></div></fieldset>}
          {["adventure","mixed"].includes(form.type)&&<><label className="cr-label" htmlFor="cr-difficulty">Nivo težine</label><select id="cr-difficulty" className="cr-field" value={form.difficulty} onChange={e=>set("difficulty",e.target.value)}><option value="">Nije važno</option><option value="easy">Lako</option><option value="medium">Srednje</option><option value="hard">Zahtevno</option>{form.difficulty==="moderate"&&<option value="moderate">Srednje (raniji izbor)</option>}</select></>}
          <label className="cr-label" htmlFor="cr-car">Imaš sopstveni prevoz?</label><select id="cr-car" className="cr-field" value={form.car} onChange={e=>set("car",e.target.value)}><option value="">Nije navedeno</option><option value="yes">Da</option><option value="no">Ne</option></select>
        </>}
        {step===3&&<>
          <h2>Još samo završni detalji.</h2><p className="mf-muted">Proveri sažetak i dopuni informacije koje su važne za ponudu.</p>
          <div className="mf-review"><strong>{activity||category.title}</strong><span>{category.title} · {form.location||"Lokacija po dogovoru"}</span><div><CalendarDays size={17}/>{dateSummary(form.start,form.end)}</div><div><Users size={17}/>{form.people} osoba</div><div><Wallet size={17}/>{displayMoney(form.budget,form.currency)} po osobi · {displayMoney(total,form.currency)} ukupno</div></div>
          {separateStay&&<div className="mf-review"><strong>Druga potražnja: Smeštaj</strong><span>{form.location||"Lokacija po dogovoru"} · {dateSummary(form.start,form.end)}</span><div><Users size={17}/>{form.stayPeople} gostiju</div><div><Wallet size={17}/>{displayMoney(form.stayBudget,form.currency)} po osobi</div></div>}
          <label className="cr-label" htmlFor="cr-notes">Dodatni detalji (opciono)</label><textarea id="cr-notes" className="cr-field" rows={5} maxLength={5000} value={form.notes} onChange={e=>set("notes",e.target.value)} placeholder="Šta ti je važno? Npr. početnici smo, potrebna nam je oprema..."/>
          <small className="mf-muted">{form.notes.length}/5000</small>
          <div className="mf-privacy"><ShieldCheck size={22}/><div><strong>Tvoja privatnost je zaštićena</strong><p>Prijavljeni domaćini vide ime i avatar. Gosti vide samo anonimni sažetak. Ne unosi telefon, mejl ili druge privatne podatke u tekst potražnje.</p></div></div>
          {!user&&!authLoading&&<p className="mf-info">Za objavu se prijavi. Tvoj unos ostaje u toku prijave mejlom.</p>}
        </>}
        {error&&<div className="cr-error" role="alert">{error}</div>}
        <div className="cr-actions"><button className="mf-secondary" type="button" disabled={saving} onClick={()=>step===1?navigate(user?"/my-requests":"/marketplace"):navigateStep(step-1)}><ChevronLeft size={17}/> {step===1?"Odustani":"Nazad"}</button><button className="cr-submit" type="submit" disabled={saving||authLoading}>{saving?"Objavljivanje…":step<3?"Nastavi":user?(separateStay?"Objavi 2 potražnje":"Objavi potražnju"):"Prijavi se i objavi"}<ChevronRight size={18}/></button></div>
      </form>
      <aside className="mf-preview"><span className="mf-kicker">PREGLED TVOG PLANA</span><h3>{activity||category.title}</h3><div className="mf-preview-type"><Sparkles size={15}/>{ski?"Ski časovi":category.title}{pair?" + smeštaj":""}</div><div className="mf-preview-fact"><MapPin size={18}/><div><small>Destinacija</small><strong>{form.location||"Po dogovoru"}</strong></div></div><div className="mf-preview-fact"><CalendarDays size={18}/><div><small>Termin</small><strong>{dateSummary(form.start,form.end)}</strong></div></div><div className="mf-preview-fact"><Users size={18}/><div><small>Broj osoba</small><strong>{form.people||"—"}</strong></div></div><div className="mf-preview-budget"><small>Okvirni ukupni budžet</small><strong>{displayMoney(total,form.currency)}</strong><span>{displayMoney(form.budget,form.currency)} po osobi</span></div><div className="mf-next"><strong>Šta se događa zatim?</strong><p>Potražnja se pojavljuje na Marketplace-u. Relevantni domaćini dobijaju obaveštenje, a pristigle ponude porediš na jednom mestu.</p></div><Link to="/agent">Radije koristiš AI agenta? <ChevronRight size={15}/></Link></aside>
    </div>
  </div></main>;
}
