import React,{useEffect,useState,useCallback} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import "./HostExperiences.css";
const bucket="host-experiences";
const url=path=>supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
const empty={media:[],listings:[]};
const blank={id:null,kind:"photo",caption:"",listing:"",position:0};
const link=m=>m.listing_id!=null&&m.category?"/"+(m.category==="adventure"?"event":m.category)+"/"+m.listing_id:null;
async function rpc(name,args={}){const {data,error}=await supabase.rpc(name,args);if(error)throw error;return data;}
async function photo(file){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15*1024*1024)throw Error("Izaberi JPG, PNG ili WebP do 15 MB.");
 const bitmap=await createImageBitmap(file);
 try{const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext("2d");if(!ctx)throw Error("Obrada slike nije dostupna.");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
 for(const q of [.82,.7,.56,.42,.3]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",q));if(blob&&blob.size<=256000)return blob;}throw Error("Fotografija se ne može optimizovati ispod 250 KB.");
 }finally{bitmap.close();}
}
async function validateVideo(file){
 if(!["video/mp4","video/webm"].includes(file.type)||file.size>10*1024*1024)throw Error("Izaberi MP4 ili WebM do 10 MB.");
 const objectUrl=URL.createObjectURL(file);const video=document.createElement("video");
 try{const duration=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Trajanje snimka nije dostupno.")),5000);video.preload="metadata";video.onloadedmetadata=()=>{clearTimeout(timer);resolve(video.duration);};video.onerror=()=>{clearTimeout(timer);reject(Error("Snimak nije podržan."));};video.src=objectUrl;});if(!Number.isFinite(duration)||duration<=0||duration>30)throw Error("Snimak mora trajati najviše 30 sekundi.");return file;}finally{video.removeAttribute("src");video.load();URL.revokeObjectURL(objectUrl);}
}
function MediaCard({m,children}){const [play,setPlay]=useState(false);const [full,setFull]=useState(false);return <article className="mo-experience-card">{m.kind==="photo"?<button type="button" className="mo-experience-photo" onClick={()=>setFull(v=>!v)} aria-label="Prikaži fotografiju"><img src={url(m.path)} loading="lazy" decoding="async" alt={m.caption||"Iskustvo domaćina"} style={full?{aspectRatio:"auto",objectFit:"contain"}:{}}/></button>:play?<video src={url(m.path)} controls preload="none" playsInline aria-label={m.caption||"Snimak iskustva"}/>:<button className="mo-experience-play" type="button" onClick={()=>setPlay(true)}>▶ Pogledaj snimak</button>}{m.caption&&<p>{m.caption}</p>}{link(m)&&m.listing_title&&<Link to={link(m)}>Pogledaj ponudu · {m.listing_title} →</Link>}{children}</article>;}
export function HostPublicExperiences({hostId}){
 const [open,setOpen]=useState(false),[media,setMedia]=useState(null),[error,setError]=useState("");
 useEffect(()=>{setOpen(false);setMedia(null);setError("");},[hostId]);
 useEffect(()=>{if(!open||!hostId)return undefined;let live=true;rpc("get_public_host_experiences",{p_host:hostId}).then(d=>{if(live){setMedia(d||[]);setError("");}}).catch(()=>{if(live)setError("Galerija trenutno nije dostupna.");});return()=>{live=false;};},[open,hostId]);
 return <section className="mo-experiences"><header><div><small>MEETOUTDOORS · EXPERIENCES</small><h2>Iskustva domaćina</h2><p>Prizori sa prethodnih doživljaja.</p></div><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Zatvori galeriju":"Otvori galeriju"}</button></header>{open&&(error?<p role="alert">{error}</p>:media===null?<p>Učitavanje…</p>:!media.length?<p>Domaćin još nije objavio iskustva.</p>:<div className="mo-experience-grid">{media.map(m=><MediaCard key={m.id} m={m}/>)}</div>)}</section>;
}
export default function HostExperienceEditor({hostId}){
 const [data,setData]=useState(empty),[open,setOpen]=useState(false),[form,setForm]=useState(null),[file,setFile]=useState(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[remove,setRemove]=useState(null),[cleanup,setCleanup]=useState(null);
 const load=useCallback(async()=>{if(!hostId)return;const d=await rpc("get_my_experience_media");setData({...empty,...d});},[hostId]);
 useEffect(()=>{if(open)load().catch(e=>setError(e.message));},[open,load]);
 const edit=m=>{setForm(m?{...m,listing:m.category&&data.listings.some(l=>l.category===m.category&&l.id===m.listing_id)?m.category+":"+m.listing_id:""}:{...blank});setConsent(false);setFile(null);setError("");setNotice("");};
 const field=(k,v)=>setForm(f=>({...f,[k]:v}));
 async function save(e){e.preventDefault();if(!form||busy)return;setBusy(true);setError("");setNotice("");let uploaded=null;let saved=false;try{
 if(!form.id){if(!file||!consent)throw Error("Dodaj medij i potvrdi da imaš dozvolu za javno objavljivanje.");const blob=form.kind==="photo"?await photo(file):await validateVideo(file);const ext=form.kind==="photo"?"jpg":blob.type==="video/mp4"?"mp4":"webm";uploaded=hostId+"/"+crypto.randomUUID()+"."+ext;const {error}=await supabase.storage.from(bucket).upload(uploaded,blob,{contentType:blob.type,cacheControl:"3600",upsert:false});if(error){uploaded=null;throw error;}}
 const item=data.listings.find(l=>l.category+":"+l.id===form.listing);
 await rpc("save_my_experience_media",{p_id:form.id,p_path:uploaded||form.path,p_kind:form.kind,p_caption:form.caption,p_category:item?.category||null,p_listing:item?.id??null,p_position:Number(form.position)});saved=true;setForm(null);setFile(null);await load();setNotice("Iskustvo je objavljeno.");
 }catch(e){if(uploaded&&!saved){const {error}=await supabase.storage.from(bucket).remove([uploaded]);if(error)setCleanup(uploaded);}setError(e.message);}finally{setBusy(false);}}
 async function clean(path){const {error}=await supabase.storage.from(bucket).remove([path]);if(error){setCleanup(path);throw Error("Objava je uklonjena, ali datoteka još nije obrisana. Ponovi brisanje.");}setCleanup(null);}
 async function erase(id){if(busy)return;setBusy(true);setError("");try{const path=await rpc("delete_my_experience_media",{p_id:id});if(!path)throw Error("Objava nije dostupna.");setRemove(null);setCleanup(path);await clean(path);await load();setNotice("Objava i datoteka su uklonjene.");}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="mo-experiences" id="experience-gallery"><header><div><small>MEETOUTDOORS BUSINESS</small><h2>Galerija iskustava</h2><p>Do 20 fotografija i 3 kratka snimka. Poveži iskustvo sa ponudom za direktnu rezervaciju.</p></div><button type="button" onClick={()=>setOpen(v=>!v)}>{open?"Zatvori":"Upravljaj galerijom"}</button></header>
 {open&&<>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{cleanup&&<button disabled={busy} onClick={()=>clean(cleanup).catch(e=>setError(e.message))}>Ponovi brisanje datoteke</button>}<div className="mo-experience-actions"><button disabled={busy||!!form} onClick={()=>edit(null)}>Dodaj iskustvo</button><button disabled={busy} onClick={()=>load().catch(e=>setError(e.message))}>Osveži</button></div>
 {form&&<form onSubmit={save}><fieldset disabled={busy}><h3>{form.id?"Izmeni iskustvo":"Novo iskustvo"}</h3>{!form.id&&<><label>Vrsta<select value={form.kind} onChange={e=>{field("kind",e.target.value);setFile(null);}}><option value="photo">Fotografija</option><option value="video">Snimak</option></select></label><label>Datoteka<input key={form.kind} required type="file" accept={form.kind==="photo"?"image/jpeg,image/png,image/webp":"video/mp4,video/webm"} onChange={e=>setFile(e.target.files?.[0]||null)}/></label><small>Fotografija se optimizuje na najviše 250 KB. Snimak: do 30 sekundi, do 10 MB. Datoteke su javne.</small><label className="mo-experience-check"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/> Imam pravo i dozvolu prikazanih osoba za javnu objavu.</label></>}<label>Opis<input maxLength={300} value={form.caption} onChange={e=>field("caption",e.target.value)}/></label><label>Povezana ponuda (opciono)<select value={form.listing} onChange={e=>field("listing",e.target.value)}><option value="">Bez ponude</option>{data.listings.map(l=><option key={l.category+":"+l.id} value={l.category+":"+l.id}>{l.title} · {l.category}</option>)}</select></label><label>Redosled (manji broj je ranije)<input required type="number" min="0" max="1000" value={form.position} onChange={e=>field("position",e.target.value)}/></label><div className="mo-experience-actions"><button type="submit">Sačuvaj</button><button type="button" onClick={()=>setForm(null)}>Odustani</button></div></fieldset></form>}
 <div className="mo-experience-grid">{data.media.map(m=><MediaCard key={m.id} m={m}><div className="mo-experience-actions"><button disabled={busy} onClick={()=>edit(m)}>Izmeni</button><button disabled={busy} onClick={()=>setRemove(m.id)}>Obriši</button>{remove===m.id&&<><button disabled={busy} onClick={()=>erase(m.id)}>Potvrdi brisanje</button><button onClick={()=>setRemove(null)}>Odustani</button></>}</div></MediaCard>)}</div></>}
 </section>;
}
