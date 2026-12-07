import test from "node:test";
import assert from "node:assert/strict";

let handler;
globalThis.Deno={env:{get:(name)=>({SUPABASE_URL:"https://database.invalid",SUPABASE_ANON_KEY:"anon",SUPABASE_SERVICE_ROLE_KEY:"server",RESEND_API_KEY:"mail-key",INVOICE_EMAIL_FROM:"MeetOutdoors <test@meetoutdoors.app>"}[name])},serve:fn=>{handler=fn;}};
await import("./index.ts");
const admin="ac000000-0000-4000-8000-000000000001";
const host="ac000000-0000-4000-8000-000000000002";
const id="ac000000-0000-4000-8000-000000000003";
const token="abcdef1234567890abcdef1234567890abcdef1234";
const call=(body,withAuth=true)=>handler(new Request("https://database.invalid/functions/v1/host-invitations",{method:"POST",headers:{...(withAuth?{Authorization:"Bearer admin-token"}:{}),"Content-Type":"application/json",Origin:"https://www.meetoutdoors.app"},body:JSON.stringify(body)}));
function mock({allowed=true,existing=false,providerOk=true,name="Host & Co"}={}){
 const calls=[];
 globalThis.fetch=async(url,opts)=>{
   const body=opts.body?JSON.parse(opts.body):null;
   calls.push({url,body,auth:opts.headers.Authorization});
   if(url.endsWith("/auth/v1/user"))return Response.json({id:admin});
   if(url.endsWith("/is_current_user_admin"))return Response.json(allowed);
   if(url.endsWith("/claim_host_invitation"))return Response.json({id,email:"host@example.invalid",user_id:existing?host:null,name});
   if(url.endsWith("/admin/generate_link"))return Response.json({id:host,hashed_token:token,verification_type:existing?"magiclink":"invite"});
   if(url.endsWith("/attach_host_invitation")||url.endsWith("/mark_host_invitation_sent"))return Response.json(null);
   if(url==="https://api.resend.com/emails")return Response.json(providerOk?{id:"mock-delivery"}:{message:"rejected"},{status:providerOk?200:422});
   throw Error("Unexpected call "+url);
 };
 return calls;
}
test("no session and non-admin cannot send mail",async()=>{
 const calls=mock({allowed:false});
 assert.equal((await call({action:"send",id},false)).status,401);
 assert.equal((await call({action:"send",id})).status,403);
 assert.ok(!calls.some(c=>c.url.includes("generate_link")||c.url.includes("resend")));
});
test("status reveals no credentials or recipient",async()=>{
 mock();
 const r=await call({action:"status"});
 assert.deepEqual(await r.json(),{configured:true,senderRestricted:false});
});
test("new invite attaches the correct user before sending and does not return token",async()=>{
 const calls=mock();
 const r=await call({action:"send",id});
 assert.deepEqual(await r.json(),{sent:true});
 const generate=calls.find(c=>c.url.endsWith("/admin/generate_link"));
 assert.equal(generate.body.type,"invite");
 assert.equal(generate.body.data.meetoutdoors_invitation_id,id);
 assert.equal(generate.auth,"Bearer server");
 const attach=calls.findIndex(c=>c.url.endsWith("/attach_host_invitation"));
 const send=calls.findIndex(c=>c.url.includes("api.resend.com"));
 assert.ok(attach>0&&send>attach);
 assert.deepEqual(calls[attach].body,{p_id:id,p_user:host});
 assert.match(calls[send].body.text,new RegExp("https://www.meetoutdoors.app/activate-host#token_hash="+token+"&type=invite"));
 assert.deepEqual(calls[send].body.to,["host@example.invalid"]);
 assert.match(calls[send].body.html,/Host &amp; Co/);
});
test("resend targets only attached account; provider failure is not reported as success",async()=>{
 const calls=mock({existing:true,providerOk:false});
 const r=await call({action:"send",id});
 assert.equal(r.status,502);
 assert.equal(calls.find(c=>c.url.endsWith("/admin/generate_link")).body.type,"magiclink");
 assert.ok(!calls.some(c=>c.url.endsWith("/attach_host_invitation")||c.url.endsWith("/mark_host_invitation_sent")));
});

test("premium template personalizes and escapes names, preserves the invitation URL and security copy",async()=>{
 const calls=mock({name:'Marko <script>alert(1)</script> & Co'});
 const response=await call({action:"send",id});
 assert.equal(response.status,200);
 const mail=calls.find(c=>c.url==="https://api.resend.com/emails").body;
 assert.match(mail.subject,/vaš nalog domaćina je spreman/);
 assert.match(mail.html,/Marko &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; Co/);
 assert.ok(!mail.html.includes("<script>"));
 assert.ok(mail.html.includes('href="https://www.meetoutdoors.app/activate-host#token_hash='+token+'&amp;type=invite"'));
 for(const term of ["TRI KORAKA DO AKTIVACIJE","Potvrdite e-mail adresu","Pripremljene ponude postaju javne tek nakon vaše potvrde.","BEZBEDNOST VAŠEG NALOGA","logo192.png"]) assert.ok(mail.html.includes(term),term);
 assert.ok(mail.text.includes("Prihvatite uslove korišćenja"));
 assert.ok(mail.text.includes("Ne delite link ni lozinku"));
});
