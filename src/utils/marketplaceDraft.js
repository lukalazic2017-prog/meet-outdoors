// Temporary same-tab draft for email/Google login and onboarding. Never auto-submit.
const key="meetoutdoors.marketplaceDraft.v1";
const ttl=30*60*1000;
export function clearMarketplaceDraft(){try{sessionStorage.removeItem(key);}catch{}}
export function rememberMarketplaceDraft(form){
 try{const data=Object.fromEntries(Object.entries(form||{}).filter(([k,v])=>typeof v==="string"&&k.length<40&&v.length<=5000));sessionStorage.setItem(key,JSON.stringify({data,at:Date.now()}));}catch{}
}
export function readMarketplaceDraft(){
 try{const value=JSON.parse(sessionStorage.getItem(key)||"null");const age=Date.now()-value?.at;if(!value||!Number.isFinite(age)||age<0||age>ttl||!value.data||typeof value.data!=="object"){clearMarketplaceDraft();return null;}return value.data;}catch{return null;}
}
