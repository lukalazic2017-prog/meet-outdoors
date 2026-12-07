// Credentials and invite tokens remain server-side; never return them to the admin UI.
const origins = new Set(["https://www.meetoutdoors.app", "https://meetoutdoors.app"]);
const validUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const html = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] || c));
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const cors = {"Access-Control-Allow-Origin": origins.has(origin) ? origin : "https://www.meetoutdoors.app", "Access-Control-Allow-Methods":"POST,OPTIONS", "Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info", "Cache-Control":"no-store", "Vary":"Origin"};
  const reply = (body: unknown, status=200) => Response.json(body, {status,headers:cors});
  if (req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  if (req.method!=="POST") return reply({error:"Method not allowed"},405);
  const url=Deno.env.get("SUPABASE_URL"), anon=Deno.env.get("SUPABASE_ANON_KEY"), service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key=Deno.env.get("RESEND_API_KEY"), from=Deno.env.get("HOST_INVITATION_EMAIL_FROM")||Deno.env.get("INVOICE_EMAIL_FROM");
  const authorization=req.headers.get("Authorization")||"";
  if (!url||!anon||!service) return reply({error:"Server nije konfigurisan."},503);
  if (!authorization.startsWith("Bearer ")) return reply({error:"Prijavi se."},401);
  const headers=(apiKey:string,auth:string)=>({apikey:apiKey,Authorization:auth,"Content-Type":"application/json"});
  const serverAuth="Bearer "+service;
  async function rpc(name:string,body:unknown,server=true){
    const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers:headers(server?service!:anon!,server?serverAuth:authorization),body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
    const result=await r.json().catch(()=>null);
    if(!r.ok) throw new Error(result?.message || "Greška baze.");
    return result;
  }
  try {
    const auth=await fetch(url+"/auth/v1/user",{headers:headers(anon,authorization),signal:AbortSignal.timeout(10000)});
    if(!auth.ok) return reply({error:"Sesija nije važeća."},401);
    const actor=await auth.json();
    if(!validUuid(actor.id)||await rpc("is_current_user_admin",{},false)!==true) return reply({error:"Samo administrator može da šalje pozivnice."},403);
    const input=await req.json().catch(()=>null);
    if(input?.action==="status") return reply({configured:Boolean(key&&from),senderRestricted:/@resend\.dev(?:>|$)/i.test(from||"")});
    if(!validUuid(input?.id)||input?.action!=="send") return reply({error:"Neispravna pozivnica."},400);
    if(!key||!from) return reply({error:"Slanje e-maila nije konfigurisano."},503);
    const claim=await rpc("claim_host_invitation",{p_id:input.id,p_actor:actor.id});
    const type=claim.user_id?"magiclink":"invite";
    const linkResponse=await fetch(url+"/auth/v1/admin/generate_link",{
      method:"POST", headers:headers(service,serverAuth), body:JSON.stringify({
        type,email:claim.email, ...(claim.user_id?{}:{data:{meetoutdoors_invitation_id:claim.id}}),
        redirect_to:"https://www.meetoutdoors.app/activate-host"
      }), signal:AbortSignal.timeout(15000)
    });
    const generated=await linkResponse.json().catch(()=>null);
    if(!linkResponse.ok || !validUuid(generated?.id) || typeof generated?.hashed_token!=="string")
      return reply({error:"Nije kreiran bezbedan link. Proveri da li nalog već postoji ili pokušaj ponovo."},409);
    if(claim.user_id && claim.user_id!==generated.id) return reply({error:"Nalog nije odgovarajući."},409);
    if(!claim.user_id) await rpc("attach_host_invitation",{p_id:claim.id,p_user:generated.id});
    // Fragment avoids sending the token in web server requests; explicit confirmation
    // on the page avoids mail security scanners consuming the invite.
    const verificationType=generated.verification_type==="invite"?"invite":type==="invite"?"invite":"magiclink";
    const link="https://www.meetoutdoors.app/activate-host#"+new URLSearchParams({token_hash:generated.hashed_token,type:verificationType}).toString();
    const name=html(String(claim.name||""));
    const message={
      from,to:[claim.email],subject:"Dobro došli na MeetOutdoors — aktivirajte nalog domaćina",
      html:`<div style="background:#eef1eb;padding:28px;font-family:Arial,sans-serif;color:#233d32"><div style="max-width:550px;margin:auto;background:white;border-radius:16px;overflow:hidden"><div style="background:#233d32;padding:24px;color:#cbd9b8"><h1 style="margin:0;color:white">MeetOutdoors</h1><p>ISTRAŽI. DOŽIVI. PAMTI.</p></div><div style="padding:26px"><h2>Dobro došli, ${name}!</h2><p>Pripremili smo vaš nalog domaćina. Potvrdite e-mail, postavite svoju lozinku, proverite pripremljene podatke i prihvatite uslove korišćenja.</p><p>Ponude će biti objavljene tek nakon vaše potvrde.</p><p style="margin:28px 0"><a href="${html(link)}" style="background:#233d32;color:white;padding:14px 20px;border-radius:8px;text-decoration:none;display:inline-block">Aktivirajte nalog</a></p><p style="font-size:13px">Ako niste tražili nalog, zanemarite poruku. Link važi ograničeno vreme. Lozinku nikome ne šaljite.</p><p>MeetOutdoors tim</p></div></div></div>`,
      text:`Dobro došli na MeetOutdoors! Aktivirajte nalog, postavite svoju lozinku i prihvatite uslove: ${link}\nAko niste tražili nalog, zanemarite poruku.`,
    };
    const send=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(message),signal:AbortSignal.timeout(20000)});
    const delivered=await send.json().catch(()=>null);
    if(!send.ok||typeof delivered?.id!=="string") return reply({error:"Pozivnica je sačuvana, ali slanje nije potvrđeno. Pokušaj ponovo iz liste."},502);
    await rpc("mark_host_invitation_sent",{p_id:claim.id});
    return reply({sent:true});
  }catch(e){
    // RPC messages contain only validation/status information. Never log generated links.
    return reply({error:e instanceof Error && !/fetch|network|timeout|aborted/i.test(e.message)?e.message:"Slanje nije potvrđeno. Pokušaj ponovo iz liste."},409);
  }
});
