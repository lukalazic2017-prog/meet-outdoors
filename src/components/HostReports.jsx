import {useEffect,useRef,useState} from "react";
import {Link} from "react-router-dom";
import {Flag,X,ShieldAlert} from "lucide-react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
import "./HostReports.css";

const reasons={fraud:"Prevara ili pokušaj prevare",unsafe:"Ugrožavanje bezbednosti",unlicensed:"Neispunjavanje uslova, dozvole ili licence",misleading:"Lažna ili obmanjujuća ponuda",harassment:"Neprimereno ponašanje ili uznemiravanje",other:"Drugo"};
const statuses={new:"Nova",reviewing:"U obradi",resolved:"Rešena",dismissed:"Odbačena"};
const explain=e=>e?.message||"Došlo je do greške. Pokušaj ponovo.";

export function HostReportButton({hostId,hostName,currentUserId}){
 const ref=useRef(null),[open,setOpen]=useState(false),[reason,setReason]=useState(""),[description,setDescription]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(false);
 useEffect(()=>{if(open&&!ref.current?.open)ref.current?.showModal();},[open]);
 function show(){setReason("");setDescription("");setError("");setSuccess(false);setOpen(true);}
 function close(){if(busy)return;ref.current?.close();setOpen(false);}
 async function submit(e){
  e.preventDefault();if(busy)return;
  if(description.trim().length<10){setError("Opiši problem sa najmanje 10 znakova.");return;}
  setBusy(true);setError("");
  try{const {error:rpcError}=await supabase.rpc("submit_host_report",{p_host_id:hostId,p_reason:reason,p_description:description.trim()});if(rpcError)throw rpcError;setSuccess(true);}
  catch(e){setError(explain(e));}finally{setBusy(false);}
 }
 return <><button type="button" className="moReportTrigger" onClick={show}><Flag size={15}/><Localized text="Prijavi domaćina"/></button>
 {open&&<dialog ref={ref} className="moReportDialog" aria-labelledby="mo-report-title" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===ref.current)close();}}>
  <div className="moReportContent">
   <header><span className="moReportIcon"><ShieldAlert size={23}/></span><button type="button" aria-label="Zatvori" onClick={close} disabled={busy}><X size={20}/></button></header>
   <h2 id="mo-report-title"><Localized text="Prijavi domaćina"/></h2>
   <p className="moReportHost">{hostName}</p>
   {success?<div role="status" className="moReportSuccess"><strong>Prijava je poslata.</strong><p>Administracija će pregledati navode. Prijava nije javna.</p><button type="button" onClick={close}>U redu</button></div>:!currentUserId?<><p>Prijavi se na svoj nalog kako bi poslao prijavu administraciji.</p><Link className="moReportSubmit" to="/login" onClick={close}>Prijavi se</Link></>:<form onSubmit={submit}>
    <p>Opiši konkretan problem. Prijavu i identitet podnosioca može videti ovlašćena administracija, a ne domaćin preko ovog sistema.</p>
    <label>Razlog prijave<select required value={reason} onChange={e=>setReason(e.target.value)}><option value="">Izaberi razlog</option>{Object.entries(reasons).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
    <label>Opis problema<textarea required minLength={10} maxLength={2000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Šta se dogodilo? Navedi relevantan datum ili broj rezervacije ako postoji."/><small>{description.length}/2000</small></label>
    <p className="moReportHint">Nemoj unositi lozinke, brojeve kartica ili nepotrebne lične podatke. Za neposrednu opasnost obrati se hitnim službama.</p>
    {error&&<p role="alert" className="moReportError">{error}</p>}
    <button className="moReportSubmit" disabled={busy||!reason||description.trim().length<10} type="submit">{busy?"Slanje…":"Pošalji prijavu"}</button>
   </form>}
  </div>
 </dialog>}</>;
}

function ReportCard({report,onUpdated}){
 const [note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function change(status){
  if(busy)return;
  if(status!=="reviewing"&&note.trim().length<5){setError("Unesi obrazloženje od najmanje 5 znakova.");return;}
  setBusy(true);setError("");
  try{const {error:e}=await supabase.rpc("admin_review_host_report",{p_report_id:report.id,p_status:status,p_note:note.trim()});if(e)throw e;onUpdated();}
  catch(e){setError(explain(e));}finally{setBusy(false);}
 }
 const open=report.status==="new"||report.status==="reviewing";
 return <article className="moAdminReportCard">
 <div className="moAdminReportTop"><div><small>{new Date(report.created_at).toLocaleString("sr-Latn-RS")}</small><h3>{report.host_name}</h3><strong>{reasons[report.reason]||report.reason}</strong></div><span className={"moReportStatus "+report.status}>{statuses[report.status]||report.status}</span></div>
 <p className="moReportDescription">{report.description}</p>
 <p className="moReportHint">Podnosilac: {report.reporter_name} · ID prijave: {report.id}</p>
 <div className="moAdminReportLinks">{report.host_id&&<Link to={"/admin/people?profile="+encodeURIComponent(report.host_id)}>Karton domaćina →</Link>}{report.reporter_id&&<Link to={"/admin/people?profile="+encodeURIComponent(report.reporter_id)}>Karton podnosioca →</Link>}</div>
 {report.resolution_note&&<p className="moReportDescription"><strong>Beleška administracije: </strong>{report.resolution_note}</p>}
 {open&&<div className="moAdminReportReview"><label>Interna beleška / obrazloženje<textarea rows={2} maxLength={1500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Zabeleži proveru i razlog odluke."/></label><div className="moReportActions">{report.status==="new"&&<button type="button" disabled={busy} onClick={()=>change("reviewing")}>Preuzmi u obradu</button>}<button type="button" disabled={busy} onClick={()=>change("resolved")}>Označi rešeno</button><button type="button" disabled={busy} onClick={()=>change("dismissed")}>Odbaci prijavu</button></div></div>}
 {error&&<p role="alert" className="moReportError">{error}</p>}
 </article>;
}

export function AdminHostReports({refresh=0}){
 const [filter,setFilter]=useState("open"),[page,setPage]=useState(0),[rows,setRows]=useState([]),[openCount,setOpenCount]=useState(null),[total,setTotal]=useState(0),[error,setError]=useState(""),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 const limit=20;
 useEffect(()=>{
  let active=true,running=false;
  setLoading(true);setRows([]);setError("");
  async function load(){
   if(running)return;running=true;
   try{
    let q=supabase.from("host_reports").select("id,host_id,reporter_id,host_name,reporter_name,reason,description,status,created_at,updated_at,resolution_note",{count:"exact"}).order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*limit,(page+1)*limit-1);
    if(filter==="open")q=q.in("status",["new","reviewing"]);else if(filter!=="all")q=q.eq("status",filter);
    const [list,count]=await Promise.all([q,supabase.from("host_reports").select("id",{head:true,count:"exact"}).in("status",["new","reviewing"])]);
    if(!active)return;if(list.error||count.error)throw list.error||count.error;
    setRows(list.data||[]);setTotal(list.count||0);setOpenCount(count.count||0);setError("");
   }catch(e){if(active)setError(explain(e));}finally{running=false;if(active)setLoading(false);}
  }
  load();const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer);};
 },[filter,page,refresh,revision]);
 return <section className="ceoPanel moAdminReports" id="ceo-host-reports">
 <div className="moAdminReportsHead"><div><span className="ceoKicker">POVERENJE I BEZBEDNOST</span><h2><Flag size={22}/> Prijave domaćina</h2><p>Privatne prijave korisnika. Proveri navode pre eventualne sankcije. Prijava sama po sebi nije dokaz prekršaja.</p></div><div className="moReportCount" role="status"><strong>{openCount===null?"—":openCount}</strong><span>Otvorenih prijava</span></div></div>
 <div className="moReportActions"><label>Prikaži<select value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>{Object.entries({open:"Otvorene",new:"Nove",reviewing:"U obradi",resolved:"Rešene",dismissed:"Odbačene",all:"Sve"}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button type="button" onClick={()=>setRevision(v=>v+1)}>Osveži</button></div>
 {error&&<p role="alert" className="moReportError">{error}</p>}
 {loading?<p role="status">Učitavanje prijava…</p>:!error&&!rows.length?<p className="moReportEmpty">Nema prijava u izabranom prikazu.</p>:<div className="moAdminReportList">{rows.map(r=><ReportCard key={r.id+":"+r.updated_at} report={r} onUpdated={()=>setRevision(v=>v+1)}/>)}</div>}
 <div className="moReportActions"><span>{total} prijava · strana {page+1}</span><button type="button" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Prethodna</button><button type="button" disabled={(page+1)*limit>=total} onClick={()=>setPage(n=>n+1)}>Sledeća</button></div>
 <p className="moReportHint">Broj prijava osvežava se na svakih 30 sekundi dok je CEO panel otvoren. Za suspenziju ili blokadu koristi karton domaćina nakon provere.</p>
 </section>;
}
