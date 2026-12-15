import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import "./BookingStaffChoice.css";

export default function BookingStaffChoice({packageId,quote,value,onChange,disabled=false}){
 const start=quote?.start_at||null,end=quote?.end_at||null;
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setRows([]);setError("");setLoading(true);
 if(!packageId){setLoading(false);return;}
 supabase.rpc("get_booking_staff_choices",{p_package_id:packageId,p_start_at:start,p_end_at:end}).then(({data,error})=>{
 if(!active)return;setRows(Array.isArray(data)?data:[]);setError(error?"Raspoloživost tima nije moguće učitati.": "");setLoading(false);
 }).catch(()=>{if(active){setError("Raspoloživost tima nije moguće učitati.");setLoading(false);}});
 return()=>{active=false;};
 },[packageId,start,end,retry]);
 if(!packageId)return null;
 const checked=Boolean(start&&end&&quote?.can_book);
 if(loading)return <small role="status">Proveravamo raspoloživost tima…</small>;
 if(error)return <div className="bkStaff"><p role="alert">{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Pokušaj ponovo</button>{value&&<button type="button" onClick={()=>onChange("")}>Bilo koji slobodan član tima</button>}</div>;
 if(!rows.length&&!value)return null;
 return <div className="bkStaff">
 <h3 className="bkSectionTitle">Izaberi instruktora ili vodiča</h3>
 <small>{checked?"Izaberi osobu dostupnu za odabrani termin ili prepusti izbor domaćinu.":"Izaberi termin i proveri dostupnost da vidiš ko je slobodan. Unapred izabrana osoba ostaje izabrana dok ne promeniš izbor."}</small>
 <button type="button" className="bkStaffCard" aria-pressed={!value} onClick={()=>onChange("")} disabled={disabled}><span className="bkStaffAvatar">MO</span><span><strong>Bilo koji slobodan član tima</strong><small>Automatska dodela prema raspoloživosti</small></span><span className="bkStaffRadio" aria-hidden="true"/></button>
 {rows.map(m=><button type="button" key={m.member_id} className="bkStaffCard" aria-pressed={value===m.member_id} disabled={disabled||!checked||!m.available} onClick={()=>onChange(m.member_id)}>
 {m.photo_path?<img className="bkStaffAvatar" src={supabase.storage.from("avatars").getPublicUrl(m.photo_path).data.publicUrl} alt="" loading="lazy"/>:<span className="bkStaffAvatar">{m.full_name.slice(0,2).toUpperCase()}</span>}
 <span className="bkStaffDetails"><strong>{m.full_name}</strong><small>{m.role_name}</small>{m.specialties&&<small>{m.specialties}</small>}{m.languages&&<small>{m.languages}</small>}<small className={checked&&m.available?"bkStaffFree":""}>{!checked?"Izaberi termin":m.available?"Slobodan termin":"Nije dostupan"}</small></span><span className="bkStaffRadio" aria-hidden="true"/></button>)}
 {value&&checked&&!rows.some(m=>m.member_id===value&&m.available)&&<p role="alert">Izabrana osoba više nije dostupna za taj termin. Izaberi drugu osobu ili automatsku dodelu.</p>}
 </div>;
}
