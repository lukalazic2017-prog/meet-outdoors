import {useCallback,useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {useLanguage} from "../i18n";

const types=[["events","Avantura","Adventure","Abenteuer"],["host_accommodations","Smeštaj","Stay","Unterkunft"],["host_offers","Ponuda","Offer","Angebot"]];
export default function HostListingArchive({hostId,onRestored,onRevision}){
 const {language}=useLanguage(); const t=(sr,en,de)=>language==="de"?de:language==="en"?en:sr;
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const load=useCallback(async()=>{
   setLoading(true);setError("");
   try{
     const results=await Promise.all(types.map(async ([table,sr,en,de])=>{
       const {data,error}=await supabase.from(table).select("id,title").eq("host_id",hostId).eq("is_active",false).order("id",{ascending:false});
       if(error)throw error;
       return (data||[]).map(item=>({...item,table,sr,en,de}));
     }));
     setRows(results.flat());
   }catch(e){setError(e.message||"Archive unavailable");}finally{setLoading(false);}
 },[hostId]);
 useEffect(()=>{if(open)void load();},[open,load,onRevision]);
 async function restore(item){
   if(busy||!window.confirm(t("Ponovo objavi ovu ponudu?","Publish this listing again?","Dieses Angebot erneut veröffentlichen?")))return;
   setBusy(true);setError("");
   try{
     const {data,error}=await supabase.from(item.table).update({is_active:true}).eq("id",item.id).eq("host_id",hostId).eq("is_active",false).select("id").maybeSingle();
     if(error)throw error;
     if(!data)throw Error(t("Ponuda nije aktivirana.","Listing was not restored.","Angebot wurde nicht aktiviert."));
     setRows(prev=>prev.filter(row=>!(row.table===item.table&&row.id===item.id)));
     if(onRestored)await onRestored();
   }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 return <section style={{padding:18,margin:"18px 0",border:"1px solid #dce5e1",borderRadius:16,background:"#fff",color:"#233d32"}}>
   <button type="button" onClick={()=>setOpen(x=>!x)} aria-expanded={open} style={{width:"100%",textAlign:"left",padding:12,border:"1px solid #dce5e1",background:"#f5f8f5",color:"#233d32",borderRadius:10,fontWeight:700,cursor:"pointer"}}>{t("Arhiva ponuda","Listing archive","Angebotsarchiv")} {open?"−":"+"}</button>
   {open&&<><p style={{fontSize:14}}>{t("Povučene ponude nisu javne. Ovde ih možeš ponovo objaviti.","Withdrawn listings are private. You can republish them here.","Zurückgezogene Angebote sind nicht öffentlich. Hier kannst du sie erneut veröffentlichen.")}</p>
   {loading&&<p role="status">{t("Učitavanje…","Loading…","Laden…")}</p>}{error&&<p role="alert" style={{color:"#9c3c34"}}>{error}</p>}
   {!loading&&!error&&!rows.length&&<p>{t("Nema arhiviranih ponuda.","No archived listings.","Keine archivierten Angebote.")}</p>}
   {rows.map(item=><div key={item.table+item.id} style={{display:"flex",gap:12,alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",padding:"12px 0",borderTop:"1px solid #e4ebe4"}}><div><small>{t(item.sr,item.en,item.de)}</small><br/><strong>{item.title}</strong></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>{item.table==="events"&&<Link to={"/edit-event/"+item.id}>{t("Uredi","Edit","Bearbeiten")}</Link>}<button type="button" disabled={busy} onClick={()=>restore(item)} style={{padding:"10px 14px",background:"#233d32",color:"white",border:0,borderRadius:8}}>{t("Aktiviraj","Restore","Aktivieren")}</button></div></div>)}
   <button type="button" disabled={loading||busy} onClick={load}>{t("Osveži","Refresh","Aktualisieren")}</button></>}
 </section>;
}
