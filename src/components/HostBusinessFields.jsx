import React from "react";
import { Localized } from "../i18n";

export const HOST_ENTITIES = [
  ["independent","Samostalni domaćin","Radiš samostalno."],
  ["organization","Organizacija ili kompanija","Škola, agencija, centar ili kompanija."],
  ["association","Klub ili udruženje","Sportsko ili planinarsko društvo."],
];
export const HOST_SPECIALTIES = [
  ["ski_school","Ski škola",["service"],"organization"],
  ["ski_instructor","Instruktor skijanja",["service"]],
  ["guide","Planinarski ili drugi vodič",["adventures","service"]],
  ["mountaineering_club","Planinarsko društvo",["adventures","service"],"association"],
  ["adventure_operator","Organizator avantura",["adventures"]],
  ["accommodation","Smeštaj u prirodi",["accommodation"]],
  ["equipment_rental","Iznajmljivanje opreme ili vozila",["rental"]],
  ["other_service","Ostale outdoor usluge",["service"]],
];
const DEFAULT_ENTITY={ski_school:"organization",mountaineering_club:"association",adventure_operator:"organization"};
const LABELS={ski_school:["Ski school","Skischule"],ski_instructor:["Ski instructor","Skilehrer"],guide:["Mountain or other guide","Bergführer oder Guide"],mountaineering_club:["Mountaineering club","Bergsportverein"],adventure_operator:["Adventure operator","Outdoor-Veranstalter"],accommodation:["Nature accommodation","Unterkunft in der Natur"],equipment_rental:["Equipment or vehicle rental","Ausrüstungs- oder Fahrzeugverleih"],other_service:["Other outdoor services","Andere Outdoor-Dienstleistungen"]};
export function hostTypeLabel(id,language="sr"){
 const item=HOST_SPECIALTIES.find(x=>x[0]===id);
 return !item?"":language==="en"?LABELS[id][0]:language==="de"?LABELS[id][1]:item[1];
}
export function hostTypeDefaults(id){
 const item=HOST_SPECIALTIES.find(x=>x[0]===id);
 if(!item)return {};
 return {host_entity_type:item[3]||DEFAULT_ENTITY[id]||"independent",host_specialties:[id],host_purposes:[...item[2]],activities:id==="ski_school"||id==="ski_instructor"?["Skiing"]:id==="mountaineering_club"?["Hiking"]:[]};
}
export function classificationValid(form) {
 const entity=form.host_entity_type;
 const specialties=form.host_specialties||[];
 const purposes=form.host_purposes||[];
 return HOST_ENTITIES.some(([id])=>id===entity)&&specialties.length>0&&purposes.length>0&&
 purposes.every(p=>specialties.some(id=>HOST_SPECIALTIES.some(([key,,categories])=>key===id&&categories.includes(p))))&&
 specialties.every(id=>{const item=HOST_SPECIALTIES.find(([key])=>key===id);return item&&(!item[3]||item[3]===entity)&&item[2].some(p=>purposes.includes(p));});
}
const ACTIVITIES=["Hiking","Camping","Rafting","Cycling","Running","Basketball","Tennis","Fishing","Quad","Paragliding","Skiing","Archery","Boat rides"];
export default function HostBusinessFields({form,setForm}) {
 const selected=form.host_specialties||[];
 const primary=selected[0]||"";
 const [changing,setChanging]=React.useState(false);
 function changeTypes(f,ids,entity){
  const items=ids.map(id=>HOST_SPECIALTIES.find(x=>x[0]===id)).filter(Boolean);
  const forced=items.find(x=>x[3])?.[3];
  const nextEntity=forced||entity||DEFAULT_ENTITY[ids[0]]||"independent";
  const valid=items.filter(x=>!x[3]||x[3]===nextEntity);
  const allowed=valid.flatMap(x=>x[2]);
  const previous=(f.host_purposes||[]).filter(p=>allowed.includes(p));
  const newPurposes=valid.flatMap(x=>!(f.host_specialties||[]).includes(x[0])||!x[2].some(p=>previous.includes(p))?x[2]:[]);
  const activities=[...new Set([...(f.activities||[]),...valid.filter(x=>!(f.host_specialties||[]).includes(x[0])).flatMap(x=>hostTypeDefaults(x[0]).activities||[])])];
  return {...f,host_entity_type:nextEntity,host_specialties:valid.map(x=>x[0]),host_purposes:[...new Set([...previous,...newPurposes])],activities};
 }
 function choosePrimary(id){
  if(!id)return;
  setChanging(false);
  setForm(f=>{const existing=f.host_specialties||[];const item=HOST_SPECIALTIES.find(x=>x[0]===id);const entity=item?.[3]||f.host_entity_type||DEFAULT_ENTITY[id]||"independent";return changeTypes(f,[id,...existing.filter(x=>x!==id)],entity);});
 }
 const forced=selected.some(id=>HOST_SPECIALTIES.find(x=>x[0]===id)?.[3]);
 return <section className="formSection" aria-labelledby="mo-business-type">
  <div className="formSectionHeading"><div><small>MEETOUTDOORS BUSINESS</small><h2 id="mo-business-type"><Localized text="Čime se baviš?"/></h2><p><Localized text="Izaberi glavni tip poslovanja. Vrste ponuda i poslovni panel se automatski prilagođavaju."/></p></div></div>
  {primary&&!changing?<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:14,border:"1px solid #dce5e1",borderRadius:12}}><strong><Localized text={hostTypeLabel(primary)}/></strong><button type="button" onClick={()=>setChanging(true)} style={{border:0,background:"transparent",color:"#233d32",fontWeight:700,cursor:"pointer"}}><Localized text="Promeni"/></button></div>:<div className="hostPurposeGrid" role="group" aria-label="Glavna delatnost">
    {HOST_SPECIALTIES.map(item=><button key={item[0]} type="button" aria-pressed={primary===item[0]} onClick={()=>choosePrimary(item[0])} className={"hostPurposeCard "+(primary===item[0]?"selected":"")}><span className="hostPurposeCopy"><strong><Localized text={item[1]}/></strong></span></button>)}
  </div>}
  {primary&&<details style={{marginTop:14,padding:12,border:"1px solid #dce5e1",borderRadius:12}}>
   <summary style={{cursor:"pointer",fontWeight:650}}><Localized text="Dodatne delatnosti i podaci (opciono)"/> {selected.length>1?"("+ (selected.length-1)+")":""}</summary>
   <div style={{display:"grid",gap:10,marginTop:12}}>
    {!forced&&<label><Localized text="Oblik poslovanja"/><select value={form.host_entity_type||"independent"} onChange={e=>setForm(f=>changeTypes(f,f.host_specialties||[],e.target.value))} style={{display:"block",width:"100%",padding:10,marginTop:4}}>{HOST_ENTITIES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
    <div className="hostPurposeGrid">{HOST_SPECIALTIES.filter(x=>x[0]!==primary&&(!x[3]||x[3]===form.host_entity_type)).map(item=><button key={item[0]} type="button" aria-pressed={selected.includes(item[0])} className={"hostPurposeCard "+(selected.includes(item[0])?"selected":"")} onClick={()=>setForm(f=>changeTypes(f,(f.host_specialties||[]).includes(item[0])?(f.host_specialties||[]).filter(x=>x!==item[0]):[...(f.host_specialties||[]),item[0]],f.host_entity_type))}><span className="hostPurposeCopy"><strong><Localized text={item[1]}/></strong></span></button>)}</div>
    {(form.host_purposes||[]).includes("adventures")&&<div><p><Localized text="Aktivnosti (pomažu klijentima da te pronađu)"/></p><div className="activityGrid">{ACTIVITIES.map(activity=><button type="button" key={activity} aria-pressed={(form.activities||[]).includes(activity)} className={"activityButton "+((form.activities||[]).includes(activity)?"selected":"")} onClick={()=>setForm(f=>({...f,activities:(f.activities||[]).includes(activity)?f.activities.filter(x=>x!==activity):[...(f.activities||[]),activity]}))}><Localized text={activity}/></button>)}</div></div>}
   </div>
  </details>}
 </section>;
}
