import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./BookingStaffChoice.css";

export default function BookingStaffChoice({packageId,quote,value,onChange,disabled=false}){
 const start=quote?.start_at||null,end=quote?.end_at||null;
 const [prices,setPrices]=useState({required:false,members:[]});
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setRows([]);setPrices({required:false,members:[]});setError("");setLoading(true);
 if(!packageId){setLoading(false);return;}
 Promise.all([supabase.rpc("get_booking_staff_choices",{p_package_id:packageId,p_start_at:start,p_end_at:end}),supabase.rpc("get_booking_team_prices",{p_package_id:packageId})]).then(([{data,error},priceResult])=>{
 if(!active)return;setRows(Array.isArray(data)?data:[]);setPrices(priceResult.data||{required:false,members:[]});setError(error||priceResult.error?"Raspoloživost ili cenovnik tima nije moguće učitati.": "");setLoading(false);
 }).catch(()=>{if(active){setError("Raspoloživost tima nije moguće učitati.");setLoading(false);}});
 return()=>{active=false;};
 },[packageId,start,end,retry]);
 if(!packageId)return null;
 const checked=Boolean(start&&end&&quote?.can_book);
 const required=prices.required||quote?.staff_required;
 const unit={per_hour:"/sat",per_person:"/osobi",per_day:"/dan",per_item:"/jedinici",fixed:"/termin"};
 if(loading)return <small role="status">Proveravamo raspoloživost tima…</small>;
 if(error)return <div className="bkStaff"><p role="alert">{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Pokušaj ponovo</button>{value&&!required&&<button type="button" onClick={()=>onChange("")}>Bilo koji slobodan član tima</button>}</div>;
 if(!rows.length&&!value)return null;
 return <div className="bkStaff">
 <h3 className="bkSectionTitle">Izaberi instruktora ili vodiča</h3>
 <small>{checked?"Izaberi osobu dostupnu za odabrani termin.":"Izaberi termin i proveri dostupnost da vidiš ko je slobodan. Unapred izabrana osoba ostaje izabrana dok ne promeniš izbor."}</small>
 {required?<small>Izbor člana je obavezan jer ponuda ima individualni cenovnik.</small>:<button type="button" className="bkStaffCard" aria-pressed={!value} onClick={()=>onChange("")} disabled={disabled}><span className="bkStaffAvatar">MO</span><span><strong>Bilo koji slobodan član tima</strong><small>Automatska dodela prema raspoloživosti</small></span><span className="bkStaffRadio" aria-hidden="true"/></button>}
 {rows.map(m=><button type="button" key={m.member_id} className="bkStaffCard" aria-pressed={value===m.member_id} disabled={disabled||!checked||!m.available} onClick={()=>onChange(m.member_id)}>
 {m.photo_path?<img className="bkStaffAvatar" src={supabase.storage.from("avatars").getPublicUrl(m.photo_path).data.publicUrl} alt="" loading="lazy"/>:<span className="bkStaffAvatar">{m.full_name.slice(0,2).toUpperCase()}</span>}
 <span className="bkStaffDetails"><strong>{m.full_name}</strong><small>{m.role_name}</small>{m.specialties&&<small>{m.specialties}</small>}{m.languages&&<small>{m.languages}</small>}{prices.members?.filter(p=>p.member_id===m.member_id).map(p=><small key={p.member_id}><b>{Number(p.price).toLocaleString("sr-RS")} {p.currency}{unit[p.pricing_unit]||""}</b>{p.weekend_price!=null?" · vikendom "+Number(p.weekend_price).toLocaleString("sr-RS")+" "+p.currency:""}</small>)}<small className={checked&&m.available?"bkStaffFree":""}>{!checked?"Izaberi termin":m.available?"Slobodan termin":"Nije dostupan"}</small></span><span className="bkStaffRadio" aria-hidden="true"/></button>)}
 {value&&checked&&!rows.some(m=>m.member_id===value&&m.available)&&<p role="alert">Izabrana osoba više nije dostupna za taj termin. Izaberi drugu dostupnu osobu.</p>}
 </div>;
}
