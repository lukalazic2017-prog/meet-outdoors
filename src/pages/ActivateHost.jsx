import React, {useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {useAuth} from "../context/AuthContext";
import {supabase} from "../supabaseClient";
import {useLanguage} from "../i18n";
import "./HostInvitations.css";

function readToken(){
  const params=new URLSearchParams(window.location.hash.slice(1));
  const hash=params.get("token_hash"),type=params.get("type");
  return hash&&/^[A-Za-z0-9_-]{20,256}$/.test(hash)&&["invite","magiclink","email"].includes(type)?{token_hash:hash,type}:null;
}
export default function ActivateHost(){
  const {profile,user,loading,authError,reloadAuth,logout}=useAuth();
  const {language}=useLanguage();
  const tr=(sr,en,de)=>language==="de"?de:language==="en"?en:sr;
  const navigate=useNavigate();
  const [token,setToken]=useState(readToken);
  const [password,setPassword]=useState(""),[repeat,setRepeat]=useState("");
  const [consents,setConsents]=useState([false,false,false,false,false]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const invitation=profile?.hostInvitation;
  const docs=[["/terms",tr("Uslovi korišćenja","Terms of use","Nutzungsbedingungen")],["/privacy",tr("Politika privatnosti","Privacy policy","Datenschutzerklärung")],["/host-terms",tr("Uslovi za domaćine","Host terms","Gastgeberbedingungen")],["/safety",tr("Bezbednosna pravila","Safety rules","Sicherheitsregeln")]];
  async function verify(){
    if(!token||busy)return;setBusy(true);setError("");
    try{
      const {data,error}=await supabase.auth.verifyOtp(token);
      if(error||!data?.session?.user)throw Error(tr("Link nije važeći ili je istekao. Zamoli MeetOutdoors da pošalje novu pozivnicu.","The link is invalid or expired. Ask MeetOutdoors for a new invitation.","Der Link ist ungültig oder abgelaufen. Bitte MeetOutdoors um eine neue Einladung."));
      window.history.replaceState(window.history.state,"",window.location.pathname);
      setToken(null);await reloadAuth();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function activate(e){
    e.preventDefault();
    if(busy||!invitation||!user||!consents.every(Boolean))return;
    if(password.length<8||password!==repeat){setError(tr("Lozinka mora imati najmanje 8 karaktera i oba unosa moraju biti ista.","Use at least 8 characters and matching passwords.","Mindestens 8 Zeichen und übereinstimmende Passwörter erforderlich."));return;}
    setBusy(true);setError("");
    try{
      const {data:current,error:authError}=await supabase.auth.getUser();
      if(authError||current.user?.id!==user.id||!current.user?.email_confirmed_at||current.user.email?.toLowerCase()!==invitation.email.toLowerCase())throw Error(tr("Potvrdi e-mail iz pozivnice.","Confirm the invitation email.","Bestätige die Einladungs-E-Mail."));
      const {error:passwordError}=await supabase.auth.updateUser({password});
      if(passwordError)throw passwordError;
      const {error:activationError}=await supabase.rpc("activate_my_host_invitation_v2",{p_version:"2026-12-16",p_adult:consents[4],p_terms:consents[0],p_privacy:consents[1],p_host_terms:consents[2],p_safety:consents[3]});
      if(activationError)throw activationError;
      await reloadAuth();
      navigate("/dashboard",{replace:true});
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <main className="hiPage"><section className="hiCard hiActivation">
    <strong>MEETOUTDOORS</strong><h1>{tr("Aktiviraj nalog domaćina.","Activate your host account.","Aktiviere dein Gastgeberkonto.")}</h1>
    {error&&<p className="hiError" role="alert">{error}</p>}
    {token?<><p>{tr("Potvrdi da želiš da preuzmeš nalog iz pozivnice. Ako si trenutno prijavljen na drugi nalog, preći ćeš na pozvani nalog.","Confirm that you want to claim the invited account. If signed in elsewhere, you will switch accounts.","Bestätige die Übernahme des eingeladenen Kontos. Ein anderes angemeldetes Konto wird gewechselt.")}</p><button className="hiPrimary" type="button" onClick={verify} disabled={busy||loading}>{busy?tr("Provera…","Verifying…","Prüfung…"):tr("Potvrdi e-mail i nastavi","Verify email and continue","E-Mail bestätigen und weiter")}</button></>:
    loading?<p role="status">{tr("Provera naloga…","Checking account…","Konto wird geprüft…")}</p>:
    authError?<><p>{tr("Nije moguće proveriti nalog.","Could not check the account.","Das Konto konnte nicht geprüft werden.")}</p><button className="hiPrimary" onClick={reloadAuth}>{tr("Pokušaj ponovo","Retry","Wiederholen")}</button></>:
    invitation?<><p>{tr("Dobro došli! Pregledaj pripremljeni profil i ponude, izaberi lozinku i prihvati dokumente. Potvrdom ćeš preuzeti nalog i objaviti navedene ponude.","Welcome! Review the prepared profile and offers, choose a password and accept the documents. This claims the account and publishes the listed offers.","Willkommen! Prüfe das vorbereitete Profil und die Angebote, wähle ein Passwort und akzeptiere die Dokumente. Damit übernimmst du das Konto und veröffentlichst die Angebote.")}</p>
      <div className="hiReview"><strong>{invitation.profile.full_name}</strong><p>{invitation.email}</p><p>{[invitation.profile.city,invitation.profile.country].filter(Boolean).join(", ")}</p>{invitation.profile.bio&&<p>{invitation.profile.bio}</p>}
        <ul>{invitation.listings.map((l,i)=><li key={i}><strong>{l.title}</strong> · {l.location} · {l.price===null?tr("Cena na upit","Price on request","Preis auf Anfrage"):l.price+" "+l.currency}<p>{l.description}</p><small>{tr("Kapacitet","Capacity","Kapazität")}: {l.capacity}{l.kind==="adventure"?" · "+l.duration_minutes+" min":""}</small></li>)}</ul>
        <small>{tr("Nakon aktivacije možeš da urediš profil i ponude. Ako podaci nisu tačni, ne potvrđuj pozivnicu — kontaktiraj MeetOutdoors.","You can edit your profile and offers after activation. If anything is incorrect, do not confirm; contact MeetOutdoors.","Nach der Aktivierung kannst du Profil und Angebote bearbeiten. Bei falschen Angaben nicht bestätigen; kontaktiere MeetOutdoors.")}</small>
      </div>
      <form onSubmit={activate}>
        <label>{tr("Nova lozinka","New password","Neues Passwort")}<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
        <label>{tr("Ponovi lozinku","Repeat password","Passwort wiederholen")}<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={repeat} onChange={e=>setRepeat(e.target.value)} disabled={busy}/></label>
        {docs.map(([path,label],i)=><label className="hiConsent" key={path}><input type="checkbox" required checked={consents[i]} disabled={busy} onChange={e=>setConsents(old=>old.map((v,j)=>j===i?e.target.checked:v))}/><span>{tr("Pročitao/la sam i prihvatam","I have read and accept","Ich habe gelesen und akzeptiere")} <Link to={path} target="_blank" rel="noopener noreferrer">{label}</Link>.</span></label>)}
        <label className="hiConsent"><input type="checkbox" required checked={consents[4]} disabled={busy} onChange={e=>setConsents(old=>old.map((v,j)=>j===4?e.target.checked:v))}/><span>{tr("Potvrđujem da imam najmanje 18 godina.","I confirm that I am at least 18 years old.","Ich bestätige, dass ich mindestens 18 Jahre alt bin.")}</span></label>
        <button className="hiPrimary" disabled={busy||!consents.every(Boolean)} type="submit">{busy?tr("Aktivacija…","Activating…","Aktivierung…"):tr("Aktiviraj nalog i potvrdi ponude","Activate account and confirm offers","Konto aktivieren und Angebote bestätigen")}</button>
      </form>
      <button className="hiSecondary" disabled={busy} onClick={logout}>{tr("Odjavi se","Sign out","Abmelden")}</button>
    </>:<><p>{tr("Nema aktivne pozivnice za ovaj nalog. Otvori link iz e-maila ili zatraži novu pozivnicu.","No active invitation for this account. Open the link from your email or request a new invitation.","Keine aktive Einladung für dieses Konto. Öffne den E-Mail-Link oder bitte um eine neue Einladung.")}</p><Link to={user?"/":"/login"}>{user?tr("Početna","Home","Startseite"):tr("Prijavi se","Log in","Anmelden")}</Link></>}
  </section></main>;
}
