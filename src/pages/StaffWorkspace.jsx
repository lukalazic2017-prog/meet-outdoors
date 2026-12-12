import React,{useCallback,useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {useAuth} from "../context/AuthContext";
import "../components/HostCRM.css";
const format=v=>new Intl.DateTimeFormat("sr-Latn-RS",{dateStyle:"medium",timeStyle:"short",timeZone:"Europe/Belgrade"}).format(new Date(v));
const blank={invites:[],memberships:[],schedule:[]};
export default function StaffWorkspace(){
 const {user,loading:authLoading,hasAccess}=useAuth();
 const [data,setData]=useState(blank),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const load=useCallback(async()=>{setData(blank);if(!user?.id||!hasAccess)return;setLoading(true);setError("");try{const {data,error}=await supabase.rpc("get_my_staff_workspace");if(error)throw error;setData({...blank,...data});}catch(e){setError(e.message);}finally{setLoading(false);}},[user?.id,hasAccess]);
 useEffect(()=>{void load();},[load]);
 async function accept(id){setBusy(true);setError("");try{const {data,error}=await supabase.rpc("accept_my_staff_invite",{p_member:id});if(error||data!==true)throw error||Error("Poziv nije prihvaćen.");await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(authLoading)return <main className="mo-crm">Učitavanje…</main>;
 if(!user||!hasAccess)return <main className="mo-crm"><h2>MeetOutdoors · Moj radni raspored</h2><p>Prijavi se ili registruj običan nalog sa email adresom koju je domaćin pozvao. Nakon kompletiranja profila otvori ponovo ovu stranicu.</p><Link to="/login" state={{bookingReturn:"/staff"}}>Prijavi se</Link> · <Link to="/signup">Registracija</Link></main>;
 return <main className="mo-crm" style={{marginTop:32}}><header><div><small>MEETOUTDOORS · TEAM</small><h2>Moj radni raspored</h2><p>Prikaz samo potvrđenih termina dodeljenih tvom nalogu. Vreme: Srbija.</p></div><button disabled={loading||busy} onClick={()=>void load()}>Osveži</button></header>{error&&<p role="alert">{error}</p>}{loading?<p>Učitavanje…</p>:<>
 {data.invites.map(i=><article key={i.member_id}><strong>Poziv: {i.host}</strong><p>{i.name} · Važi do {format(i.expires_at)}</p><button disabled={busy} onClick={()=>void accept(i.member_id)}>Prihvati poziv</button></article>)}
 <h3>Moji timovi</h3>{!data.memberships.length?<p>Još nema aktivnog pristupa timu. Proveri da li je domaćin uneo tvoju potvrđenu email adresu.</p>:data.memberships.map(m=><article key={m.member_id}><strong>{m.host}</strong><small>{m.name} · {m.role}</small></article>)}
 <h3>Dodeljene rezervacije</h3>{!data.schedule.length?<p>Trenutno nema dodeljenih potvrđenih termina.</p>:data.schedule.map(s=><article key={s.id}><small>{s.host} · {s.code}</small><strong>{s.title}</strong><p>{format(s.start)} – {format(s.end)}</p><small>{s.guests} osoba</small></article>)}</>}</main>;
}
