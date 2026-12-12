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
const DETAILS={"ski_instructor":["Disciplina skijanja ili snowboarda","Nivoi polaznika i stručne kvalifikacije"],"ski_school":["Programi škole i discipline","Nivoi polaznika, organizacija instruktora"],"guide":["Vrste vođenja i tereni","Iskustvo i kvalifikacije vodiča"],"mountaineering_club":["Vrste planinarskih aktivnosti","Organizacija tura i vodiča"],"adventure_operator":["Vrste avantura","Način organizacije i bezbednosna oprema"],"accommodation":["Vrste smeštaja","Sadržaji i uslovi boravka"],"equipment_rental":["Vrste opreme ili vozila","Način preuzimanja, vraćanja i pravila najma"],"other_service":["Vrste usluga","Način pružanja usluga i uslovi"]};
export function classificationValid(form) {
  const entity=form.host_entity_type;
  const specialties=form.host_specialties||[];
  const purposes=form.host_purposes||[];
  const details=form.host_business_details||{};
  const validDetails=specialties.every(id=>{const d=details[id]||{};return typeof d.focus==="string"&&d.focus.trim().length>=3&&d.focus.trim().length<=300&&typeof d.practice==="string"&&d.practice.trim().length>=3&&d.practice.trim().length<=500;});
  const covered=purposes.every(p=>specialties.some(id=>HOST_SPECIALTIES.some(([key,,categories])=>key===id&&categories.includes(p))));
  return validDetails&&covered&&HOST_ENTITIES.some(([id])=>id===entity)&&specialties.length>0&&specialties.every(id=>{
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
  const setDetail=(id,key,value)=>setForm(f=>({...f,host_business_details:{...f.host_business_details,[id]:{...(f.host_business_details||{})[id],[key]:value}}}));
  return <section className="formSection" aria-labelledby="mo-business-type">
    <div className="formSectionHeading"><div><small>MEETOUTDOORS BUSINESS</small><h2 id="mo-business-type"><Localized text="Kako posluješ?"/></h2><p><Localized text="Izaberi oblik poslovanja i sve delatnosti kojima se baviš."/></p></div></div>
    <div role="group" aria-label="Oblik poslovanja" style={{display:"grid",gap:10}}>
      {HOST_ENTITIES.map(([id,title,description])=><button key={id} type="button" aria-pressed={form.host_entity_type===id} onClick={()=>choose(id)} className={"hostPurposeCard "+(form.host_entity_type===id?"selected":"")}><span className="hostPurposeCopy"><strong><Localized text={title}/></strong><small><Localized text={description}/></small></span></button>)}
    </div>
    {form.host_entity_type&&<div style={{marginTop:20}}><h3><Localized text="Delatnosti"/></h3><p><Localized text="Možeš izabrati više delatnosti."/></p><div className="hostPurposeGrid" role="group" aria-label="Delatnosti domaćina">
      {HOST_SPECIALTIES.filter(x=>!x[3]||x[3]===form.host_entity_type).map(item=><button key={item[0]} type="button" aria-pressed={selected.includes(item[0])} onClick={()=>toggle(item)} className={"hostPurposeCard "+(selected.includes(item[0])?"selected":"")}><span className="hostPurposeCopy"><strong><Localized text={item[1]}/></strong></span></button>)}
    </div></div>}
    {selected.map(id=>{const labels=DETAILS[id];const title=HOST_SPECIALTIES.find(x=>x[0]===id)?.[1];const d=form.host_business_details?.[id]||{};if(!labels)return null;return <div key={id} style={{marginTop:16,padding:16,border:"1px solid #dce5e1",borderRadius:14,display:"grid",gap:12}}><h3><Localized text={title}/></h3><label style={{display:"grid",gap:6}}><Localized text={labels[0]}/><textarea rows={2} minLength={3} maxLength={300} required value={d.focus||""} onChange={e=>setDetail(id,"focus",e.target.value)}/></label><label style={{display:"grid",gap:6}}><Localized text={labels[1]}/><textarea rows={3} minLength={3} maxLength={500} required value={d.practice||""} onChange={e=>setDetail(id,"practice",e.target.value)}/></label><small><Localized text="Unesi opis poslovanja bez privatnih podataka. Kvalifikacije predstavljaju navod domaćina, ne potvrdu licence."/></small></div>;})}
  </section>;
}
