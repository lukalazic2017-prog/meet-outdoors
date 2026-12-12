import React,{useCallback,useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./HostCRM.css";
const states={none:"Nije pozvan",invited:"Čeka prihvatanje",accepted:"Aktivan pristup",expired:"Poziv istekao",revoked:"Opozvan"};
export default function HostStaffAccess({hostId}){
 const [rows,setRows]=useState([]),[form,setForm]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{if(!hostId)return;const {data,error}=await supabase.rpc("get_my_team_access");if(error)throw error;setRows(data||[]);},[hostId]);
 useEffect(()=>{let live=true;load().catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[load]);
 async function act(name,args,msg){if(busy)return;setBusy(true);setError("");setNotice("");try{const {data,error}=await supabase.rpc(name,args);if(error||data!==true)throw error||Error("Izmena nije uspela.");setForm(null);await load();setNotice(msg);}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="mo-crm" id="staff-access"><header><div><small>MEETOUTDOORS BUSINESS</small><h2>Pristup zaposlenih</h2><p>Zaposleni koristi svoj običan ili Google nalog sa potvrđenom adresom koju ovde uneseš. Pristup ne daje dozvole vlasnika niti finansijske podatke.</p></div><button disabled={busy} onClick={()=>load().catch(e=>setError(e.message))}>Osveži</button></header>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {form&&<form onSubmit={e=>{e.preventDefault();void act("invite_my_team_member",{p_member:form.member_id,p_email:form.email},"Poziv je kreiran. Prosledi zaposlenom adresu meetoutdoors.app/staff.");}}><fieldset disabled={busy}><h3>Pozovi: {form.name}</h3><label>Potvrđena email adresa zaposlenog<input required type="email" maxLength={254} value={form.email||""} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></label><small>Poziv važi sedam dana. Zaposleni ga prihvata u aplikaciji; mejl se ne šalje automatski.</small><div className="mo-crm-actions"><button type="submit">Kreiraj poziv</button><button type="button" onClick={()=>setForm(null)}>Odustani</button></div></fieldset></form>}
 {!rows.length?<p>Dodaj člana tima da bi mu omogućio pristup.</p>:<div className="mo-crm-grid">{rows.map(r=><article key={r.member_id}><strong>{r.name}</strong><p>{states[r.state]||r.state}{!r.active?" · Arhiviran":""}</p>{r.email&&<small>{r.email}</small>}<div className="mo-crm-actions">{r.active&&r.state!=="accepted"&&<button disabled={busy} onClick={()=>setForm({...r})}>{r.state==="invited"?"Obnovi poziv":"Pozovi"}</button>}{["invited","accepted","expired"].includes(r.state)&&<button disabled={busy} onClick={()=>void act("revoke_my_team_member_access",{p_member:r.member_id},"Pristup je opozvan.")}>Opozovi pristup</button>}</div></article>)}</div>}
 </section>;
}
