import {useEffect,useState,useCallback} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";

const labels={pending:"Čeka proveru",accepted:"Interno odobrenje",rejected:"Nije odobreno",revoked:"Opozvano"};
const box={border:"1px solid #dbe5dd",borderRadius:14,padding:16,background:"#fff",color:"#294537",display:"grid",gap:10,margin:"12px 0"};
const field={display:"block",width:"100%",boxSizing:"border-box",border:"1px solid #c8d8ce",borderRadius:8,padding:9,font:"inherit"};
const button={background:"#234b37",color:"white",border:0,borderRadius:8,padding:10,cursor:"pointer",font:"inherit"};

export function HostSkiCompliance({hostId}){
 const [rows,setRows]=useState([]),[evidence,setEvidence]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);const {data,error}=await supabase.from("ski_compliance_reviews").select("id,status,submitted_at,valid_until,review_note").eq("host_id",hostId).order("submitted_at",{ascending:false}).limit(10);if(error)setError(error.message);else{setRows(data||[]);setError("");}setLoading(false);},[hostId]);
 useEffect(()=>{load();},[load]);
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError("");try{const {error}=await supabase.rpc("submit_ski_compliance",{p_evidence:evidence});if(error)throw error;setEvidence("");await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section style={box}><h2 style={{margin:0}}>Dokumentacija za ski časove</h2><p>Ovaj odeljak je namenjen samo domaćinima koji nude ski časove. Pre aktiviranja ponude potrebno je dostaviti dokaze o ispunjenosti primenljivih zakonskih uslova. Interna odluka nije javna oznaka verifikacije niti garancija bezbednosti.</p>
 <p>Navedi poslovni naziv i registraciju, saglasnost skijališta, licence angažovanih instruktora i podatke o osiguranju polaznika, uključujući rokove važenja. Originale ili kopije dostavljaš administraciji na dogovoreni bezbedan način. Ne unosi JMBG, brojeve ličnih dokumenata, kartica ili medicinske podatke.</p>
 {loading?<p role="status">Učitavanje...</p>:rows.map(r=><div key={r.id} style={{borderTop:"1px solid #e0e7e0",paddingTop:8}}><strong>{labels[r.status]||r.status}</strong> · {new Date(r.submitted_at).toLocaleDateString("sr-Latn-RS")}{r.valid_until&&<p>Važi do: {r.valid_until}</p>}{r.review_note&&<p>{r.review_note}</p>}</div>)}
 {!loading&&!rows.some(r=>r.status==="pending")&&<form onSubmit={submit} style={{display:"grid",gap:10}}><label>Podaci o dokumentaciji<textarea style={field} minLength={20} maxLength={3000} rows={5} required value={evidence} onChange={e=>setEvidence(e.target.value)}/></label><button style={button} disabled={busy||evidence.trim().length<20}>{busy?"Slanje…":"Pošalji zahtev za internu proveru"}</button></form>}
 {error&&<p role="alert" style={{color:"#a12b2b"}}>{error}</p>}</section>;
}

function ReviewRow({row,onChange}){
 const [note,setNote]=useState(""),[date,setDate]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function review(decision){if(busy)return;setBusy(true);setError("");try{const {error}=await supabase.rpc("admin_review_ski_compliance",{p_id:row.id,p_decision:decision,p_valid_until:decision==="accepted"?date:null,p_note:note});if(error)throw error;await onChange();}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <article style={{...box,background:"#f8faf8"}}><strong>{labels[row.status]||row.status}</strong><small>{new Date(row.submitted_at).toLocaleString("sr-Latn-RS")}</small><Link to={"/admin/people?profile="+encodeURIComponent(row.host_id)}>Karton domaćina →</Link><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.evidence}</p>{row.valid_until&&<p>Rok važenja: {row.valid_until}</p>}{row.review_note&&<p>Prethodna odluka: {row.review_note}</p>}
 {(row.status==="pending"||row.status==="accepted")&&<><label>Obrazloženje odluke (vidljivo domaćinu; bez tuđih ličnih podataka)<textarea style={field} rows={3} value={note} maxLength={2000} onChange={e=>setNote(e.target.value)}/></label>{row.status==="pending"&&<label>Najraniji datum isteka pregledanih dokaza<input style={field} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>}<div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{row.status==="pending"?<><button style={button} disabled={busy||!date||note.trim().length<15} onClick={()=>review("accepted")}>Odobri nakon provere dokaza</button><button style={button} disabled={busy||note.trim().length<15} onClick={()=>review("rejected")}>Odbij zahtev</button></>:<button style={button} disabled={busy||note.trim().length<15} onClick={()=>review("revoked")}>Opozovi odobrenje</button>}</div></>}
 {error&&<p role="alert" style={{color:"#a12b2b"}}>{error}</p>}</article>;
}

export function AdminSkiCompliance({refresh=0}){
 const [rows,setRows]=useState([]),[filter,setFilter]=useState("pending"),[page,setPage]=useState(0),[total,setTotal]=useState(0),[error,setError]=useState(""),[loading,setLoading]=useState(true);
 const load=useCallback(async()=>{setLoading(true);let q=supabase.from("ski_compliance_reviews").select("id,host_id,evidence,status,submitted_at,valid_until,review_note",{count:"exact"}).order("submitted_at",{ascending:false}).order("id",{ascending:false}).range(page*20,(page+1)*20-1);if(filter!=="all")q=q.eq("status",filter);const {data,error,count}=await q;if(error)setError(error.message);else{setRows(data||[]);setTotal(count||0);setError("");}setLoading(false);},[filter,page]);
 useEffect(()=>{load();},[load,refresh]);
 return <section id="ceo-ski-compliance" className="ceoPanel"><span className="ceoKicker">REGULISANE DELATNOSTI</span><h2>Dokumentacija · ski časovi</h2><p>Ne odobravaj samo na osnovu izjave domaćina. Proveri stvarne dokaze o registraciji, saglasnosti skijališta, licencama i osiguranju polaznika. Zabeleži šta je pregledano i najraniji rok isteka. Odluka ne predstavlja garanciju bezbednosti.</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><select aria-label="Status dokumentacije" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>{Object.entries({...labels,all:"Sve"}).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button className="ceoBtn" onClick={load}>Osveži</button></div>{error&&<p role="alert">{error}</p>}{loading?<p role="status">Učitavanje...</p>:!rows.length?<p>Nema zahteva u izabranom prikazu.</p>:rows.map(r=><ReviewRow key={r.id+":"+r.status} row={r} onChange={load}/>)}<div style={{display:"flex",gap:8,alignItems:"center"}}><button className="ceoBtn" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Prethodna</button><span>{total} zahteva</span><button className="ceoBtn" disabled={(page+1)*20>=total} onClick={()=>setPage(p=>p+1)}>Sledeća</button></div></section>;
}
