import React from "react";
import { Snowflake, Clock, Users, GraduationCap } from "lucide-react";
import { skiChoices, skiDefaults, skiDays, skiLabel } from "../utils/skiLessons";
import "./SkiLessonFields.css";

const labels={discipline:"Disciplina",format:"Tip časa",audience:"Za koga",level:"Nivo znanja"};
export default function SkiLessonFields({value,onChange,variant=false}){
  const v={...skiDefaults,...value};
  const set=(key,val)=>onChange({...v,[key]:val});
  return <fieldset className="ski-editor"><legend><Snowflake size={17}/> {variant?"Detalji ovog ski paketa":"Ski škola / instruktor"}</legend>
    <p>Jasno predstavi kome su časovi namenjeni. Termin i cena se podešavaju kroz postojeći sistem rezervacija.</p>
    <div className="ski-grid">{Object.entries(skiChoices).map(([key,choices])=><label key={key}>{labels[key]}<select value={v[key]} onChange={e=>set(key,e.target.value)}>{choices.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>)}
      </div><details style={{marginTop:10}}><summary style={{cursor:"pointer",fontWeight:650}}>Dodatni javni podaci (opciono)</summary><div className="ski-grid"><label>Ime instruktora (opciono)<input maxLength={120} value={v.instructor} onChange={e=>set("instructor",e.target.value)} placeholder="Ime ili naziv škole"/></label>
      <label>Kvalifikacija (opciono)<input maxLength={240} value={v.qualification} onChange={e=>set("qualification",e.target.value)} placeholder="Licenca, sertifikat, iskustvo"/></label>
    </div>
    <small>Ime i kvalifikacija su navodi domaćina, ne potvrda licence.</small></details>
    <details open={v.days.length?true:undefined} style={{marginTop:10}}><summary style={{cursor:"pointer",fontWeight:650}}>Posebno ograničenje dana za ovu ponudu (opciono)</summary><p>Uobičajeni raspored podesi u kalendaru rezervacija ili kod instruktora. Ovo je dodatno ograničenje samo za ovu ponudu.</p>
    <div className="ski-days">{skiDays.map((day,i)=><button type="button" className={v.days.includes(i+1)?"selected":""} aria-pressed={v.days.includes(i+1)} key={day} onClick={()=>set("days",v.days.includes(i+1)?v.days.filter(d=>d!==i+1):[...v.days,i+1])}>{day}</button>)}</div>
    {v.days.length>0&&<div className="ski-grid"><label>Od<input type="time" required value={v.start} onChange={e=>set("start",e.target.value)}/></label><label>Do<input type="time" required value={v.end} onChange={e=>set("end",e.target.value)}/></label></div>}
    </details>
  </fieldset>;
}
export function SkiLessonSummary({lesson,compact=false}){
  if(!lesson)return null;
  return <section className={"ski-summary"+(compact?" compact":"")}>
    {!compact&&<header><Snowflake size={24}/><div><small>ZIMSKI DOŽIVLJAJ</small><h2>Časovi po tvojoj meri</h2></div></header>}
    <div className="ski-tags">{Object.keys(skiChoices).map(key=><span key={key}>{skiLabel(key,lesson[key])}</span>)}</div>
    {!!lesson.days?.length&&<p><Clock size={16}/> {lesson.days.map(d=>skiDays[d-1]).join(", ")} · {lesson.start}–{lesson.end} (lokalno vreme)</p>}
    {lesson.instructor&&<p><Users size={16}/> {lesson.instructor}</p>}
    {lesson.qualification&&<p><GraduationCap size={16}/> {lesson.qualification} <small>· prema navodu domaćina</small></p>}
  </section>;
}
