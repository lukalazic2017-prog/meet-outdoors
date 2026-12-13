// Server-only worker. Cron uses a short-lived, single-use authorization token.
const url=Deno.env.get("SUPABASE_URL")||"";
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const key=Deno.env.get("RESEND_API_KEY")||"";
const from=Deno.env.get("BOOKING_EMAIL_FROM")||Deno.env.get("INVOICE_EMAIL_FROM")||"";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const escape=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));
const labels:Record<string,string>={pending:"Zahtev za rezervaciju je primljen",approved:"Rezervacija je potvrđena",confirmed:"Rezervacija je potvrđena",cancelled:"Rezervacija je otkazana",rejected:"Zahtev je odbijen",expired:"Zahtev je istekao"};
const category:Record<string,string>={adventure:"Avantura",accommodation:"Smeštaj",service:"Usluga",rental:"Iznajmljivanje"};
async function rpc(name:string,body:unknown={}){
 const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("database_"+name+"_"+r.status);
 return r.json();
}
function message(d:any,role:string){
 const title=labels[d.status]||"Obaveštenje o rezervaciji";
 const format=(v:any)=>{if(!v)return "—";try{return new Intl.DateTimeFormat("sr-Latn-RS",{dateStyle:"medium",timeStyle:"short",timeZone:d.timezone||"Europe/Belgrade"}).format(new Date(v));}catch{return String(v);}};
 const link="https://www.meetoutdoors.app/"+(role==="host"?"host-bookings":"my-bookings")+"#booking-"+encodeURIComponent(d.id);
 const values=[["Broj rezervacije",d.confirmation_code],["Kategorija",category[d.category]||d.category],["Ponuda",d.title],["Domaćin",d.host_name],["Lokacija",d.location],["Početak",format(d.start_at)],["Završetak",format(d.end_at)],["Broj osoba",d.guests],["Količina",d.quantity],["Ukupno",d.total==null?"Na upit":String(d.total)+" "+d.currency]];
 if(d.status==="pending")values.push(["Rok odgovora",format(d.response_deadline_at)]);
 const confirmed=["confirmed","approved"].includes(d.status);
 const info=confirmed?"Kontakt i detalje rezervacije pronađite u svom nalogu. Plaćanje se vrši direktno domaćinu.":d.status==="pending"?"Ovo nije konačna potvrda rezervacije.":"Proverite aktuelno stanje u svom nalogu.";
 return {subject:"MeetOutdoors — "+title+" · "+String(d.confirmation_code).replace(/[\r\n]/g,""),text:[title,...values.map(([a,b])=>a+": "+(b??"—")),info,link].join("\n"),html:'<div style="background:#f2f5ef;padding:24px;font-family:Arial,sans-serif;color:#233d32"><div style="max-width:600px;margin:auto;background:white;border-radius:16px;overflow:hidden"><div style="background:#233d32;color:white;padding:24px;text-align:center;font-size:26px;font-weight:bold">MeetOutdoors</div><div style="padding:24px"><h1 style="font-size:24px">'+escape(title)+'</h1><table width="100%" cellpadding="8" style="border-collapse:collapse">'+values.map(([a,b])=>'<tr><td style="border-bottom:1px solid #e1e8df">'+escape(a)+'</td><td align="right" style="border-bottom:1px solid #e1e8df"><strong>'+escape(b??"—")+'</strong></td></tr>').join("")+'</table><p>'+escape(info)+'</p><p><a style="display:block;text-align:center;padding:15px;background:#233d32;color:white;border-radius:10px;text-decoration:none" href="'+escape(link)+'">Otvori rezervaciju</a></p></div></div></div>'};
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 if(!url||!service)return reply({error:"not_configured"},503);
 let purpose="run";
 if(req.headers.get("authorization")!=="Bearer "+service){
  const token=req.headers.get("X-Booking-Dispatch")||"";
  if(!/^[0-9a-f]{64}$/.test(token))return reply({error:"unauthorized"},401);
  try{purpose=await rpc("consume_booking_email_dispatch",{p_token:token});}catch{return reply({error:"authorization_failed"},503);}
  if(purpose!=="run"&&purpose!=="probe")return reply({error:"unauthorized"},401);
 }
 if(!key||!from)return reply({error:"not_configured"},503);
 if(purpose==="probe"){
  try{
   const demo={id:"test",confirmation_code:"MO-TEST",status:"confirmed",category:"rental",title:"TEST — provera slanja",host_name:"MeetOutdoors",location:"Test",guests:1,quantity:1,total:0,currency:"RSD"};
   const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"meetoutdoors-booking-probe-"+crypto.randomUUID()},body:JSON.stringify({from,to:["delivered@resend.dev"],...message(demo,"guest")}),signal:AbortSignal.timeout(15000)});
   const result=await response.json().catch(()=>null);
   return response.ok&&typeof result?.id==="string"?reply({probe:"accepted"}):reply({probe:"failed",provider_status:response.status},502);
  }catch{return reply({probe:"failed"},502);}
 }
 try{
  let processed=0;
  // Bounded batch; do not log or return recipients or documents.
  for(let i=0;i<5;i++){
   const job=await rpc("claim_booking_email");if(!job)break;
   let outcome="retry",providerId=null,errorCode="provider_uncertain";
   try{
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"meetoutdoors-booking-"+job.id},body:JSON.stringify({from,to:[job.recipient],...message(job.document,job.recipient_role)}),signal:AbortSignal.timeout(15000)});
    const result=await response.json().catch(()=>null);
    if(response.ok&&typeof result?.id==="string"){outcome="accepted";providerId=result.id;errorCode=null;}
    else {outcome=response.status>=500||[408,409,425,429].includes(response.status)||response.ok?"retry":"failed";errorCode="provider_http_"+response.status;}
   }catch{}
   if(await rpc("finish_booking_email",{p_id:job.id,p_lease:job.lease,p_outcome:outcome,p_provider_id:providerId,p_error_code:errorCode})!==true)throw Error("finish_failed");
   processed++;
  }
  return reply({processed});
 }catch{return reply({error:"worker_failed"},500);}
});
