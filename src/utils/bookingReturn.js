// Only first-party listing routes are accepted. Never redirect to an arbitrary URL.
const key="meetoutdoors.bookingReturn.v1";
const ttl=15*60*1000;
export function validBookingReturn(value){
 return typeof value==="string"&&value.length<=2048&&Array.from(value).every(c=>c.charCodeAt(0)>=32)&&(value==="/staff"||/^\/(event|accommodation|service|rental)\/\d+(\?[^#\\]*)?(#(?:event-booking|booking))?$/.test(value))?value:null;
}
export function clearBookingReturn(){try{sessionStorage.removeItem(key);}catch{}}
export function rememberBookingReturn(value){
 clearBookingReturn();const path=validBookingReturn(value);if(!path)return;
 try{sessionStorage.setItem(key,JSON.stringify({path,at:Date.now()}));}catch{}
}
export function consumeBookingReturn(){
 try{const raw=sessionStorage.getItem(key);clearBookingReturn();if(!raw)return null;const item=JSON.parse(raw);const age=Date.now()-item.at;return Number.isFinite(age)&&age>=0&&age<=ttl?validBookingReturn(item.path):null;}catch{return null;}
}
