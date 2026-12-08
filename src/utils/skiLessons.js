export const SKI_CATEGORY = "Ski časovi";
export const skiChoices = {
  discipline: [["skiing","Skijanje"],["snowboarding","Snowboard"],["both","Skijanje i snowboard"]],
  format: [["individual","Individualni"],["group","Grupni"],["both","Individualni i grupni"]],
  audience: [["children","Deca"],["adults","Odrasli"],["all","Deca i odrasli"]],
  level: [["beginner","Početnici"],["intermediate","Srednji nivo"],["advanced","Napredni"],["all","Svi nivoi"]],
};
export const skiDays = ["Pon","Uto","Sre","Čet","Pet","Sub","Ned"];
export const skiDefaults = {discipline:"skiing",format:"both",audience:"all",level:"all",instructor:"",qualification:"",days:[],start:"",end:""};
export const isSki = row => row?.category===SKI_CATEGORY && (row.offer_type||row.kind)==="service";
export function skiLessonPayload(value) {
  const v={...skiDefaults,...value};
  for(const key of Object.keys(skiChoices)) if(!skiChoices[key].some(([code])=>code===v[key])) throw Error("Izaberi ispravna podešavanja ski časova.");
  const days=[...new Set(v.days||[])].sort((a,b)=>a-b);
  if(days.some(d=>!Number.isInteger(d)||d<1||d>7))throw Error("Izaberi ispravne dane.");
  const time=/^([01]\d|2[0-3]):[0-5]\d$/;
  if(days.length&&(!time.test(v.start)||!time.test(v.end)||v.end<=v.start))throw Error("Unesi ispravan raspon sati za izabrane dane.");
  return {...Object.fromEntries(Object.keys(skiChoices).map(k=>[k,v[k]])),instructor:String(v.instructor||"").trim().slice(0,120),qualification:String(v.qualification||"").trim().slice(0,240),days,start:days.length?v.start:"",end:days.length?v.end:""};
}
export const skiLabel=(key,value)=>skiChoices[key]?.find(([id])=>id===value)?.[1]||"";
export function skiRequestTitle(form) {
  return [form.skiDiscipline==="snowboarding"?"Snowboard časovi":"Časovi skijanja",skiLabel("format",form.skiFormat),skiLabel("audience",form.skiAudience),skiLabel("level",form.skiLevel),form.skiSessions?form.skiSessions+" časova":"",form.skiDuration?form.skiDuration+" min po času":""].filter(Boolean).join(" · ");
}
