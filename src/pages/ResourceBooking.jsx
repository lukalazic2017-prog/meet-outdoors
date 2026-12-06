import React,{useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";

export default function ResourceBooking({category,resourceId,userId}){
 const [packages,setPackages]=useState([]),[id,setId]=useState(""),[form,setForm]=useState({first:"",last:"",email:"",guests:1,quantity:1,start:"",end:"",note:""}),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[done,setDone]=useState(null);
 useEffect(()=>{let active=true;setLoading(true);setId("");setDone(null);setError("");supabase.from("packages").select("id,title,price,currency,pricing_unit,booking_mode,capacity,start_date,end_date,booking_timezone").eq("booking_category",category).eq(category==="accommodation"?"accommodation_id":"offer_id",resourceId).eq("is_active",true).then(({data,error})=>{if(!active)return;setPackages(data||[]);setId(data?.[0]?.id||"");setError(error?.message||"");setLoading(false);});return()=>{active=false;};},[category,resourceId]);
 const p=packages.find(x=>x.id===id);
 const change=(key,value)=>setForm(f=>({...f,[key]:value}));
 async function submit(e){e.preventDefault();if(busy||!p)return;setBusy(true);setError("");try{const start=p.booking_mode==="fixed"?null:new Date(form.start).toISOString();const end=p.booking_mode==="flexible"?new Date(form.end).toISOString():null;if(end&&end<=start)throw Error("Završetak mora biti nakon početka.");const {data,error}=await supabase.rpc("create_resource_booking",{p_package_id:id,p_first_name:form.first,p_last_name:form.last,p_email:form.email,p_guests:Number(form.guests),p_quantity:Number(form.quantity),p_start_at:start,p_end_at:end,p_note:form.note||null});if(error)throw error;setDone(data);}catch(e){setError(e.message||"Rezervacija nije uspela.");}finally{setBusy(false);}}
 const style={display:"block",width:"100%",padding:10,borderRadius:8,border:"1px solid #b8c8bf",boxSizing:"border-box",color:"#153d3c",background:"white"};
 return <section style={{background:"white",color:"#153d3c",padding:20,borderRadius:16,margin:"16px 0",border:"1px solid #dce5e1"}}><h2>Rezerviši {category==="accommodation"?"smeštaj":category==="rental"?"opremu":"uslugu"}</h2>
 {error&&<p role="alert">{error}</p>}
 {loading?<p>Učitavanje ponuda…</p>:!packages.length?<p>Trenutno nema aktivnih ponuda za rezervaciju.</p>:!userId?<p>Prijavite se za rezervaciju. <Link to="/login">Prijava</Link></p>:done?<div role="status"><p>Zahtev je poslat. Iznos: {done.total_amount} {done.currency}. Čeka se potvrda domaćina.</p><Link to="/my-bookings">Moje rezervacije</Link></div>:<form onSubmit={submit} style={{display:"grid",gap:10}}>
 <label>Ponuda<select style={style} value={id} onChange={e=>setId(e.target.value)}>{packages.map(x=><option key={x.id} value={x.id}>{x.title} — {x.price} {x.currency} / {x.pricing_unit}</option>)}</select></label>
 {p?.booking_mode==="fixed"?<p>Termin: {new Date(p.start_date).toLocaleString("sr-RS")} – {new Date(p.end_date).toLocaleString("sr-RS")}</p>:<label>Početak (vreme vašeg uređaja)<input style={style} type="datetime-local" required value={form.start} onChange={e=>change("start",e.target.value)}/></label>}
 {p?.booking_mode==="flexible"&&<label>Završetak<input style={style} type="datetime-local" required value={form.end} onChange={e=>change("end",e.target.value)}/></label>}
 {category==="accommodation"&&<label>Broj gostiju<input style={style} type="number" min="1" step="1" required value={form.guests} onChange={e=>change("guests",e.target.value)}/></label>}
 <label>Količina<input style={style} type="number" min="1" step="1" max={p?.capacity||undefined} required value={form.quantity} onChange={e=>change("quantity",e.target.value)}/></label>
 {[["first","Ime","text"],["last","Prezime","text"],["email","Email","email"]].map(([key,label,type])=><label key={key}>{label}<input style={style} type={type} required value={form[key]} onChange={e=>change(key,e.target.value)}/></label>)}
 <label>Napomena<textarea style={style} maxLength={2000} value={form.note} onChange={e=>change("note",e.target.value)}/></label><p>Telefon se preuzima iz vašeg profila. Baza proverava raspoloživost i obračunava konačnu cenu pri slanju zahteva.</p><button disabled={busy||!p} style={{padding:12,borderRadius:8,background:"#153d3c",color:"white",border:0}}>{busy?"Slanje…":"Pošalji zahtev za rezervaciju"}</button></form>}
 </section>;
}
