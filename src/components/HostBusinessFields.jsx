import React from "react";
import { Localized } from "../i18n";

export const HOST_ENTITIES = [
  ["independent","Samostalni domaćin","Radiš samostalno kao instruktor, vodič ili pružalac usluga."],
  ["organization","Organizacija ili kompanija","Škola, agencija, centar, hotel ili drugi poslovni subjekt."],
  ["association","Klub ili udruženje","Planinarsko društvo, sportski klub ili drugo udruženje."],
];
export const HOST_SPECIALTIES = [
  ["ski_instructor","Instruktor skijanja",["service"]],
  ["ski_school","Ski škola",["service"],"organization"],
  ["guide","Vodič",["adventures","service"]],
  ["mountaineering_club","Planinarsko društvo",["adventures","service"],"association"],
  ["adventure_operator","Organizator avantura",["adventures"]],
  ["accommodation","Smeštaj",["accommodation"]],
  ["equipment_rental","Iznajmljivanje opreme ili vozila",["rental"]],
  ["other_service","Ostale outdoor usluge",["service"]],
];
export function classificationValid(form) {
  const entity=form.host_entity_type;
  const specialties=form.host_specialties||[];
  const purposes=form.host_purposes||[];
  return HOST_ENTITIES.some(([id])=>id===entity)&&specialties.length>0&&specialties.every(id=>{
    const item=HOST_SPECIALTIES.find(([key])=>key===id);
    return item&&(!item[3]||item[3]===entity)&&item[2].some(p=>purposes.includes(p));
  });
}
export default function HostBusinessFields({form,setForm}) {
  const selected=form.host_specialties||[];
  const choose=entity=>setForm(f=>({...f,host_entity_type:entity,host_specialties:(f.host_specialties||[]).filter(id=>HOST_SPECIALTIES.some(x=>x[0]===id&&(!x[3]||x[3]===entity)))}));
  const toggle=item=>setForm(f=>{
    const current=f.host_specialties||[];
    const active=current.includes(item[0]);
    const purposes=f.host_purposes||[];
    return {...f,host_specialties:active?current.filter(x=>x!==item[0]):[...current,item[0]],host_purposes:active||item[2].some(p=>purposes.includes(p))?purposes:[...purposes,item[2][0]]};
  });
  return <section className="formSection" aria-labelledby="mo-business-type">
    <div className="formSectionHeading"><div><small>MEETOUTDOORS BUSINESS</small><h2 id="mo-business-type"><Localized text="Kako posluješ?"/></h2><p><Localized text="Izaberi oblik poslovanja i sve delatnosti kojima se baviš."/></p></div></div>
    <div role="group" aria-label="Oblik poslovanja" style={{display:"grid",gap:10}}>
      {HOST_ENTITIES.map(([id,title,description])=><button key={id} type="button" aria-pressed={form.host_entity_type===id} onClick={()=>choose(id)} className={"hostPurposeCard "+(form.host_entity_type===id?"selected":"")}><span className="hostPurposeCopy"><strong><Localized text={title}/></strong><small><Localized text={description}/></small></span></button>)}
    </div>
    {form.host_entity_type&&<div style={{marginTop:20}}><h3><Localized text="Delatnosti"/></h3><p><Localized text="Možeš izabrati više delatnosti."/></p><div className="hostPurposeGrid" role="group" aria-label="Delatnosti domaćina">
      {HOST_SPECIALTIES.filter(x=>!x[3]||x[3]===form.host_entity_type).map(item=><button key={item[0]} type="button" aria-pressed={selected.includes(item[0])} onClick={()=>toggle(item)} className={"hostPurposeCard "+(selected.includes(item[0])?"selected":"")}><span className="hostPurposeCopy"><strong><Localized text={item[1]}/></strong></span></button>)}
    </div></div>}
  </section>;
}
