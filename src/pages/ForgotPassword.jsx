import { useLanguage } from "../i18n";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../supabaseClient";

function Icon({ name, size = 20, strokeWidth = 2 }) {
  const icons = {
    arrowLeft: (
      <>
        <path d="M19 12H5" />
        <path d="m11 18-6-6 6-6" />
      </>
    ),
    arrowRight: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 5 6v5c0 4.6 2.9 8.4 7 10 4.1-1.6 7-5.4 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
      </>
    ),
    lock: (
      <>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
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
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

export default function ForgotPassword() {
 const {language}=useLanguage();
 const translations={"Unesi email adresu.":["Enter your email address.","Gib deine E-Mail-Adresse ein."],"Greška prilikom slanja linka.":["Could not send the link.","Der Link konnte nicht gesendet werden."],"Proveri email":["Check your email","Prüfe deine E-Mails"],"Pošalji ponovo":["Send again","Erneut senden"],"Nazad na prijavu":["Back to login","Zurück zur Anmeldung"],"Oporavak naloga":["Account recovery","Kontowiederherstellung"],"Zaboravio si lozinku?":["Forgot your password?","Passwort vergessen?"],"Email adresa":["Email address","E-Mail-Adresse"],"Pošalji link za reset":["Send reset link","Link zum Zurücksetzen senden"],"Nova lozinka mora imati najmanje 8 karaktera.":["The new password must have at least 8 characters.","Das neue Passwort muss mindestens 8 Zeichen haben."],"Lozinke se ne poklapaju.":["Passwords do not match.","Die Passwörter stimmen nicht überein."],"Nova lozinka mora biti drugačija od prethodne.":["The new password must differ from the previous one.","Das neue Passwort muss sich vom bisherigen unterscheiden."],"Link za promenu lozinke je istekao ili više nije važeći.":["The password reset link has expired or is invalid.","Der Link zum Zurücksetzen ist abgelaufen oder ungültig."],"Promena lozinke nije uspela. Pokušaj ponovo.":["Password change failed. Try again.","Passwortänderung fehlgeschlagen. Versuche es erneut."],"Lozinka promenjena":["Password changed","Passwort geändert"],"Idi na prijavu":["Go to login","Zur Anmeldung"],"Nevažeći link":["Invalid link","Ungültiger Link"],"Ovaj link više ne važi.":["This link is no longer valid.","Dieser Link ist nicht mehr gültig."],"Pošalji novi link":["Send a new link","Neuen Link senden"],"Nova lozinka":["New password","Neues Passwort"],"Zaštiti svoj nalog.":["Protect your account.","Schütze dein Konto."],"Ponovi novu lozinku":["Repeat new password","Neues Passwort wiederholen"],"Sačuvaj novu lozinku":["Save new password","Neues Passwort speichern"],"Čuvanje...":["Saving...","Wird gespeichert..."],"Sakrij lozinku":["Hide password","Passwort ausblenden"],"Prikaži lozinku":["Show password","Passwort anzeigen"],"Postavi novu lozinku koju ne koristiš na drugim servisima.":["Choose a new password you do not use on other services.","Wähle ein neues Passwort, das du bei keinem anderen Dienst verwendest."],"Nova lozinka je sačuvana. Sada se prijavi sa novim podacima.":["Your new password is saved. Log in with your new credentials.","Dein neues Passwort wurde gespeichert. Melde dich mit den neuen Daten an."]};
 const tr=v=>language==="sr"?v:translations[v]?.[language==="de"?1:0]??v;

  const localized = (sr, en, de) => language === "de" ? de : language === "en" ? en : sr;

  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError(tr("Unesi email adresu."));
      return;
    }

    setLoading(true);
    setError("");

    try {
      const redirectTo = `${window.location.origin}/reset-password`;

      const { error: resetError } =
        await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo,
        });

      if (resetError) throw resetError;

      setSent(true);
    } catch (err) {
      console.error("SUPABASE RESET ERROR:", err);
      setError(err?.message || "Greška prilikom slanja linka.");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <>
        <ForgotPasswordStyles />
        <main className="recoveryPage">
          <section className="recoveryCard successCard">
            <span className="recoveryIcon success">
              <Icon name="check" size={25} />
            </span>

            <span className="recoveryKicker">{tr("Proveri email")}</span>
            <h1>{localized("Link je poslat.", "Link sent.", "Link gesendet.")}</h1>

            <p>
              {localized("Ako postoji MeetOutdoors nalog povezan sa adresom", "If a MeetOutdoors account is associated with", "Falls ein MeetOutdoors-Konto mit der Adresse")} <strong>{email.trim()}</strong>{localized(", dobićeš email sa linkom za promenu lozinke.", ", you will receive a password reset email.", " verbunden ist, erhältst du eine E-Mail zum Zurücksetzen des Passworts.")}
            </p>

            <div className="recoveryNotice">
              <Icon name="shield" size={17} />
              <span>
                {localized("Iz bezbednosnih razloga ne potvrđujemo da li određena email adresa postoji u sistemu.", "For security, we do not confirm whether an email address exists in the system.", "Aus Sicherheitsgründen bestätigen wir nicht, ob eine E-Mail-Adresse im System vorhanden ist.")}
              </span>
            </div>

            <button
              type="button"
              className="secondaryButton"
              onClick={() => {
                setSent(false);
                setError("");
              }}
            >
              {tr("Pošalji ponovo")}
            </button>

            <Link to="/login" className="primaryButton">
              {tr("Nazad na prijavu")}
              <Icon name="arrowRight" size={18} />
            </Link>
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      <ForgotPasswordStyles />

      <main className="recoveryPage">
        <section className="recoveryCard">
          <Link to="/login" className="backLink">
            <Icon name="arrowLeft" size={17} />
            {tr("Nazad na prijavu")}
          </Link>

          <span className="recoveryIcon">
            <Icon name="lock" size={24} />
          </span>

          <span className="recoveryKicker">{tr("Oporavak naloga")}</span>
          <h1>{tr("Zaboravio si lozinku?")}</h1>
          <p className="recoveryLead">
            {localized("Unesi email adresu svog MeetOutdoors naloga. Poslaćemo ti siguran link preko kog možeš da postaviš novu lozinku.", "Enter the email address of your MeetOutdoors account. We will send a secure link to set a new password.", "Gib die E-Mail-Adresse deines MeetOutdoors-Kontos ein. Wir senden dir einen sicheren Link, mit dem du ein neues Passwort festlegen kannst.")}
          </p>

          <form className="recoveryForm" onSubmit={handleSubmit}>
            <label>
              <span>{tr("Email adresa")}</span>
              <div className="inputWrap">
                <Icon name="mail" size={18} />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="ime@email.com"
                  autoComplete="email"
                  disabled={loading}
                  required
                />
              </div>
            </label>

            {error && (
              <div className="recoveryError" role="alert">
                <Icon name="alert" size={18} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="primaryButton buttonReset"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="buttonLoader" />
                  {localized("Slanje...", "Sending...", "Wird gesendet...")}
                </>
              ) : (
                <>
                  {tr("Pošalji link za reset")}
                  <Icon name="arrowRight" size={18} />
                </>
              )}
            </button>
          </form>

          <div className="securityNote">
            <Icon name="shield" size={16} />
            <span>
              {localized("Otvori link u istom pregledaču i na istom uređaju sa kog si ga zatražio.", "Open the link in the same browser and on the same device you requested it from.", "Öffne den Link im selben Browser und auf demselben Gerät, mit dem du ihn angefordert hast.")}
            </span>
          </div>
        </section>
      </main>
    </>
  );
}

function ForgotPasswordStyles() {
  return (
    <style>{`
      *{box-sizing:border-box}
      body{margin:0;background:#f4f5ef}
      button,input{font:inherit}
      button,a{-webkit-tap-highlight-color:transparent}
      .recoveryPage{
        min-height:100vh;display:grid;place-items:center;padding:32px 20px;
        background:
          radial-gradient(circle at 20% 10%,rgba(164,196,127,.18),transparent 28%),
          radial-gradient(circle at 90% 90%,rgba(35,79,52,.08),transparent 30%),
          #f4f5ef;
        color:#17271f;
        font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif
      }
      .recoveryCard{
        width:min(560px,100%);padding:34px;border:1px solid rgba(32,57,42,.09);
        border-radius:28px;background:rgba(255,255,255,.88);
        box-shadow:0 24px 70px rgba(24,46,31,.09);backdrop-filter:blur(18px)
      }
      .recoveryCard a{text-decoration:none}
      .backLink{
        display:inline-flex;align-items:center;gap:7px;margin-bottom:34px;
        color:#6b786f;font-size:12px;font-weight:800;transition:.18s ease
      }
      .backLink:hover{gap:10px;color:#2f4e39}
      .recoveryIcon{
        display:grid;place-items:center;width:48px;height:48px;margin-bottom:20px;
        border-radius:15px;background:#183b27;color:#d1f49d;
        box-shadow:0 10px 24px rgba(24,59,39,.16)
      }
      .recoveryIcon.success{background:#edf7df;color:#41692d;box-shadow:none}
      .recoveryKicker{
        display:block;margin-bottom:10px;color:#739454;font-size:10px;
        font-weight:900;letter-spacing:.14em;text-transform:uppercase
      }
      .recoveryCard h1{
        margin:0;font-size:clamp(38px,7vw,58px);line-height:.98;
        letter-spacing:-.065em
      }
      .recoveryLead,.recoveryCard>p{
        margin:17px 0 0;color:#718078;font-size:14px;line-height:1.7
      }
      .recoveryCard>p strong{color:#263b2f}
      .recoveryForm{display:grid;gap:18px;margin-top:30px}
      .recoveryForm label{display:grid;gap:8px}
      .recoveryForm label>span{font-size:11px;font-weight:850;color:#45544b}
      .inputWrap{
        display:flex;align-items:center;gap:11px;min-height:58px;padding:0 16px;
        border:1px solid #d7ded5;border-radius:17px;background:#fff;color:#7b8980;
        transition:.18s ease
      }
      .inputWrap:focus-within{
        border-color:#739454;box-shadow:0 0 0 4px rgba(115,148,84,.11)
      }
      .inputWrap input{
        width:100%;min-width:0;min-height:56px;border:0;outline:0;
        background:transparent;color:#17271f;font-size:13px
      }
      .inputWrap input::placeholder{color:#a0aaa2}
      .recoveryError{
        display:flex;align-items:flex-start;gap:9px;padding:12px 13px;
        border:1px solid #efc9c0;border-radius:13px;background:#fff4f1;
        color:#994637;font-size:11px;font-weight:700;line-height:1.5
      }
      .primaryButton,.secondaryButton{
        display:flex;align-items:center;justify-content:center;gap:8px;min-height:54px;
        width:100%;border-radius:16px;font-size:12px;font-weight:900;cursor:pointer;
        transition:.18s ease
      }
      .primaryButton{
        border:0;background:#183b27;color:#fff;text-decoration:none;
        box-shadow:0 13px 30px rgba(24,59,39,.17)
      }
      .primaryButton:hover{transform:translateY(-1px);background:#214d34}
      .primaryButton:disabled{opacity:.62;cursor:not-allowed;transform:none}
      .buttonReset{margin:0}
      .secondaryButton{
        margin-top:26px;border:1px solid #d9e0d8;background:#fff;color:#385042
      }
      .successCard{text-align:left}
      .successCard .primaryButton{margin-top:10px}
      .recoveryNotice,.securityNote{
        display:flex;align-items:flex-start;gap:9px;margin-top:22px;padding:13px;
        border-radius:14px;background:#f1f5ed;color:#65746b;font-size:10px;line-height:1.55
      }
      .recoveryNotice svg,.securityNote svg{flex:0 0 auto;color:#678a4b}
      .buttonLoader{
        width:16px;height:16px;border:2px solid rgba(255,255,255,.35);
        border-top-color:#fff;border-radius:50%;animation:spin .75s linear infinite
      }
      @keyframes spin{to{transform:rotate(360deg)}}
      @media(max-width:600px){
        .recoveryPage{padding:18px 12px}
        .recoveryCard{padding:25px 20px;border-radius:22px}
        .backLink{margin-bottom:28px}
      }

      .recoveryPage{position:relative;isolation:isolate;min-height:100svh;background:#f6f4ed;grid-template-columns:52% 48%;padding:32px 0;color:#233d32}
      .recoveryPage::before{content:"";position:absolute;inset:0 48% 0 0;background:linear-gradient(0deg,#10291dc9,transparent 80%),url('/auth/login-bg.jpg') center/cover;z-index:-1}
      .recoveryPage::after{content:"MeetOutdoors";position:absolute;top:32px;left:36px;color:white;font-size:24px;font-weight:750;letter-spacing:-1px}
      .recoveryPage .recoveryCard{grid-column:2;width:min(440px,100%);padding:32px 30px;background:transparent;border:0;box-shadow:none;backdrop-filter:none}
      .recoveryPage .recoveryCard h1{font-size:36px;line-height:1.15;letter-spacing:-1.5px;font-weight:650}
      .recoveryPage .primaryButton{background:#233d32;border-radius:9px;font-size:14px;min-height:48px}
      .recoveryPage .inputWrap{border-radius:9px;min-height:48px}
      .recoveryPage .inputWrap input{font-size:16px;min-height:46px}
      .recoveryPage .recoveryCard label>span{font-size:13px}
      @media(max-width:760px){
        .recoveryPage{display:flex;justify-content:center;align-items:center;padding:90px 20px 28px;background:#142b22}
        .recoveryPage::before{inset:0;background:linear-gradient(180deg,#10291d55,#10291d99),url('/auth/login-bg.jpg') center/cover}
        .recoveryPage::after{top:20px;left:22px;font-size:20px}
        .recoveryPage .recoveryCard{padding:24px;background:rgba(19,39,31,.68);border:1px solid #ffffff40;border-radius:24px;backdrop-filter:blur(18px);color:white}
        .recoveryPage .recoveryCard h1{font-size:30px;color:white}
        .recoveryPage .recoveryCard>p,.recoveryPage .recoveryCard label>span,.recoveryPage .backLink,.recoveryPage .textLink,.recoveryPage .recoveryCard>p strong,.recoveryPage .strengthRow small{color:#e3eadc}
        .recoveryPage .recoveryCard [class$="Kicker"]{color:#dce5cc}
        .recoveryPage .primaryButton{background:#e1e8d4;color:#233d32}
      }
    `}</style>
  );
}
