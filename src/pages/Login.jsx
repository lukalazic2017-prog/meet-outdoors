import {clearBookingReturn,rememberBookingReturn,validBookingReturn} from "../utils/bookingReturn";
import { useLanguage } from "../i18n";
import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { clearGoogleSignupRole } from "../utils/googleSignupIntent";

function Icon({
  name,
  size = 20,
  strokeWidth = 2,
  fill = "none",
  className = "",
}) {
  const icons = {
    arrowRight: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),

    arrowLeft: (
      <>
        <path d="M19 12H5" />
        <path d="m11 18-6-6 6-6" />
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

    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
      </>
    ),

    shield: (
      <>
        <path d="M12 3 5 6v5c0 4.6 2.9 8.4 7 10 4.1-1.6 7-5.4 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),

    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2" />
        <path d="M16 4.5a3 3 0 0 1 0 6" />
        <path d="M17 13a5 5 0 0 1 4 5v2" />
      </>
    ),

    sparkles: (
      <>
        <path d="m12 3 1.1 3.4L16.5 8l-3.4 1.6L12 13l-1.1-3.4L7.5 8l3.4-1.6L12 3Z" />
        <path d="m19 14 .7 2.1L22 17l-2.3.9L19 20l-.7-2.1L16 17l2.3-.9L19 14Z" />
      </>
    ),

    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
      </>
    ),

    check: <path d="m5 12 4 4L19 6" />,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

export default function Login() {
  const { language, setLanguage } = useLanguage();
  const tr = index => [["Priroda te čeka.","Nature is waiting for you.","Die Natur wartet auf dich."],["ISTRAŽI. DOŽIVI. PAMTI.","EXPLORE. EXPERIENCE. REMEMBER.","ENTDECKEN. ERLEBEN. ERINNERN."],["Otkrij mesta koja ćeš pamtiti. Upoznaj ljude koji dele tvoju strast prema prirodi.","Discover unforgettable places. Meet people who share your passion for nature.","Entdecke unvergessliche Orte. Triff Menschen, die deine Leidenschaft für die Natur teilen."],["PRIJAVA","LOG IN","ANMELDEN"],["Dobro došli.","Welcome.","Willkommen."],["Povezivanje...","Connecting...","Verbindung wird hergestellt..."],["Nastavi preko Google-a","Continue with Google","Mit Google fortfahren"],["ili putem email adrese","or with email","oder per E-Mail"],["Email adresa","Email address","E-Mail-Adresse"],["Lozinka","Password","Passwort"],["Unesi svoju lozinku","Enter your password","Passwort eingeben"],["Sakrij lozinku","Hide password","Passwort ausblenden"],["Prikaži lozinku","Show password","Passwort anzeigen"],["Zaboravljena lozinka?","Forgot password?","Passwort vergessen?"],["Prijavljivanje...","Logging in...","Anmeldung läuft..."],["Prijavi se","Log in","Anmelden"],["Nemaš nalog?","No account?","Noch kein Konto?"],["Kreiraj nalog","Create account","Konto erstellen"],["Došlo je do greške prilikom prijavljivanja.","Login failed.","Anmeldung fehlgeschlagen."],["Email adresa ili lozinka nisu ispravni.","Incorrect email or password.","E-Mail-Adresse oder Passwort falsch."],["Potvrdi svoju email adresu pre prijavljivanja.","Confirm your email before logging in.","Bestätige deine E-Mail-Adresse vor der Anmeldung."],["Previše pokušaja prijavljivanja. Pokušaj ponovo malo kasnije.","Too many login attempts. Try again later.","Zu viele Anmeldeversuche. Versuche es später erneut."],["Nije moguće povezivanje sa serverom. Proveri internet vezu.","Cannot connect. Check your internet connection.","Keine Verbindung. Prüfe deine Internetverbindung."],["Unesi email adresu i lozinku.","Enter your email and password.","Gib deine E-Mail-Adresse und dein Passwort ein."],["Korisnički nalog nije pronađen.","Account not found.","Konto nicht gefunden."],["Profil korisnika nije pronađen.","Profile not found.","Profil nicht gefunden."]][index][language === "de" ? 2 : language === "en" ? 1 : 0];
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function translateAuthError(message) {
    if (!message) {
      return tr(18);
    }

    const normalizedMessage = message.toLowerCase();

    if (normalizedMessage.includes("invalid login credentials")) {
      return tr(19);
    }

    if (normalizedMessage.includes("email not confirmed")) {
      return tr(20);
    }

    if (normalizedMessage.includes("too many requests")) {
      return tr(21);
    }

    if (normalizedMessage.includes("network")) {
      return tr(22);
    }

    return message;
  }

  async function handleLogin(event) {
    event.preventDefault();

    if (!email.trim() || !password) {
      setError(tr(23));
      return;
    }

    rememberBookingReturn(location.state?.bookingReturn);
    setLoading(true);
    setError("");

    try {
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (loginError) {
        throw loginError;
      }

      const userId = data.user?.id;

      if (!userId) {
        throw new Error(tr(24));
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, username")
        .eq("id", userId)
        .single();

      if (profileError) {
        throw profileError;
      }

      if (!profile) {
        throw new Error(tr(25));
      }

      if (!profile.username) {
        navigate("/edit-profile");
        return;
      }

      if (validBookingReturn(location.state?.bookingReturn)) {
        clearBookingReturn();
        navigate(location.state.bookingReturn,{replace:true});
        return;
      }

      if (location.state?.requestDraft && typeof location.state.requestDraft === "object") {
        navigate("/create-request", { replace:true, state:{requestDraft:location.state.requestDraft} });
        return;
      }
      if (typeof location.state?.requestLocation === "string" && location.state.requestLocation) {
        navigate(`/create-request?location=${encodeURIComponent(location.state.requestLocation)}`, { replace: true });
        return;
      }

      if (profile.role === "host") {
        navigate(`/h/${profile.username}`);
      } else {
        navigate(`/u/${profile.username}`);
      }
    } catch (err) {
      setError(translateAuthError(err.message));
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    clearGoogleSignupRole();
    rememberBookingReturn(location.state?.bookingReturn);
    setError("");
    setOauthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + "/" },
      });
      if (error) throw error;
    } catch (err) {
      clearBookingReturn();
      setError(translateAuthError(err.message));
      setOauthLoading(false);
    }
  }

  function handleEmailChange(event) {
    setEmail(event.target.value);

    if (error) {
      setError("");
    }
  }

  function handlePasswordChange(event) {
    setPassword(event.target.value);

    if (error) {
      setError("");
    }
  }

  return (
    <>
      <style>{css}</style>

      <main className="moLogin">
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

              <span className="brandText">
                Meet<span>Outdoors</span>
              </span>
            </Link>

            <select aria-label="Language" value={language} onChange={event=>{setLanguage(event.target.value);setError("");}} style={{marginTop:10,padding:6,borderRadius:8}}><option value="sr">Srpski</option><option value="en">English</option><option value="de">Deutsch</option></select>
          </header>

          <section className="authContent">
            <div className="intro">
              <span className="introTag">
                <Icon name="sparkles" size={13} />
                {tr(1)}
              </span>

              <h1>{tr(0)}</h1>

              <p>
                {tr(2)}
              </p>

              
            </div>

            <div className="authPanel">
              <div className="panelTop">
                <div>
                  <span className="panelEyebrow">{tr(3)}</span>
                  <h2>{tr(4)}</h2>
                </div>

                
              </div>

              <button type="button" className="googleLogin" onClick={handleGoogle} disabled={loading || oauthLoading}>
                <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.7 6-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.6-4.6l-6.7-5c-1.8 1.2-4.2 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.7v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 28a12 12 0 0 1 0-8V14.8H5.7a20 20 0 0 0 0 18.4Z"/><path fill="#EA4335" d="M24 11.6c3 0 5.7 1 7.8 3.1l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.7 14.8l6.9 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>
                {oauthLoading ? tr(5) : tr(6)}
              </button>
              <div className="authDivider"><span>{tr(7)}</span></div>
              <form className="form" onSubmit={handleLogin}>
                <label className="field">
                  <span>{tr(8)}</span>

                  <div className="control">
                    <Icon name="mail" size={17} />

                    <input
                      required
                      type="email"
                      value={email}
                      onChange={handleEmailChange}
                      placeholder="ime@email.com"
                      autoComplete="email"
                      disabled={loading || oauthLoading}
                    />
                  </div>
                </label>

                <label className="field">
                  <span>{tr(9)}</span>

                  <div className="control">
                    <Icon name="lock" size={17} />

                    <input
                      required
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={handlePasswordChange}
                      placeholder={tr(10)}
                      autoComplete="current-password"
                      disabled={loading || oauthLoading}
                    />

                    <button
                      type="button"
                      className="eyeButton"
                      onClick={() => setShowPassword((current) => !current)}
                      aria-label={showPassword ? tr(11) : tr(12)}
                      disabled={loading || oauthLoading}
                    >
                      <Icon name={showPassword ? "eyeOff" : "eye"} size={17} />
                    </button>
                  </div>
                </label>

                <div className="loginOptions">
                  

                  <Link to="/forgot-password" className="forgotLink">
                    {tr(13)}
                  </Link>
                </div>

                {error && (
                  <div className="loginError" role="alert">
                    <p>{error}</p>
                  </div>
                )}

                <button className="submit" type="submit" disabled={loading || oauthLoading}>
                  <span>{loading ? tr(14) : tr(15)}</span>

                  {loading ? (
                    <span className="buttonLoader" />
                  ) : (
                    <Icon name="arrowRight" size={18} />
                  )}
                </button>
              </form>

              

              <p className="loginText">
                {tr(16)} <Link to="/signup">{tr(17)}</Link>
              </p>
            </div>
          </section>
        </section>
      </main>
    </>
  );
}

const css = `
.moLogin,.moLogin *{box-sizing:border-box}
.moLogin{font-family:Inter,system-ui,sans-serif;background:#f6f4ed;color:#202822;min-height:100svh;width:100%}
.moLogin a{text-decoration:none;color:inherit}
.moLogin button,.moLogin input{font:inherit}
.moLogin .ambient,.moLogin .mountain,.moLogin .brandMini{display:none}
.moLogin .authShell{position:relative;min-height:100svh;isolation:isolate}
.moLogin .photoLayer{position:absolute;inset:0 48% 0 0;background:#233d32 url('/auth/login-bg.jpg') center/cover no-repeat;z-index:-1}
.moLogin .photoShade{position:absolute;inset:0;background:linear-gradient(0deg,#10291dd9,transparent 75%),linear-gradient(180deg,#10291d55,transparent 35%)}
.moLogin .topBrand{position:absolute;top:32px;left:36px;z-index:2}
.moLogin .brand{display:flex;align-items:center;gap:10px;color:white}
.moLogin .brandMark{display:grid;place-items:center;width:38px;height:38px;border:1px solid #ffffff80;border-radius:50%;background:#ffffff20;backdrop-filter:blur(10px)}
.moLogin .brandText{font-size:23px;font-weight:750;letter-spacing:-1px}
.moLogin .brandText span{color:#dce5cc}
.moLogin .authContent{display:grid;grid-template-columns:52% 48%;min-height:100svh;align-items:stretch}
.moLogin .intro{align-self:end;padding:100px 9% 56px;color:white}
.moLogin .introTag{display:flex;align-items:center;gap:8px;font-size:11px;letter-spacing:.16em;font-weight:600;color:#e4ead7}
.moLogin .intro h1{font-family:Georgia,serif;font-size:clamp(38px,4.5vw,68px);font-weight:400;line-height:1.08;letter-spacing:-.045em;margin:16px 0}
.moLogin .intro p{font-size:15px;line-height:1.65;max-width:350px;color:#f0f2e9;margin:0}
.moLogin .authPanel{align-self:center;width:min(100%,440px);justify-self:center;padding:32px 30px}
.moLogin .panelEyebrow{font-size:11px;letter-spacing:.18em;font-weight:700;color:#65775d}
.moLogin .panelTop h2{font-size:36px;line-height:1.15;letter-spacing:-1.5px;margin:8px 0 24px;color:#233d32;font-weight:650}
.moLogin .googleLogin,.moLogin .submit{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;min-height:48px;border-radius:9px;font-size:14px;font-weight:650;cursor:pointer}
.moLogin .googleLogin{background:white;color:#202822;border:1px solid #d6dbd1}
.moLogin .authDivider{display:flex;align-items:center;gap:12px;font-size:12px;color:#657166;margin:20px 0}
.moLogin .authDivider:before,.moLogin .authDivider:after{content:"";flex:1;height:1px;background:#d9ddd3}
.moLogin .form{display:grid;gap:14px;margin:0}
.moLogin .field{display:grid;gap:7px;margin:0;font-size:13px;font-weight:600;color:#233d32}
.moLogin .control{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 13px;border:1px solid #d6dbd1;background:white;border-radius:9px;color:#65775d}
.moLogin .control:focus-within{border-color:#233d32;box-shadow:0 0 0 2px #87957944}
.moLogin .control input{flex:1;min-width:0;width:100%;height:46px;padding:0;border:0;background:transparent;color:#202822;font-size:16px;outline:none;box-shadow:none}
.moLogin .eyeButton{border:0;background:transparent;color:#65775d;display:grid;place-items:center;padding:6px;cursor:pointer}
.moLogin .loginOptions{text-align:right;font-size:12px}
.moLogin .forgotLink,.moLogin .loginText a{color:#233d32;font-weight:700;text-decoration:underline;text-underline-offset:3px}
.moLogin .submit{background:#233d32;color:white;border:0;justify-content:space-between;padding:0 17px}
.moLogin button:disabled{opacity:.65;cursor:wait}
.moLogin .loginText{text-align:center;font-size:13px;color:#657166;margin:24px 0 0}
.moLogin .loginError{color:#9e3029;font-size:13px;background:#fae9e5;padding:8px 12px;border-radius:8px}
.moLogin .loginError p{margin:0}
.moLogin :focus-visible{outline:2px solid #65775d;outline-offset:3px}
@media(max-width:760px){
.moLogin .authContent{grid-template-columns:1fr;grid-template-rows:auto 1fr}
.moLogin .photoLayer{inset:0 0 auto;height:245px}
.moLogin .topBrand{top:18px;left:22px}
.moLogin .brandText{font-size:20px}
.moLogin .intro{height:245px;padding:95px 24px 24px;display:flex;flex-direction:column;justify-content:end}
.moLogin .intro h1{font-size:38px;margin:8px 0}
.moLogin .intro p{font-size:12px;line-height:1.4}
.moLogin .introTag{font-size:9px}
.moLogin .authPanel{padding:26px 24px 32px;align-self:start}
.moLogin .panelTop h2{font-size:30px;margin-bottom:18px}
}

@media(max-width:760px){
.moLogin{background:#142b22}
.moLogin .photoLayer{inset:0;height:auto;background-position:center}
.moLogin .photoShade{background:linear-gradient(180deg,#10291d55,#10291d33 30%,#10291d99)}
.moLogin .authContent{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;min-height:100svh;padding:90px 20px 28px}
.moLogin .intro{height:auto;align-self:stretch;padding:0 8px;color:white}
.moLogin .intro h1{font-size:36px}
.moLogin .intro p{display:none}
.moLogin .authPanel{align-self:center;width:min(100%,420px);padding:24px;background:rgba(19,39,31,.58);border:1px solid #ffffff40;border-radius:24px;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 20px 60px #0003;color:white}
.moLogin .panelEyebrow,.moLogin .authDivider,.moLogin .loginText{color:#e3eadc}
.moLogin .panelTop h2,.moLogin .field,.moLogin .forgotLink,.moLogin .loginText a{color:#fff}
.moLogin .authDivider:before,.moLogin .authDivider:after{background:#ffffff40}
.moLogin .control{background:#ffffffeb;border-color:#ffffff66}
.moLogin .submit{background:#e1e8d4;color:#233d32}
.moLogin .googleLogin{background:#fff}
}
`;
