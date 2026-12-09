// Agent output is a draft, never authority to publish. Each category has its own demand.
export const planLabels={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
export function agentPlanParts(turn,originalText=""){
 const needs=turn?.needs||{};
 const activity=String(turn?.activity||"").trim();
 const winter=/^(skiing|snowboarding)$/i.test(activity);
 const selected=Object.keys(planLabels).filter(k=>needs[k]===true&&!(k==="adventure"&&winter&&needs.service));
 const people=Number(turn?.people_count)||1;
 return selected.map(type=>{
  const detail=type==="accommodation"?null:type==="service"?(turn.service_activity||(winter?(activity==="snowboarding"?"Časovi snowboarda":"Časovi skijanja"):null)):type==="rental"?(turn.rental_activity||(winter?(activity==="snowboarding"?"Snowboard oprema":"Ski oprema"):activity)):activity;
  return {type,activity:detail||null,people,budget:selected.length===1&&turn.budget_per_person!=null?Number(turn.budget_per_person):null,difficulty:type==="adventure"?turn.difficulty||null:null,notes:originalText||null};
 });
}
export function agentPlanValid(parts){
 return parts.length>0&&parts.every(p=>p.type==="accommodation"||Boolean(p.activity&&p.activity!=="other"));
}
export function combineAgentMatches(results,parts,guest){
 const hosts=new Map();
 const missing=[];
 let count=0;
 results.forEach((r,i)=>{
   const type=parts[i].type;
   const n=Number(r?.count)||0;
   if(!n)missing.push(type);
   count+=n;
   for(const h of r?.hosts||[]){
      const previous=hosts.get(h.host_id)||{...h,capabilities:[]};
      if(!previous.capabilities.includes(type))previous.capabilities.push(type);
      hosts.set(h.host_id,previous);
   }
 });
 const list=[...hosts.values()].map(h=>({...h,covers_everything:h.capabilities.length===parts.length})).sort((a,b)=>b.capabilities.length-a.capabilities.length);
 return {count:guest?count:list.length,hosts:list,missing_needs:missing};
}
