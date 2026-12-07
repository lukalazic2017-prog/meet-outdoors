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
    const recipientName=String(claim.name||"").trim();
    const greeting=recipientName?`Dobro došli, ${html(recipientName)}!`:"Dobro došli!";
    const safeLink=html(link);
    const message={
      from,to:[claim.email],subject:"Dobro došli na MeetOutdoors — vaš nalog domaćina je spreman",
      html:`<!doctype html>
<html lang="sr-Latn">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dobro došli na MeetOutdoors</title></head>
<body style="margin:0;padding:0;background:#eef1eb;font-family:Arial,Helvetica,sans-serif;color:#233d32;">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#eef1eb;">Vaš nalog domaćina je spreman za aktivaciju. Napravimo zajedno prostor za nezaboravne doživljaje u prirodi.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1eb" style="width:100%;background:#eef1eb;"><tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-radius:20px;overflow:hidden;border:1px solid #dce4d9;background:#ffffff;">
<tr><td bgcolor="#233d32" style="background:#233d32;padding:30px 28px 32px;border-radius:19px 19px 0 0;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td valign="middle" style="padding-right:12px;"><img src="https://www.meetoutdoors.app/logo192.png" width="50" height="50" alt="" style="display:block;width:50px;height:50px;background:#ffffff;border-radius:10px;border:0;outline:none;"></td>
    <td valign="middle"><div style="font-size:22px;font-weight:700;letter-spacing:-0.6px;line-height:27px;color:#ffffff;">MeetOutdoors</div><div style="font-size:9px;letter-spacing:1.6px;font-weight:700;line-height:15px;color:#cbd9b8;">ISTRAŽI. DOŽIVI. PAMTI.</div></td>
  </tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="26" style="font-size:1px;line-height:26px;">&nbsp;</td></tr><tr><td style="border-top:1px solid #526b56;padding-top:24px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:2px;line-height:18px;color:#cbd9b8;">POZIV ZA DOMAĆINE</div>
    <h1 style="margin:14px 0 12px;font-size:32px;line-height:38px;letter-spacing:-0.7px;font-weight:700;color:#ffffff;">Vaša priča u prirodi<br>počinje ovde.</h1>
    <p style="margin:0;font-size:15px;line-height:24px;color:#e1e9d7;">Povežimo vašu ponudu sa ljudima koji žele da istražuju, dožive i pamte.</p>
  </td></tr></table>
</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 26px;">
  <h2 style="margin:0 0 16px;font-size:24px;color:#233d32;line-height:31px;font-weight:700;overflow-wrap:anywhere;">${greeting}</h2>
  <p style="font-size:15px;line-height:25px;margin:0 0 14px;color:#32463d;">Drago nam je što možemo da vam poželimo dobrodošlicu u MeetOutdoors zajednicu. Pripremili smo vaš nalog domaćina, kako biste što jednostavnije predstavili ono što radite.</p>
  <p style="font-size:15px;line-height:25px;margin:0 0 24px;color:#32463d;">Ne morate da prolazite kroz klasičnu registraciju. Sve što je potrebno jeste da preuzmete svoj nalog i potvrdite pripremljene podatke.</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f5ee" style="background:#f4f5ee;border:1px solid #e1e7d8;border-radius:12px;"><tr><td style="padding:20px 18px;">
    <div style="font-size:12px;font-weight:700;letter-spacing:1.3px;color:#4b6454;margin:0 0 16px;">TRI KORAKA DO AKTIVACIJE</div>
    ${[
      ["01","Potvrdite e-mail adresu","Otvorite pozivnicu i potvrdite da je nalog vaš."],
      ["02","Preuzmite svoj profil","Pregledajte pripremljene podatke i postavite svoju lozinku."],
      ["03","Aktivirajte nalog","Prihvatite uslove korišćenja i potvrdite pripremljene ponude."]
    ].map(([number,title,description],i)=>`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="42" valign="top" style="padding:4px 10px ${i===2?0:14}px 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="32" height="32" align="center" valign="middle" bgcolor="#dce7d1" style="background:#dce7d1;border-radius:8px;color:#233d32;font-size:12px;font-weight:700;">${number}</td></tr></table></td><td valign="top" style="padding:4px 0 ${i===2?0:14}px;"><div style="font-size:14px;font-weight:700;line-height:20px;color:#233d32;">${title}</div><div style="font-size:13px;line-height:20px;color:#46594d;">${description}</div></td></tr></table>`).join("")}
  </td></tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:26px 0 10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#233d32" style="background:#233d32;border-radius:9px;mso-padding-alt:16px 22px;"><a href="${safeLink}" style="display:block;padding:16px 22px;border-radius:9px;color:#ffffff;font-size:16px;font-weight:700;line-height:22px;text-decoration:none;mso-padding-alt:0;">Aktivirajte nalog domaćina &nbsp; &#8594;</a></td></tr></table></td></tr></table>
  <p style="font-size:12px;line-height:19px;text-align:center;margin:0 0 26px;color:#54675c;">Pripremljene ponude postaju javne tek nakon vaše potvrde.</p>
  <p style="font-size:15px;line-height:24px;margin:0;color:#32463d;">Radujemo se saradnji i svim avanturama koje su pred nama.</p>
  <p style="font-size:15px;line-height:23px;margin:14px 0 0;color:#233d32;"><strong>Vaš MeetOutdoors tim</strong></p>
</td></tr>
<tr><td bgcolor="#f6f7f3" style="background:#f6f7f3;border-top:1px solid #e3e8dd;padding:22px 28px;border-radius:0 0 19px 19px;">
  <div style="font-size:11px;font-weight:700;letter-spacing:1px;color:#4b6454;margin:0 0 8px;">BEZBEDNOST VAŠEG NALOGA</div>
  <p style="margin:0 0 12px;font-size:12px;line-height:19px;color:#4f6257;">Ovaj link je namenjen samo vama i važi ograničeno vreme. Lozinku i link nemojte deliti ni sa kim. Ako niste tražili nalog, slobodno zanemarite ovu poruku.</p>
  <p style="margin:0;font-size:12px;line-height:20px;color:#4f6257;"><a href="https://www.meetoutdoors.app" style="color:#233d32;font-weight:700;text-decoration:underline;">www.meetoutdoors.app</a> &nbsp;·&nbsp; MeetOutdoors</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`,
      text:`${recipientName?`Dobro došli, ${recipientName}!`:"Dobro došli!"}\n\nVaša priča u prirodi počinje ovde.\nPripremili smo vaš nalog domaćina na MeetOutdoors-u.\n\n1. Potvrdite e-mail adresu.\n2. Pregledajte pripremljene podatke i postavite svoju lozinku.\n3. Prihvatite uslove korišćenja i potvrdite pripremljene ponude.\n\nAktivirajte nalog: ${link}\n\nPripremljene ponude postaju javne tek nakon vaše potvrde.\n\nRadujemo se saradnji!\nVaš MeetOutdoors tim\nhttps://www.meetoutdoors.app\n\nLink je namenjen samo vama i važi ograničeno vreme. Ne delite link ni lozinku. Ako niste tražili nalog, zanemarite poruku.`,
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
