import React,{useCallback,useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import "./HostAvailabilityCalendar.css";
const units={per_hour:"po satu",per_person:"po osobi",per_day:"po danu",fixed:"po terminu",per_item:"po jedinici"};
export default function HostTeamOfferPricing({packageId}){
 const [workspace,setWorkspace]=useState(null),[members,setMembers]=useState([]),[drafts,setDrafts]=useState({}),[pool,setPool]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc("get_my_resource_workspace");if(error)throw error;const p=data.packages.find(x=>x.id===packageId);const {data:people,error:me}=await supabase.from("host_team_members").select("id,full_name,is_active,public_visible").order("full_name");if(me)throw me;
 setWorkspace(data);setMembers(people||[]);setDrafts(Object.fromEntries((data.team_rates||[]).filter(r=>r.package_id===packageId&&r.currency===p?.currency&&r.pricing_unit===p?.pricing_unit).map(r=>[r.member_id,{price:String(r.unit_price),weekend:r.weekend_price==null?"":String(r.weekend_price)}])));},[packageId]);
 useEffect(()=>{setError("");setNotice("");load().catch(e=>setError(e.message));},[load]);
 const groups=workspace?.pools.filter(p=>p.kind==="staff")||[],requirements=workspace?.requirements.filter(r=>r.package_id===packageId&&groups.some(g=>g.id===r.pool_id))||[];
 const assigned=members.filter(m=>m.is_active&&workspace?.units.some(u=>u.member_id===m.id&&u.active&&requirements.some(r=>r.pool_id===u.pool_id)));
 const offer=workspace?.packages.find(p=>p.id===packageId);
 const change=(id,key,value)=>setDrafts(old=>({...old,[id]:{price:"",weekend:"",...old[id],[key]:value}}));
 const act=async(fn,success)=>{if(busy)return;setBusy(true);setError("");setNotice("");try{await fn();await load();setNotice(success);}catch(e){setError(e.message||"Izmena nije uspela.");}finally{setBusy(false);}};
 const link=()=>act(async()=>{const {error}=await supabase.rpc("link_my_team_to_offer",{p_package:packageId,p_pool:pool});if(error)throw error;},"Grupa je povezana sa ponudom.");
 const save=(e,id)=>{e.preventDefault();const d=drafts[id]||{};if((d.price==null||d.price==="")&&d.weekend) {setError("Unesi osnovnu individualnu cenu pre vikend cene.");return;}void act(async()=>{const {error}=await supabase.rpc("save_my_team_offer_rate",{p_member:id,p_package:packageId,p_price:d.price==null||d.price===""?null:Number(d.price),p_weekend:d.weekend==null||d.weekend===""?null:Number(d.weekend)});if(error)throw error;},"Cenovnik je sačuvan.");};
 return <section className="mo-availability"><header><div><small>MEETOUTDOORS BUSINESS · TIM</small><h2>Instruktori, vodiči i individualni cenovnik</h2><p>Poveži grupu sa ovom ponudom. Svaki član ima sopstveni raspored i može imati cenu za ovu uslugu.</p></div></header>
 {error&&<p role="alert" className="mo-av-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!workspace?<p>Učitavanje tima…</p>:!groups.length?<p>Prvo dodaj članove i njihov raspored u <Link to="/dashboard">Moj tim</Link>.</p>:<>
 {!requirements.length?<div className="mo-av-actions"><label>Grupa<select value={pool} onChange={e=>setPool(e.target.value)} disabled={busy}><option value="">Izaberi grupu</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label><button type="button" className="mo-av-primary" disabled={busy||!pool} onClick={link}>Poveži grupu</button></div>:<p><strong>Povezane grupe:</strong> {requirements.map(r=>groups.find(g=>g.id===r.pool_id)?.name).join(", ")}</p>}
 {offer&&<p>Standardna cena: <strong>{offer.price} {offer.currency} {units[offer.pricing_unit]||""}</strong>. Posebne zajedničke tarife iz kalendara imaju prednost nad individualnom cenom.</p>}
 {!assigned.length&&requirements.length>0&&<p>Grupa nema aktivne članove sa rasporedom. Dodaj ih u Moj tim.</p>}
 <div className="mo-av-list">{assigned.map(m=><article key={m.id}><strong>{m.full_name}</strong>{!m.public_visible?<small>Privatan član — uključi javni prikaz u Moj tim da bi klijent mogao da izabere instruktora.</small>:<form onSubmit={e=>save(e,m.id)}><label>Individualna cena ({offer?.currency}, {units[offer?.pricing_unit]||""})<input type="number" min="0" max="9999999999" step="0.01" value={drafts[m.id]?.price??""} placeholder="Zajednička cena" onChange={e=>change(m.id,"price",e.target.value)} disabled={busy}/></label><label>Vikend cena (opciono)<input type="number" min="0" max="9999999999" step="0.01" value={drafts[m.id]?.weekend??""} onChange={e=>change(m.id,"weekend",e.target.value)} disabled={busy}/></label><button className="mo-av-primary" disabled={busy}>Sačuvaj cenu</button><small>Prazna osnovna cena vraća zajednički cenovnik. Ranije rezervacije se ne menjaju.</small></form>}</article>)}</div>
 <small>Kada postoji individualna cena, klijent mora izabrati instruktora. Za jednu rezervaciju bira se jedan član tima. Grupni čas može imati više učesnika, prema kapacitetu ponude.</small></>}
 </section>;
}
