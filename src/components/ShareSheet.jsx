import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeCanvas } from "qrcode.react";
import { Share2, Instagram, Download, Link2, X, MessageCircle } from "lucide-react";
import { useLanguage } from "../i18n";

const W = 1080, H = 1920;
const labels = {
  sr: {host:"DOMAĆIN",event:"AVANTURA",package:"TURA",accommodation:"SMEŠTAJ",service:"USLUGA",rental:"IZNAJMLJIVANJE",share:"Podeli",heading:"Podeli sa drugima",verified:"Verifikovan domaćin",profile:"Pogledaj profil",offer:"Pogledaj ponudu",copy:"Kopiraj link za Story",copied:"Link je kopiran",copyError:"Kopiranje nije uspelo. Označi i kopiraj link ručno.",download:"Sačuvaj karticu",native:"Podeli karticu i link",link:"Podeli direktan link",hint:"Za klikabilan Instagram Story: kopiraj link, podeli ili sačuvaj karticu, zatim u Instagramu dodaj stiker Link i nalepi adresu.",loading:"Pripremamo karticu…",error:"Slika nije dostupna. Direktan link i dalje možeš podeliti.",fallback:"Fotografija nije dostupna; kartica koristi brendiranu pozadinu.",close:"Zatvori",story:"Instagram Story",choose:"U meniju telefona izaberi Instagram, WhatsApp ili drugu aplikaciju.",saved:"Kartica je pripremljena za čuvanje.",tag:"ISTRAŽI. DOŽIVI. PAMTI."},
  en: {host:"HOST",event:"ADVENTURE",package:"TOUR",accommodation:"STAY",service:"SERVICE",rental:"RENTAL",share:"Share",heading:"Share with others",verified:"Verified host",profile:"View profile",offer:"View listing",copy:"Copy Story link",copied:"Link copied",copyError:"Could not copy. Select and copy the link manually.",download:"Save card",native:"Share card and link",link:"Share direct link",hint:"For a clickable Instagram Story: copy the link, share or save the card, then add Instagram's Link sticker and paste the address.",loading:"Preparing card…",error:"Card unavailable. You can still share the direct link.",fallback:"Photo unavailable; using a branded background.",close:"Close",story:"Instagram Story",choose:"Choose Instagram, WhatsApp or another app in your device menu.",saved:"Card prepared for saving.",tag:"EXPLORE. EXPERIENCE. REMEMBER."},
  de: {host:"GASTGEBER",event:"ABENTEUER",package:"TOUR",accommodation:"UNTERKUNFT",service:"SERVICE",rental:"VERMIETUNG",share:"Teilen",heading:"Mit anderen teilen",verified:"Verifizierter Gastgeber",profile:"Profil ansehen",offer:"Angebot ansehen",copy:"Story-Link kopieren",copied:"Link kopiert",copyError:"Kopieren fehlgeschlagen. Link manuell markieren und kopieren.",download:"Karte speichern",native:"Karte und Link teilen",link:"Direktlink teilen",hint:"Für eine klickbare Instagram-Story: Link kopieren, Karte teilen oder speichern, dann den Link-Sticker in Instagram hinzufügen und die Adresse einfügen.",loading:"Karte wird erstellt…",error:"Karte nicht verfügbar. Der Direktlink kann weiterhin geteilt werden.",fallback:"Foto nicht verfügbar; Marken-Hintergrund wird verwendet.",close:"Schließen",story:"Instagram Story",choose:"Instagram, WhatsApp oder eine andere App im Gerätemenü auswählen.",saved:"Karte zum Speichern vorbereitet.",tag:"ENTDECKEN. ERLEBEN. ERINNERN."}
};

function imageFromUrl(url) {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => finish(null), 7000);
    function finish(value) { clearTimeout(timer); image.onload = null; image.onerror = null; resolve(value); }
    image.crossOrigin = "anonymous";
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  });
}
function cover(ctx, img, x, y, w, h) {
  if (!img) return;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth-sw)/2, (img.naturalHeight-sh)/2, sw, sh, x,y,w,h);
}
function lines(ctx, text, width, max) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const output = [];
  let current = "";
  for (const word of words) {
    const next = current ? current + " " + word : word;
    if (ctx.measureText(next).width <= width) { current = next; continue; }
    if (current) output.push(current);
    current = word;
    if (output.length === max) break;
  }
  if (output.length < max && current) output.push(current);
  if (output.join(" ") !== words.join(" ") && output.length) output[output.length-1] += "…";
  return output.map(line => {
    if (ctx.measureText(line).width <= width) return line;
    let short = line;
    while (short && ctx.measureText(short+"…").width > width) short = short.slice(0,-1);
    return short+"…";
  });
}
async function makeCard({type,title,image,avatar,location,subtitle,organizer,verified,copy,qr}) {
  const [photo, portrait] = await Promise.all([imageFromUrl(image),imageFromUrl(avatar)]);
  const canvas = document.createElement("canvas"); canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext("2d"); if(!ctx) throw Error("Canvas unavailable");
  ctx.fillStyle="#233d32"; ctx.fillRect(0,0,W,H);
  cover(ctx,photo || portrait,0,0,W,1180);
  const shade=ctx.createLinearGradient(0,0,0,1180);
  shade.addColorStop(0,"rgba(15,35,25,.76)"); shade.addColorStop(.22,"rgba(15,35,25,.12)"); shade.addColorStop(.72,"rgba(35,61,50,.06)"); shade.addColorStop(1,"#233d32");
  ctx.fillStyle=shade; ctx.fillRect(0,0,W,1180);
  ctx.fillStyle="#f5f3e9"; ctx.font="bold 42px Arial"; ctx.fillText("MEETOUTDOORS",72,205);
  ctx.fillStyle="#cbd9b8"; ctx.font="bold 25px Arial"; ctx.fillText(copy.tag,74,250);
  ctx.strokeStyle="#cbd9b8"; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(74,282); ctx.lineTo(1006,282); ctx.stroke();
  if(type==="host" && portrait){
    ctx.save();ctx.beginPath();ctx.arc(154,1030,77,0,Math.PI*2);ctx.clip();cover(ctx,portrait,77,953,154,154);ctx.restore();
    ctx.strokeStyle="#f5f3e9";ctx.lineWidth=5;ctx.beginPath();ctx.arc(154,1030,79,0,Math.PI*2);ctx.stroke();
  }
  ctx.fillStyle="#cbd9b8";ctx.font="bold 30px Arial";
  ctx.fillText(copy[type] || copy.event,74,1150);
  ctx.fillStyle="#fff";ctx.font="bold 65px Georgia, serif";
  let y=1235;for(const line of lines(ctx,title || "MeetOutdoors",932,2)){ctx.fillText(line,74,y);y+=77;}
  ctx.font="32px Arial";ctx.fillStyle="#e3ebdd";
  if(location){for(const line of lines(ctx,location,932,1)){ctx.fillText(line,76,y);y+=43;}}
  if(subtitle || organizer){for(const line of lines(ctx,[subtitle,organizer].filter(Boolean).join(" · "),932,1)){ctx.fillText(line,76,y);y+=43;}}
  if(type==="host" && verified===true){ctx.font="bold 28px Arial";ctx.fillStyle="#cbd9b8";ctx.fillText("✓ "+copy.verified,76,Math.min(y,1490));}
  // Lower area stays clear of Story controls; QR is a real URL, not a fake button.
  ctx.fillStyle="#cbd9b8";ctx.fillRect(74,1510,932,2);
  if(qr){ctx.fillStyle="#fff";ctx.fillRect(74,1540,166,166);ctx.drawImage(qr,74,1540,166,166);}
  ctx.fillStyle="#f5f3e9";ctx.font="bold 35px Arial";ctx.fillText(type==="host"?copy.profile:copy.offer,264,1604,740);
  ctx.font="30px Arial";ctx.fillText("meetoutdoors.app",264,1656);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("PNG unavailable")),"image/png"));
  return {file:new File([blob],"meetoutdoors-story.png",{type:"image/png"}), fallback:!photo&&!portrait};
}
function directLink(url) {
  const u=new URL(url || window.location.pathname,"https://www.meetoutdoors.app");
  const clean=new URL(u.pathname,"https://www.meetoutdoors.app");
  clean.searchParams.set("utm_source","share_studio");
  clean.searchParams.set("utm_medium","social");
  return clean.toString();
}

export default function ShareSheet({type="host",title,image,avatar,location,subtitle,organizer,verified=false,url,triggerClassName="moShareTrigger",triggerEyebrow="",triggerLabel}) {
  const {language}=useLanguage();
  const copy=labels[language] || labels.sr;
  const [open,setOpen]=useState(false);
  const [notice,setNotice]=useState("");
  const [card,setCard]=useState(null);
  const [preview,setPreview]=useState("");
  const [failed,setFailed]=useState(false);
  const qrRef=useRef(null);
  const shareUrl=useMemo(()=>directLink(url),[url]);
  const shareText=[title,location,subtitle].filter(Boolean).join(" · ");
  useEffect(()=>{
    if(!open)return;
    let active=true, objectUrl="";
    setCard(null);setPreview("");setFailed(false);setNotice("");
    makeCard({type,title,image,avatar,location,subtitle,organizer,verified,copy,qr:qrRef.current}).then(result=>{
      if(!active)return;
      objectUrl=URL.createObjectURL(result.file);setPreview(objectUrl);setCard(result.file);
      if(result.fallback)setNotice(copy.fallback);
    }).catch(()=>{if(active)setFailed(true);});
    function key(e){if(e.key==="Escape")setOpen(false);}
    document.addEventListener("keydown",key);
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);document.removeEventListener("keydown",key);};
  },[open,type,title,image,avatar,location,subtitle,organizer,verified,copy,shareUrl]);
  async function copyLink(){
    try{await navigator.clipboard.writeText(shareUrl);setNotice(copy.copied);}
    catch{setNotice(copy.copyError);}
  }
  function saveCard(){
    if(!card)return;
    const a=document.createElement("a");a.href=preview;a.download=card.name;document.body.appendChild(a);a.click();a.remove();setNotice(copy.saved);
  }
  async function shareCard(){
    if(!card)return;
    const data={files:[card],title:title || "MeetOutdoors",text:shareText+" \n"+shareUrl};
    try{
      if(navigator.share && navigator.canShare && navigator.canShare(data)){await navigator.share(data);return;}
      if(navigator.share && navigator.canShare && navigator.canShare({files:[card]})){await navigator.share({files:[card]});return;}
    }catch(e){if(e.name==="AbortError")return;}
    saveCard();
  }
  async function shareLink(){
    try{if(navigator.share){await navigator.share({title:title || "MeetOutdoors",text:shareText,url:shareUrl});return;}}
    catch(e){if(e.name==="AbortError")return;}
    await copyLink();
  }
  return <>
    <button type="button" className={triggerClassName} style={triggerClassName==="moShareTrigger"?{display:"inline-flex",alignItems:"center",gap:9,border:"1px solid #b9cbbd",background:"#233d32",color:"white",borderRadius:13,padding:"12px 18px",cursor:"pointer",margin:"12px 0"}:undefined} onClick={()=>setOpen(true)}><Share2 size={17}/><div>{triggerEyebrow&&<small>{triggerEyebrow}</small>}<strong>{language==="sr"?(triggerLabel || copy.share):copy.share}</strong></div></button>
    {open&&createPortal(<div className="moStudioOverlay" onClick={()=>setOpen(false)}>
      <section className="moStudio" role="dialog" aria-modal="true" aria-label={copy.heading} onClick={e=>e.stopPropagation()}>
        <header><div><small>MEETOUTDOORS · SHARE STUDIO</small><h2>{copy.heading}</h2></div><button type="button" aria-label={copy.close} onClick={()=>setOpen(false)}><X size={20}/></button></header>
        <div style={{position:"absolute",left:-10000,top:0}} aria-hidden="true"><QRCodeCanvas ref={qrRef} value={shareUrl} size={256} level="M" marginSize={4}/></div>
        <div className="moStudioBody">
          <div className="moStudioPreview">{preview?<img src={preview} alt={title}/>:<span role="status">{failed?copy.error:copy.loading}</span>}</div>
          <div className="moStudioActions">
            <p className="moStudioHint"><Instagram size={20}/> <strong>{copy.story}</strong><br/>{copy.hint}</p>
            <button type="button" onClick={copyLink}><Link2 size={18}/>{copy.copy}</button>
            <button type="button" disabled={!card} onClick={shareCard}><Share2 size={18}/>{copy.native}</button>
            <button type="button" disabled={!card} onClick={saveCard}><Download size={18}/>{copy.download}</button>
            <a href={"https://wa.me/?text="+encodeURIComponent(shareText+"\n"+shareUrl)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/>WhatsApp · {copy.link}</a>
            <a href={"https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(shareUrl)} target="_blank" rel="noopener noreferrer">Facebook · {copy.link}</a>
            <button type="button" onClick={shareLink}><Share2 size={18}/>{copy.link}</button>
            <p className="moStudioHint">{copy.choose}</p>
            <input aria-label={copy.link} value={shareUrl} readOnly onFocus={e=>e.target.select()}/>
          </div>
        </div>
        {notice&&<p className="moStudioNotice" role="status">{notice}</p>}
      </section>
      <style>{`
      .moShareTrigger{display:inline-flex;align-items:center;gap:9px;border:1px solid #b9cbbd;background:#233d32;color:white;border-radius:13px;padding:12px 18px;cursor:pointer;font:inherit;margin:12px 0}
      .moStudioOverlay{position:fixed;inset:0;z-index:100000;background:#0c1a14b8;display:grid;place-items:center;padding:12px;font-family:Arial,sans-serif;box-sizing:border-box}
      .moStudio{width:min(720px,100%);max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;border:1px solid #526b5e;border-radius:24px;background:#233d32;color:#fff;padding:20px;box-shadow:0 24px 70px #0005}
      .moStudio header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}.moStudio header small{font-size:11px;letter-spacing:1.7px;color:#cbd9b8}.moStudio header h2{margin:6px 0;font-size:25px;color:white}.moStudio header button{background:transparent;border:0;color:white;cursor:pointer}
      .moStudioBody{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:18px;align-items:start}.moStudioPreview{aspect-ratio:9/16;border-radius:15px;overflow:hidden;background:#142b21;display:grid;place-items:center;text-align:center}.moStudioPreview img{width:100%;height:100%;object-fit:contain}.moStudioPreview span{padding:12px}
      .moStudioActions{display:grid;gap:8px;min-width:0}.moStudioActions button,.moStudioActions a{display:flex;align-items:center;gap:9px;min-height:42px;box-sizing:border-box;border:1px solid #8ca292;border-radius:11px;background:#f4f5ef;color:#233d32;padding:10px 12px;text-decoration:none;text-align:left;font:600 14px Arial;cursor:pointer}.moStudioActions button:disabled{opacity:.45;cursor:wait}.moStudioActions input{width:100%;box-sizing:border-box;border:1px solid #8ca292;border-radius:8px;background:#fff;color:#233d32;padding:10px;font:13px Arial}.moStudioHint{font-size:13px;line-height:1.5;color:#e1e9dc;margin:0 0 5px}.moStudioHint svg{vertical-align:middle;margin-right:4px}.moStudioNotice{font-size:13px;color:#e4f0da;margin:12px 0 0}
      @media(max-width:600px){.moStudio{padding:14px}.moStudioBody{grid-template-columns:1fr}.moStudioPreview{width:min(210px,75%);margin:auto}.moStudioOverlay{place-items:end center}}
      `}</style>
    </div>,document.body)}
  </>;
}
