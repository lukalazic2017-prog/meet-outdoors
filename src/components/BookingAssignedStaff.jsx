import React,{useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";
export default function BookingAssignedStaff({bookingId,host=false}){
 const [staff,setStaff]=useState([]);
 useEffect(()=>{let live=true;setStaff([]);if(!bookingId)return undefined;supabase.rpc("get_my_booking_assigned_staff",{p_booking_id:bookingId}).then(({data,error})=>{if(live&&!error)setStaff(Array.isArray(data)?data:[]);}).catch(()=>{});return()=>{live=false;};},[bookingId]);
 if(!staff.length)return null;
 return <section className="bookingNote" style={{display:"grid",gap:8}}><strong><Localized text={host?"Dodeljeni instruktor ili vodič":"Tvoj instruktor ili vodič"}/></strong>{staff.map(m=><div key={m.id} style={{display:"flex",alignItems:"center",gap:10}}>{m.photo_path&&<img src={supabase.storage.from("avatars").getPublicUrl(m.photo_path).data.publicUrl} width="48" height="48" alt="" loading="lazy" style={{borderRadius:10,objectFit:"cover"}}/>}<div><strong>{m.name}</strong><div>{m.role}</div></div></div>)}</section>;
}
