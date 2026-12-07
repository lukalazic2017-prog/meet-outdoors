import test from "node:test";
import assert from "node:assert/strict";
import {invoiceEmail,testDocument} from "./template.mjs";

const fixture={...testDocument("2026-12-07"),id:"14d107a8-40b1-4921-a532-8ef57130ca63",invoice_number:"X-1",issuer_snapshot:{legal_name:"Firm <script>",bank_name:"Bank <script>",bank_account:"123 & 456"},items:[{title:"<img src=x onerror=alert(1)>",booking_amount:200,commission_rate:10,commission_amount:20}]};
test("email uses branding, escaped data, authentic link and issued total",()=>{
 const e=invoiceEmail(fixture);assert.match(e.html,/&lt;img/);assert.ok(!e.html.includes("<img src=x"));assert.match(e.html,/123 &amp; 456/);assert.match(e.html,/20,00 EUR/);assert.match(e.html,/dashboard#invoice-14d107a8/);assert.match(e.html,/Instrukcije za uplatu/);
});
test("test email cannot be confused with a payable document",()=>{
 const e=invoiceEmail(fixture,{test:true});assert.match(e.subject,/^\[TEST\]/);assert.match(e.html,/NIJE ZA UPLATU/);assert.ok(!e.html.includes("123 &amp; 456"));assert.ok(!e.html.includes("Instrukcije za uplatu"));
});
const uid="27d107a8-40b1-4921-a532-8ef57130ca63";
let handler;
const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_ANON_KEY:"test-anon",SUPABASE_SERVICE_ROLE_KEY:"test-service",RESEND_API_KEY:"test-mail",INVOICE_EMAIL_FROM:"MeetOutdoors <test@example.com>"};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn;}};
await import("./index.ts");
const origFetch=globalThis.fetch;
const call=body=>handler(new Request("https://example.com",{method:"POST",headers:{Authorization:"Bearer test-jwt","Content-Type":"application/json"},body:JSON.stringify(body)}));
const json=body=>Response.json(body);
test("status needs admin, never returns secrets",async()=>{
 let allow=false;
 globalThis.fetch=async url=>url.endsWith("/auth/v1/user")?json({id:uid,email:"test@example.com",email_confirmed_at:"2026-01-01"}):json(allow);
 try{
  assert.equal((await call({action:"status"})).status,403);
  allow=true;
  const r=await (await call({action:"status"})).json();assert.deepEqual(r,{configured:true,test_recipient_verified:true});
  delete env.RESEND_API_KEY;
  assert.deepEqual(await (await call({action:"test"})).json(),{state:"not_configured"});
  env.RESEND_API_KEY="test-mail";
 }finally{globalThis.fetch=origFetch;}
});
test("send uses DB recipient and provider idempotency, persists provider success",async()=>{
 let providerCalls=0,finishCalls=0;
 globalThis.fetch=async (url,options)=>{
  if(url.endsWith("/auth/v1/user"))return json({id:uid});
  if(url.endsWith("/admin_invoice_email_allowed"))return json(true);
  if(url.endsWith("/claim_invoice_email"))return json({state:"sending",lease:uid,recipient:"verified@example.com",document:fixture});
  if(url==="https://api.resend.com/emails"){
   providerCalls++;assert.equal(options.headers["Idempotency-Key"],"meetoutdoors-invoice-"+fixture.id);
   assert.deepEqual(JSON.parse(options.body).to,["verified@example.com"]);
   return json({id:"provider-test"});
  }
  if(url.endsWith("/finish_invoice_email")){finishCalls++;assert.equal(JSON.parse(options.body).p_outcome,"accepted");return json(true);}
  throw new Error("Unexpected fetch");
 };
 try{
  const result=await (await call({action:"send",invoice_id:fixture.id,recipient:"attacker@example.com"})).json();
  assert.equal(result.state,"accepted");assert.equal(providerCalls,1);assert.equal(finishCalls,1);
 }finally{globalThis.fetch=origFetch;}
});
test("already accepted invoice does not invoke provider",async()=>{
 globalThis.fetch=async url=>url.endsWith("/auth/v1/user")?json({id:uid}):url.endsWith("/admin_invoice_email_allowed")?json(true):url.endsWith("/claim_invoice_email")?json({state:"accepted"}):assert.fail("Unexpected request");
 try{assert.deepEqual(await (await call({action:"send",invoice_id:fixture.id})).json(),{state:"accepted"});}finally{globalThis.fetch=origFetch;}
});
test("test email defaults to administrator and contains only fictional values",async()=>{
 globalThis.fetch=async (url,opts)=>{
  if(url.endsWith("/auth/v1/user"))return json({id:uid,email:"admin@example.com",email_confirmed_at:"2026-01-01"});
  if(url.endsWith("/admin_invoice_email_allowed"))return json(true);
  if(url==="https://api.resend.com/emails"){const b=JSON.parse(opts.body);assert.deepEqual(b.to,["admin@example.com"]);assert.match(b.subject,/^\[TEST\]/);return json({id:"test-accepted"});}
  assert.fail("Unexpected database mutation");
 };
 try{assert.equal((await (await call({action:"test"})).json()).state,"accepted");}finally{globalThis.fetch=origFetch;}
});

test("admin can send a synthetic test to an explicit address without accessing real invoices",async()=>{
 globalThis.fetch=async (url,opts)=>{
  if(url.endsWith("/auth/v1/user"))return json({id:uid,email:"admin@example.com",email_confirmed_at:"2026-01-01"});
  if(url.endsWith("/admin_invoice_email_allowed"))return json(true);
  if(url==="https://api.resend.com/emails"){const b=JSON.parse(opts.body);assert.deepEqual(b.to,["test-recipient@example.com"]);assert.match(b.subject,/^\[TEST\]/);assert.ok(!b.html.includes("Instrukcije za uplatu"));return json({id:"test-accepted"});}
  assert.fail("Unexpected database mutation");
 };
 try{assert.equal((await (await call({action:"test",recipient:"test-recipient@example.com"})).json()).state,"accepted");}finally{globalThis.fetch=origFetch;}
});
