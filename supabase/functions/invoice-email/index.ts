import { invoiceEmail, testDocument } from "./template.mjs";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:cors});
const validUuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const validEmail=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v);
const verifiedEmail=(u:any)=>u?.email_confirmed_at&&validEmail(u.email)?u.email:null;
const getConfig=()=>{
 const key=Deno.env.get("RESEND_API_KEY")?.trim()||"";
 const from=Deno.env.get("INVOICE_EMAIL_FROM")?.trim()||"";
 return {key,from,configured:Boolean(key&&from&&!/[\r\n]/.test(from)&&from.includes("@"))};
};
async function rpc(url:string,key:string,authorization:string,name:string,body:unknown={}){
 const response=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:key,Authorization:authorization,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("database_"+name+"_"+response.status);
 return response.json();
}
async function provider(config:ReturnType<typeof getConfig>,recipient:string,document:any,idempotency:string,test=false){
 const email=invoiceEmail(document,{test});
 try{
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+config.key,"Content-Type":"application/json","Idempotency-Key":idempotency},body:JSON.stringify({from:config.from,to:[recipient],...email}),signal:AbortSignal.timeout(20000)});
  const result=await response.json().catch(()=>null);
  if(response.ok&&typeof result?.id==="string"&&result.id.length<=150)return {outcome:"accepted",id:result.id,code:null};
  const outcome=response.status>=500||[408,409,425].includes(response.status)||response.ok?"uncertain":"failed";
  return {outcome,id:null,code:"provider_http_"+response.status};
 }catch{return {outcome:"uncertain",id:null,code:"provider_request_uncertain"};}
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const authorization=req.headers.get("Authorization")||"";
 if(!url||!anon||!service)return reply({error:"backend_not_configured"},503);
 if(!authorization.startsWith("Bearer "))return reply({error:"unauthorized"},401);
 try{
  const auth=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:authorization},signal:AbortSignal.timeout(10000)});
  if(!auth.ok)return reply({error:"unauthorized"},401);
  const user=await auth.json();
  if(!validUuid(user.id)||await rpc(url,anon,authorization,"admin_invoice_email_allowed")!==true)return reply({error:"forbidden"},403);
  const input=await req.json().catch(()=>null);
  const config=getConfig();
  if(input?.action==="status")return reply({configured:config.configured,test_recipient_verified:Boolean(verifiedEmail(user))});
  if(!config.configured)return reply({state:"not_configured"});
  if(input?.action==="test"){
   // TEST messages contain only fictional values, never a host's invoice.
   const supplied=typeof input.recipient==="string"?input.recipient.trim():"";
   const email=supplied||verifiedEmail(user);
   if(!validEmail(email))return reply({state:"blocked"});
   const day=new Date().toISOString().slice(0,10);
   const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(email.toLowerCase()));
   const recipientHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
   const result=await provider(config,email,testDocument(day),"meetoutdoors-test-"+user.id+"-"+recipientHash+"-"+day,true);
   return reply({state:result.outcome==="accepted"?"accepted":"failed",test:true,error:result.code});
  }
  if(input?.action!=="send"||!validUuid(input.invoice_id))return reply({error:"invalid_request"},400);
  const serverAuthorization="Bearer "+service;
  const claim=await rpc(url,service,serverAuthorization,"claim_invoice_email",{p_invoice_id:input.invoice_id,p_actor_id:user.id});
  if(claim?.state!=="sending"||!claim.lease)return reply({state:claim?.state||"unavailable"});
  const result=await provider(config,claim.recipient,claim.document,"meetoutdoors-invoice-"+input.invoice_id);
  try{
   const saved=await rpc(url,service,serverAuthorization,"finish_invoice_email",{p_invoice_id:input.invoice_id,p_actor_id:user.id,p_attempt_id:claim.lease,p_outcome:result.outcome,p_provider_id:result.id,p_error_code:result.code});
   if(saved!==true)return reply({state:"sending",error:"provider_result_not_recorded"});
  }catch{return reply({state:"sending",error:"provider_result_not_recorded"});}
  return reply({state:result.outcome==="accepted"?"accepted":"failed",error:result.code});
 }catch(e){
  // No recipient, authorization headers, response bodies, or credentials in logs.
  console.error("Invoice email request failed",e instanceof Error&&/^database_[a-z_]+_[0-9]+$/.test(e.message)?e.message:"unexpected_error");
  return reply({error:"invoice_email_request_failed"},500);
 }
});
