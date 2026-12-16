import {HOST_SPECIALTIES,hostTypeLabel} from "../components/HostBusinessFields";
import {clearBookingReturn} from "../utils/bookingReturn";
import { Localized, useLanguage } from "../i18n";
import React, { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../supabaseClient";
import { rememberGoogleSignupRole, readGoogleSignupRole, clearGoogleSignupRole } from "../utils/googleSignupIntent";

function Icon({ name, size = 20 }) {
  const icons = {
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    host: (
      <>
        <path d="M4 20h16" />
        <path d="m6 20 2-10h8l2 10" />
        <path d="M9 10V6a3 3 0 0 1 6 0v4" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    eyeOff: (
      <>
        <path d="m3 3 18 18" />
        <path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" />
        <path d="M9.4 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.4 17.4 0 0 1-2.1 3.1" />
        <path d="M6.2 6.2C3.5 8 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4-.8" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),
    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 1.1 3.4L16.5 8l-3.4 1.6L12 13l-1.1-3.4L7.5 8l3.4-1.6L12 3Z" />
        <path d="m19 14 .7 2.1L22 17l-2.3.9L19 20l-.7-2.1L16 17l2.3-.9L19 14Z" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

function makeTemporaryUsername(role) {
  const suffix = `${Date.now().toString(36)}${Math.random()
    .toString(36)
    .slice(2, 7)}`.slice(0, 10);

  return `${role === "host" ? "host" : "user"}_${suffix}`.toLowerCase();
}

export default function Signup() {
  const {language,setLanguage}=useLanguage();
  const tr=(sr,en,de)=>language==='de'?de:language==='en'?en:sr;
  const navigate = useNavigate();
  const { profile, reloadAuth, loading: authLoading } = useAuth();
  const onboarding = profile?.onboarding_required === true;

  const [params] = useSearchParams();
  const [role, setRole] = useState(() => (onboarding && readGoogleSignupRole()) || (params.get("role")==="host" ? "host" : "user"));
  useEffect(() => {
    if (onboarding) {
      const intendedRole = readGoogleSignupRole();
      if (intendedRole) { setRole(intendedRole); setLegalConsent(false); }
    }
  }, [onboarding]);
  const [hostType,setHostType]=useState(()=>{try{return onboarding?sessionStorage.getItem("mo_host_signup_type")||"":"";}catch{return "";}});
  useEffect(()=>{if(onboarding){try{const saved=sessionStorage.getItem("mo_host_signup_type");if(saved&&HOST_SPECIALTIES.some(([id])=>id===saved))setHostType(saved);}catch{}}},[onboarding]);
  const validType=HOST_SPECIALTIES.some(([id])=>id===hostType);
  const typeError=tr("Izaberi čime se baviš.","Choose your type of business.","Wähle deine Tätigkeit.");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [legalConsent, setLegalConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleGoogle() {
    if(role==="host"&&!validType){setError(typeError);return;}
    setLoading(true);
    setError("");
    try {
      clearBookingReturn();
      rememberGoogleSignupRole(role);
      try{if(role==="host")sessionStorage.setItem("mo_host_signup_type",hostType);else sessionStorage.removeItem("mo_host_signup_type");}catch{}
      const { error } = await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.origin + "/"}});
      if (error) throw error;
    } catch (err) { clearGoogleSignupRole(); setError(tr("Google prijava nije uspela. Pokušaj ponovo.","Google sign-in failed. Please try again.","Google-Anmeldung fehlgeschlagen. Bitte versuche es erneut.")); setLoading(false); }
  }

  async function handleSignup(event) {
    event.preventDefault();
    if(role==="host"&&!validType){setError(typeError);return;}

    if (!legalConsent) {
      setError(
        role === "host"
          ? tr("Prihvati Uslove korišćenja, Politiku privatnosti, Uslove za domaćine i Bezbednosna pravila.","Accept the Terms of Use, Privacy Policy, Host Terms and Safety Rules.","Akzeptiere die Nutzungsbedingungen, Datenschutzerklärung, Gastgeberbedingungen und Sicherheitsregeln.")
          : tr("Prihvati Uslove korišćenja i Politiku privatnosti.","Accept the Terms of Use and Privacy Policy.","Akzeptiere die Nutzungsbedingungen und Datenschutzerklärung.")
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      if (onboarding) {
        if(role==="host"){const {error:metadataError}=await supabase.auth.updateUser({data:{host_signup_type:hostType}});if(metadataError)throw metadataError;}
        const { error } = await supabase.rpc("complete_google_signup_v2", {p_version:"2026-12-16",p_adult:true,selected_role:role,accepted_terms:true,accepted_privacy:true,accepted_host_terms:role==="host",accepted_safety_rules:role==="host"});
        if (error) throw error;
        clearGoogleSignupRole();
        try{sessionStorage.removeItem("mo_host_signup_type");}catch{}
        await reloadAuth();
        navigate("/edit-profile", {replace:true});
        return;
      }
      clearGoogleSignupRole();
      const cleanEmail = email.trim().toLowerCase();
      const username = makeTemporaryUsername(role);
      const fullName = role === "host" ? "Novi domaćin" : "Novi korisnik";

      const { data, error: signupError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            role,
            full_name: fullName,
            username,
            city: "",
            country: "",
            bio: "",
            phone: "",
            instagram_url: "",
            website_url: "",
            promo_video_url: "",
            activities: [],
            host_purposes: [],
            ...(role==="host"?{host_signup_type:hostType}:{}),
          },
        },
      });

      if (signupError) throw signupError;

      if (!data.user?.id) {
        throw new Error(tr("Korisnički ID nije pronađen.","Account ID not found.","Konto-ID nicht gefunden."));
      }

      if (!data.session) {
        window.alert(
          tr(`Nalog je kreiran.\n\nPoslali smo potvrdu na ${cleanEmail}.\n\nPotvrdi email, prijavi se i zatim dopuni profil.`,`Account created.\n\nWe sent a confirmation to ${cleanEmail}.\n\nConfirm your email, sign in and complete your profile.`,`Konto erstellt.\n\nWir haben eine Bestätigung an ${cleanEmail} gesendet.\n\nBestätige deine E-Mail, melde dich an und vervollständige dein Profil.`)
        );

        navigate("/login", {
          replace: true,
          state: {
            registeredEmail: cleanEmail,
            emailConfirmationRequired: true,
          },
        });

        return;
      }

      // The Auth trigger creates the role/profile. Consent is recorded only by
      // the verified account using the server-side RPC, never by user metadata.
      const {error:consentError}=await supabase.rpc("accept_my_legal_terms_version",{
        p_version:"2026-12-16",accepted_terms:true,accepted_privacy:true,accepted_host_terms:role==="host",accepted_safety_rules:role==="host",
      });
      if(consentError)throw consentError;
      await reloadAuth();
      navigate("/edit-profile", { replace: true });
    } catch (err) {
      const message = String(err?.message || "");
      const lower = message.toLowerCase();

      if (lower.includes("user already registered")) {
        setError(tr("Nalog sa ovom email adresom već postoji.","An account with this email already exists.","Ein Konto mit dieser E-Mail-Adresse existiert bereits."));
      } else if (lower.includes("rate limit")) {
        setError(tr("Previše pokušaja. Sačekaj malo pa pokušaj ponovo.","Too many attempts. Please try again later.","Zu viele Versuche. Bitte versuche es später erneut."));
      } else {
        setError(tr("Došlo je do greške prilikom registracije.","Registration failed. Please try again.","Registrierung fehlgeschlagen. Bitte versuche es erneut."));
      }
    } finally {
      setLoading(false);
    }
  }

  const isHost = role === "host";

  return (
    <>
      <style>{css}</style>

      <main className={`moSignup ${isHost ? "hostMode" : "userMode"}`}>
        <div className="ambient ambientOne" />
        <div className="ambient ambientTwo" />

        <section className="authShell">
          <div className="photoLayer" aria-hidden="true">
            <div className="mountain mountainBack" />
            <div className="mountain mountainFront" />
            <div className="photoShade" />
          </div>

          <header className="topBrand">
            <Link to="/" className="brand" aria-label="MeetOutdoors početna">
              <span className="brandMark">
                <Icon name="compass" size={22} />
              </span>
              <span className="brandText">Meet<span>Outdoors</span></span>
            </Link>

            <select aria-label="Language" value={language} onChange={e=>{setLanguage(e.target.value);setError("");}} style={{padding:6,borderRadius:8}}><option value="sr">Srpski</option><option value="en">English</option><option value="de">Deutsch</option></select>
          </header>

          <section className="authContent">
            <div className="intro">
              <span className="introTag">
                <Icon name="sparkles" size={13} />
                {isHost ? tr("ZA DOMAĆINE","FOR HOSTS","FÜR GASTGEBER") : tr("ZA ISTRAŽIVAČE","FOR EXPLORERS","FÜR ENTDECKER")}
              </span>

              <h1>
                {isHost ? tr("Podeli svoju strast.","Share your passion.","Teile deine Leidenschaft.") : tr("Avantura počinje ovde.","Adventure starts here.","Das Abenteuer beginnt hier.")}
              </h1>

              <p>
                {isHost
                  ? tr("Objavi avanture, smeštaj i usluge. Poveži se direktno sa ljudima koji žele napolje.","Publish adventures, stays and services. Connect directly with people who love the outdoors.","Veröffentliche Abenteuer, Unterkünfte und Dienstleistungen. Erreiche Menschen, die gerne draußen sind.")
                  : tr("Pronađi avanture, smeštaj, mesta i domaćine — sve na jednom mestu.","Find adventures, stays, places and hosts — all in one place.","Finde Abenteuer, Unterkünfte, Orte und Gastgeber — alles an einem Ort.")}
              </p>

              
            </div>

            <div className="authPanel">
              <div className="panelTop">
                <div>
                  <span className="panelEyebrow">{tr("KREIRAJ NALOG","CREATE ACCOUNT","KONTO ERSTELLEN")}</span>
                  <h2>{onboarding ? tr("Završi registraciju.","Complete registration.","Registrierung abschließen.") : tr("Kreiraj svoj nalog.","Create your account.","Erstelle dein Konto.")}</h2>
                </div>
                
              </div>

              {onboarding && <p className="googleSignupNote" role="status">{isHost ? tr("Završavaš registraciju kao domaćin.","You are registering as a host.","Du registrierst dich als Gastgeber.") : tr("Završavaš registraciju kao istraživač.","You are registering as an explorer.","Du registrierst dich als Entdecker.")} {tr("Proveri tip naloga i prihvati uslove.","Confirm your account type and accept the terms.","Bestätige deinen Kontotyp und akzeptiere die Bedingungen.")}</p>}
              <div className="roleSwitch" role="group" aria-label={tr("Tip naloga","Account type","Kontotyp")}>
                <button
                  type="button"
                  className={role === "user" ? "active" : ""} aria-pressed={role === "user"} disabled={loading}
                  onClick={() => {
                    setRole("user"); setLegalConsent(false); if (onboarding) rememberGoogleSignupRole("user");
                    setError("");
                  }}
                >
                  <span className="roleIcon"><Icon name="user" size={18} /></span>
                  <span>
                    <strong>{tr("Istraživač","Explorer","Entdecker")}</strong>
                    <small>{tr("Tražim iskustva","Find experiences","Erlebnisse finden")}</small>
                  </span>
                  <span className="roleCheck">
                    {role === "user" && <Icon name="check" size={11} />}
                  </span>
                </button>

                <button
                  type="button"
                  className={role === "host" ? "active" : ""} aria-pressed={role === "host"} disabled={loading}
                  onClick={() => {
                    setRole("host"); setLegalConsent(false); if (onboarding) rememberGoogleSignupRole("host");
                    setError("");
                  }}
                >
                  <span className="roleIcon"><Icon name="host" size={18} /></span>
                  <span>
                    <strong>{tr("Domaćin","Host","Gastgeber")}</strong>
                    <small>{tr("Nudim iskustva","Offer experiences","Erlebnisse anbieten")}</small>
                  </span>
                  <span className="roleCheck">
                    {role === "host" && <Icon name="check" size={11} />}
                  </span>
                </button>
              </div>

              {isHost&&<label className="field" style={{margin:"14px 0",display:"grid",gap:7}}><span>{tr("Čime se baviš?","What is your business?","Was bietest du an?")}</span><select aria-label={tr("Vrsta domaćina","Host type","Gastgebertyp")} value={hostType} onChange={e=>{setHostType(e.target.value);setError("");}} disabled={loading} style={{width:"100%",padding:"14px 12px",borderRadius:12,border:"1px solid #c6d7cf",background:"#fff",color:"#233d32",fontSize:15}}><option value="">{tr("Izaberi vrstu poslovanja","Select business type","Tätigkeit wählen")}</option>{HOST_SPECIALTIES.map(([id])=><option key={id} value={id}>{hostTypeLabel(id,language)}</option>)}</select></label>}
              {!onboarding && <>
              <button type="button" className="googleLogin" disabled={loading || authLoading} onClick={handleGoogle}>
                <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.7 6-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.6-4.6l-6.7-5c-1.8 1.2-4.2 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.7v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 28a12 12 0 0 1 0-8V14.8H5.7a20 20 0 0 0 0 18.4Z"/><path fill="#EA4335" d="M24 11.6c3 0 5.7 1 7.8 3.1l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.7 14.8l6.9 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>
                {tr("Registruj se preko Google-a","Sign up with Google","Mit Google registrieren")}
              </button>
              <p style={{fontSize:12,lineHeight:1.5}}>{tr("Nakon Google prijave potvrdi tip naloga i prihvati uslove korišćenja. Izabrana vrsta poslovanja se prenosi u profil.","After Google sign-in, confirm your account type and accept the terms. Your selected business type is carried into your profile.","Bestätige nach der Google-Anmeldung deinen Kontotyp und die Bedingungen. Deine gewählte Tätigkeit wird im Profil übernommen.")}</p>
              
              <div className="authDivider"><span>{tr("ili putem email adrese","or with email","oder per E-Mail")}</span></div>
              </>}
              <form className="form" onSubmit={handleSignup}>
                {!onboarding && <>
                <label className="field">
                  <span>{tr("Email adresa","Email address","E-Mail-Adresse")}</span>
                  <div className="control">
                    <Icon name="mail" size={17} />
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError("");
                      }}
                      placeholder="ime@email.com"
                      autoComplete="email"
                    />
                  </div>
                </label>

                <label className="field">
                  <span><Localized text="Lozinka" /></span>
                  <div className="control">
                    <Icon name="lock" size={17} />
                    <input
                      required
                      minLength={8}
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError("");
                      }}
                      placeholder={tr("Najmanje 8 karaktera","At least 8 characters","Mindestens 8 Zeichen")}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="eyeButton"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? tr("Sakrij lozinku","Hide password","Passwort ausblenden") : tr("Prikaži lozinku","Show password","Passwort anzeigen")}
                    >
                      <Icon name={showPassword ? "eyeOff" : "eye"} size={17} />
                    </button>
                  </div>
                </label>

                </>}
                <label className="legal">
                  <input
                    type="checkbox"
                    checked={legalConsent}
                    onChange={(e) => {
                      setLegalConsent(e.target.checked);
                      setError("");
                    }}
                  />
                  <span className="legalBox">
                    {legalConsent && <Icon name="check" size={11} />}
                  </span>
                  <span>
                    {tr("Potvrđujem da imam najmanje 18 godina, da sam pročitao/la Politiku privatnosti i da prihvatam","I confirm that I am at least 18, have read the Privacy Policy and accept","Ich bestätige, dass ich mindestens 18 Jahre alt bin, die Datenschutzerklärung gelesen habe und akzeptiere")} <Link to="/terms" target="_blank">{tr("Uslove korišćenja","Terms of Use","Nutzungsbedingungen")}</Link> ·{" "}
                    <Link to="/privacy" target="_blank">{tr("Politiku privatnosti","Privacy Policy","Datenschutzerklärung")}</Link>
                    {isHost && (
                      <>
                         · <Link to="/host-terms" target="_blank">{tr("Uslove za domaćine","Host Terms","Gastgeberbedingungen")}</Link> ·{" "}
                        <Link to="/safety" target="_blank">{tr("Bezbednosna pravila","Safety Rules","Sicherheitsregeln")}</Link>
                      </>
                    )}.
                  </span>
                </label>

                {error && <div className="error" role="alert">{error}</div>}

                <button className="submit" type="submit" disabled={loading || authLoading}>
                  <span>
                    {loading
                      ? tr("Kreiranje naloga...","Creating account...","Konto wird erstellt...")
                      : onboarding ? (isHost ? tr("Završi registraciju domaćina","Complete host registration","Gastgeberregistrierung abschließen") : tr("Završi registraciju istraživača","Complete explorer registration","Entdeckerregistrierung abschließen")) : isHost
                      ? tr("Kreiraj nalog domaćina","Create host account","Gastgeberkonto erstellen")
                      : tr("Kreiraj nalog","Create account","Konto erstellen")}
                  </span>
                  {!loading && <Icon name="arrow" size={18} />}
                </button>
              </form>

              

              <p className="loginText">
                {tr("Već imaš nalog?","Already have an account?","Schon ein Konto?")} <Link to="/login"><Localized text="Prijavi se" /></Link>
              </p>
            </div>
          </section>
        </section>
      </main>
    </>
  );
}

const css = `
.moSignup,.moSignup *{box-sizing:border-box}
.moSignup{font-family:Inter,system-ui,sans-serif;background:#f6f4ed;color:#202822;min-height:100svh;width:100%}
.moSignup a{text-decoration:none;color:inherit}
.moSignup button,.moSignup input{font:inherit}
.moSignup .ambient,.moSignup .mountain,.moSignup .brandMini{display:none}
.moSignup .authShell{position:relative;min-height:100svh;isolation:isolate}
.moSignup .photoLayer{position:absolute;inset:0 48% 0 0;background:#233d32 url('/auth/login-bg.jpg') center/cover no-repeat;z-index:-1}
.moSignup .photoShade{position:absolute;inset:0;background:linear-gradient(0deg,#10291dd9,transparent 75%),linear-gradient(180deg,#10291d55,transparent 35%)}
.moSignup .topBrand{position:absolute;top:32px;left:36px;z-index:2}
.moSignup .brand{display:flex;align-items:center;gap:10px;color:white}
.moSignup .brandMark{display:grid;place-items:center;width:38px;height:38px;border:1px solid #ffffff80;border-radius:50%;background:#ffffff20;backdrop-filter:blur(10px)}
.moSignup .brandText{font-size:23px;font-weight:750;letter-spacing:-1px}
.moSignup .brandText span{color:#dce5cc}
.moSignup .authContent{display:grid;grid-template-columns:52% 48%;min-height:100svh;align-items:stretch}
.moSignup .intro{align-self:end;padding:100px 9% 56px;color:white}
.moSignup .introTag{display:flex;align-items:center;gap:8px;font-size:11px;letter-spacing:.16em;font-weight:600;color:#e4ead7}
.moSignup .intro h1{font-family:Georgia,serif;font-size:clamp(38px,4.5vw,68px);font-weight:400;line-height:1.08;letter-spacing:-.045em;margin:16px 0}
.moSignup .intro p{font-size:15px;line-height:1.65;max-width:350px;color:#f0f2e9;margin:0}
.moSignup .authPanel{align-self:center;width:min(100%,440px);justify-self:center;padding:32px 30px}
.moSignup .panelEyebrow{font-size:11px;letter-spacing:.18em;font-weight:700;color:#65775d}
.moSignup .panelTop h2{font-size:36px;line-height:1.15;letter-spacing:-1.5px;margin:8px 0 24px;color:#233d32;font-weight:650}
.moSignup .googleLogin,.moSignup .submit{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;min-height:48px;border-radius:9px;font-size:14px;font-weight:650;cursor:pointer}
.moSignup .googleLogin{background:white;color:#202822;border:1px solid #d6dbd1}
.moSignup .authDivider{display:flex;align-items:center;gap:12px;font-size:12px;color:#657166;margin:20px 0}
.moSignup .authDivider:before,.moSignup .authDivider:after{content:"";flex:1;height:1px;background:#d9ddd3}
.moSignup .form{display:grid;gap:14px;margin:0}
.moSignup .field{display:grid;gap:7px;margin:0;font-size:13px;font-weight:600;color:#233d32}
.moSignup .control{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 13px;border:1px solid #d6dbd1;background:white;border-radius:9px;color:#65775d}
.moSignup .control:focus-within{border-color:#233d32;box-shadow:0 0 0 2px #87957944}
.moSignup .control input{flex:1;min-width:0;width:100%;height:46px;padding:0;border:0;background:transparent;color:#202822;font-size:16px;outline:none;box-shadow:none}
.moSignup .eyeButton{border:0;background:transparent;color:#65775d;display:grid;place-items:center;padding:6px;cursor:pointer}
.moSignup .loginOptions{text-align:right;font-size:12px}
.moSignup .forgotLink,.moSignup .loginText a{color:#233d32;font-weight:700;text-decoration:underline;text-underline-offset:3px}
.moSignup .submit{background:#233d32;color:white;border:0;justify-content:space-between;padding:0 17px}
.moSignup button:disabled{opacity:.65;cursor:wait}
.moSignup .loginText{text-align:center;font-size:13px;color:#657166;margin:24px 0 0}
.moSignup .loginError{color:#9e3029;font-size:13px;background:#fae9e5;padding:8px 12px;border-radius:8px}
.moSignup .loginError p{margin:0}
.moSignup :focus-visible{outline:2px solid #65775d;outline-offset:3px}
@media(max-width:760px){
.moSignup .authContent{grid-template-columns:1fr;grid-template-rows:auto 1fr}
.moSignup .photoLayer{inset:0 0 auto;height:245px}
.moSignup .topBrand{top:18px;left:22px}
.moSignup .brandText{font-size:20px}
.moSignup .intro{height:245px;padding:95px 24px 24px;display:flex;flex-direction:column;justify-content:end}
.moSignup .intro h1{font-size:38px;margin:8px 0}
.moSignup .intro p{font-size:12px;line-height:1.4}
.moSignup .introTag{font-size:9px}
.moSignup .authPanel{padding:26px 24px 32px;align-self:start}
.moSignup .panelTop h2{font-size:30px;margin-bottom:18px}
}

@media(max-width:760px){
.moSignup{background:#142b22}
.moSignup .photoLayer{inset:0;height:auto;background-position:center}
.moSignup .photoShade{background:linear-gradient(180deg,#10291d55,#10291d33 30%,#10291d99)}
.moSignup .authContent{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;min-height:100svh;padding:90px 20px 28px}
.moSignup .intro{height:auto;align-self:stretch;padding:0 8px;color:white}
.moSignup .intro h1{font-size:36px}
.moSignup .intro p{display:none}
.moSignup .authPanel{align-self:center;width:min(100%,420px);padding:24px;background:rgba(19,39,31,.58);border:1px solid #ffffff40;border-radius:24px;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 20px 60px #0003;color:white}
.moSignup .panelEyebrow,.moSignup .authDivider,.moSignup .loginText{color:#e3eadc}
.moSignup .panelTop h2,.moSignup .field,.moSignup .forgotLink,.moSignup .loginText a{color:#fff}
.moSignup .authDivider:before,.moSignup .authDivider:after{background:#ffffff40}
.moSignup .control{background:#ffffffeb;border-color:#ffffff66}
.moSignup .submit{background:#e1e8d4;color:#233d32}
.moSignup .googleLogin{background:#fff}
}

.moSignup .authPanel{width:min(100%,490px)}
.moSignup .panelTop h2{font-size:32px;margin-bottom:18px}
.moSignup .roleSwitch{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:20px}
.moSignup .roleSwitch button{display:flex;align-items:center;gap:8px;text-align:left;min-width:0;padding:12px 9px;border:1px solid #d6dbd1;border-radius:12px;background:#fff;color:#233d32;cursor:pointer}
.moSignup .roleSwitch button.active{background:#e3eadb;border-color:#65775d}
.moSignup .roleIcon{display:grid;place-items:center;flex-shrink:0}
.moSignup .roleSwitch strong,.moSignup .roleSwitch small{display:block}
.moSignup .roleSwitch strong{font-size:13px}
.moSignup .roleSwitch small{font-size:11px;margin-top:3px}
.moSignup .roleCheck{margin-left:auto;flex-shrink:0}
.moSignup .legal{display:flex;align-items:flex-start;gap:10px;font-size:12px;line-height:1.6;color:#49574c;cursor:pointer}
.moSignup .legal input{appearance:auto;accent-color:#233d32;width:18px;height:18px;flex-shrink:0;margin:2px 0 0}
.moSignup .legalBox{display:none}
.moSignup .legal a{text-decoration:underline;font-weight:600}
.moSignup .error{background:#fae9e5;color:#9e3029;padding:10px;border-radius:8px;font-size:13px}
@media(max-width:760px){
.moSignup .authContent{justify-content:flex-start;gap:12px;padding-top:80px}
.moSignup .intro h1{font-size:30px}
.moSignup .authPanel{padding:20px}
.moSignup .panelTop h2{font-size:27px}
.moSignup .roleSwitch{gap:8px;margin-bottom:16px}
.moSignup .roleSwitch button{padding:10px 7px;background:#ffffff15;border-color:#ffffff50;color:white}
.moSignup .roleSwitch button.active{background:#e3eadb;color:#233d32;border-color:#e3eadb}
.moSignup .legal{color:#f0f2e9}
.moSignup .roleSwitch small{font-size:10px}
.moSignup .roleCheck{display:none}
}
.moSignup .googleSignupNote{text-align:center;font-size:11px;margin:6px 0;color:inherit}
.moSignup .authDivider{margin:12px 0}
.moSignup .googleLogin:disabled{cursor:not-allowed}
`;
