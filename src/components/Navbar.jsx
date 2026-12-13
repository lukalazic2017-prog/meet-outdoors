import { useEffect, useMemo, useState } from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

import { supabase } from "../supabaseClient";



import { useLanguage } from "../i18n";

function Icon({ name, size = 20, strokeWidth = 2 }) {

  const icons = {

    menu: (

      <>

        <path d="M4 8h16" />

        <path d="M4 16h16" />

      </>

    ),

    close: (

      <>

        <path d="M6 6l12 12" />

        <path d="M18 6 6 18" />

      </>

    ),

    bell: (

      <>

        <path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />

        <path d="M10 21h4" />

      </>

    ),

    compass: (

      <>

        <circle cx="12" cy="12" r="9" />

        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />

      </>

    ),

    sparkle: (

      <>

        <path d="m12 3 1.1 3.3L16 8l-2.9 1.7L12 13l-1.1-3.3L8 8l2.9-1.7L12 3Z" />

        <path d="m18 14 .7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14Z" />

      </>

    ),

    map: (

      <>

        <path d="m9 18-6 3V6l6-3 6 3 6-3v15l-6 3-6-3Z" />

        <path d="M9 3v15M15 6v15" />

      </>

    ),

    calendar: (

      <>

        <rect x="3" y="5" width="18" height="16" rx="2" />

        <path d="M16 3v4M8 3v4M3 10h18" />

      </>

    ),

    home: (

      <>

        <path d="m3 11 9-8 9 8" />

        <path d="M5 10v10h14V10" />

        <path d="M9 20v-6h6v6" />

      </>

    ),

    tool: (

      <>

        <path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.3 2.3-3-3 2.3-2.3Z" />

      </>

    ),

    package: (

      <>

        <path d="m12 3 8 4-8 4-8-4 8-4Z" />

        <path d="m4 7 8 4 8-4" />

        <path d="M4 7v10l8 4 8-4V7" />

        <path d="M12 11v10" />

      </>

    ),

    users: (

      <>

        <circle cx="9" cy="8" r="3" />

        <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2" />

        <path d="M16 4.5a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v2" />

      </>

    ),

    user: (

      <>

        <circle cx="12" cy="8" r="4" />

        <path d="M4 21a8 8 0 0 1 16 0" />

      </>

    ),

    edit: (

      <>

        <path d="M12 20h9" />

        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />

      </>

    ),

    dashboard: (

      <>

        <rect x="3" y="3" width="7" height="7" rx="2" />

        <rect x="14" y="3" width="7" height="7" rx="2" />

        <rect x="3" y="14" width="7" height="7" rx="2" />

        <rect x="14" y="14" width="7" height="7" rx="2" />

      </>

    ),

    logout: (

      <>

        <path d="M10 5H5v14h5" />

        <path d="M14 8l4 4-4 4" />

        <path d="M18 12H9" />

      </>

    ),

    arrow: (

      <>

        <path d="M5 12h14" />

        <path d="m13 6 6 6-6 6" />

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



export default function Navbar() {

  const { language, setLanguage, t } = useLanguage();
  const labels = {
    sr: ["Istraži","Moje potražnje","Mapa","Avanture","Usluge","Iznajmljivanje","Moj profil","Uredi profil","Kreiraj nalog"],
    en: ["Explore","My requests","Map","Adventures","Services","Rentals","My profile","Edit profile","Create account"],
    de: ["Entdecken","Meine Anfragen","Karte","Abenteuer","Dienstleistungen","Vermietung","Mein Profil","Profil bearbeiten","Konto erstellen"]
  }[language];
  const navigate = useNavigate();

  const location = useLocation();

  const { profile, loading, logout, isAdmin } = useAuth();



  const hideNavbar =

    location.pathname === "/login" ||

    location.pathname === "/signup";



  const [open, setOpen] = useState(false);

  const [unreadCount, setUnreadCount] = useState(0);
  const [incomingNotice, setIncomingNotice] = useState(null);



  useEffect(() => {

    setOpen(false);

  }, [location.pathname]);



  useEffect(() => {

    document.body.style.overflow = open ? "hidden" : "";

    return () => {

      document.body.style.overflow = "";

    };

  }, [open]);



  useEffect(() => {

    if (!profile?.id) {

      setUnreadCount(0);

      return;

    }



    let active = true;



    async function loadUnreadCount() {

      const { count, error } = await supabase

        .from("notifications")

        .select("id", { count: "exact", head: true })

        .eq("user_id", profile.id)

        .or("is_read.eq.false,is_read.is.null");



      if (!active) return;

      if (error) {

        console.error("Greška pri učitavanju obaveštenja:", error);

        return;

      }



      setUnreadCount(count || 0);

    }



    loadUnreadCount();

    const channel = supabase

      .channel(`navbar-notifications-${profile.id}`)

      .on(

        "postgres_changes",

        {

          event: "*",

          schema: "public",

          table: "notifications",

          filter: `user_id=eq.${profile.id}`,

        },

        (payload) => {
          loadUnreadCount();
          if (payload.eventType === "INSERT" && payload.new?.user_id === profile.id) {
            const notification = payload.new;
            setIncomingNotice({ id: notification.id, title: notification.title || "Novo obaveštenje", message: notification.message || "Imaš novo obaveštenje.", intentId: notification.adventure_intent_id });
          }
        }

      )

      .subscribe();



    return () => {

      active = false;

      supabase.removeChannel(channel);

    };

  }, [profile?.id]);



  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  async function handleLogout() {

    await logout();

    setOpen(false);

    navigate("/");

  }



  const profileUrl =

    profile?.role === "host"

      ? `/h/${profile.username}`

      : `/u/${profile?.username}`;



  const initials = useMemo(() => {

    const value =

      profile?.full_name ||

      profile?.username ||

      "MeetOutdoors";



    return value

      .split(" ")

      .filter(Boolean)

      .slice(0, 2)

      .map((part) => part[0])

      .join("")

      .toUpperCase();

  }, [profile?.full_name, profile?.username]);



  const links = [

    { to: profile?.role==="host"?"/dashboard":"/", label: profile?.role==="host"?(language==="de"?"Geschäftsbereich":language==="en"?"Business":"Poslovni centar"):labels[0], icon: profile?.role==="host"?"dashboard":"compass" },

    { to: "/agent", label: "Agent", icon: "sparkle" },
    { to: "/marketplace", label: t("marketplace"), icon: "calendar" },
    ...(profile?.role === "user" ? [{ to: "/my-requests", label: labels[1], icon: "calendar" }] : []),

    { to: "/explore", label: labels[2], icon: "map" },

    { to: "/events", label: labels[3], icon: "calendar" },

    { to: "/stays", label: t("stays"), icon: "home" },

    { to: "/hosts?offer=service", label: labels[4], icon: "tool" },

    { to: "/hosts?offer=rental", label: labels[5], icon: "package" },

    { to: "/hosts", label: t("hosts"), icon: "users" },
    { to: "/about", label: language==="de"?"Über uns":language==="en"?"About us":"O nama", icon: "compass" },

  ];



  function isActive(path) {

    if (path === "/") return location.pathname === "/";



    const [pathname, query = ""] = path.split("?");



    if (location.pathname !== pathname && !location.pathname.startsWith(`${pathname}/`)) {

      return false;

    }



    if (!query) {

      // /hosts should not appear active while a specific offer filter nav item is active.

      if (pathname === "/hosts" && new URLSearchParams(location.search).get("offer")) {

        return false;

      }

      return true;

    }



    const wanted = new URLSearchParams(query);

    const current = new URLSearchParams(location.search);



    return [...wanted.entries()].every(([key, value]) => current.get(key) === value);

  }



  if (hideNavbar) return null;



  return (

    <>

      <NavbarStyles />
      {incomingNotice && <div className="moLiveToast" role="status" aria-live="polite">
        <div className="moLiveToastTop"><span className="moLiveToastIcon"><Icon name="bell" size={19}/></span><div><strong>{incomingNotice.title}</strong><small>Upravo stiglo · MeetOutdoors</small></div><button type="button" aria-label="Zatvori obaveštenje" onClick={() => setIncomingNotice(null)}>×</button></div>
        <p>{incomingNotice.message}</p>
        <Link onClick={() => setIncomingNotice(null)} to={incomingNotice.intentId && profile?.role === "user" ? `/agent/request/${incomingNotice.intentId}` : "/notifications"}>Pogledaj obaveštenje →</Link>
      </div>}



      <header className="moNav">

        <button

          type="button"

          className="moMobileMenu" aria-controls="moNavigationMenu"

          onClick={() => setOpen((value) => !value)}

          aria-label={open ? "Zatvori meni" : "Otvori meni"}

          aria-expanded={open}

        >

          <Icon name={open ? "close" : "menu"} size={23} strokeWidth={2} />

        </button>



        <Link to={profile?.role==="host"?"/dashboard":"/"} className="moBrand" aria-label="MeetOutdoors početna">

          <span className="moBrandMark" aria-hidden="true">

            <svg viewBox="0 0 24 24">

              <path d="M3.5 18.5 9.2 8.7l3.1 5.1 2.1-3.4 6.1 8.1" />

              <path d="M5.2 18.5h13.6" />

              <path d="M16.9 5.2v3.2M15.3 6.8h3.2" />

            </svg>

          </span>

          <span className="moBrandWord">MeetOutdoors</span>

        </Link>



        <nav className="moDesktopLinks" aria-label="Glavna navigacija">

          {links.map((link) => (

            <Link

              key={link.to}

              to={link.to}

              aria-current={isActive(link.to) ? "page" : undefined}
              className={isActive(link.to) ? "active" : ""}

            >

              {link.label}

            </Link>

          ))}

        </nav>



        <div className="moActions">
          {!loading && isAdmin && (
            <Link to="/admin" className="moAdminShortcut" aria-label="Admin panel">
              <Icon name="dashboard" size={18} /> Admin
            </Link>
          )}

          {!loading && profile && (

            <Link

              to="/notifications"

              className="moBell"

              aria-label={t("notifications")}

            >

              <Icon name="bell" size={20} strokeWidth={2} />

              {unreadCount > 0 && (

                <span>{unreadCount > 99 ? "99+" : unreadCount}</span>

              )}

            </Link>

          )}



          {!loading && profile && (

            <Link to={profileUrl} className="moAvatar" aria-label="Moj profil">

              {profile.avatar_url ? (

                <img

                  src={profile.avatar_url}

                  alt={profile.full_name || profile.username || "Profil"}

                />

              ) : (

                <span>{initials}</span>

              )}

            </Link>

          )}



          {!loading && !profile && (

            <Link to="/login" className="moLogin">

              {t("login")}

            </Link>

          )}

        </div>

      </header>



      <div id="moNavigationMenu" className={`moMenu ${open ? "open" : ""}`} aria-hidden={!open} onClick={() => setOpen(false)}>

        <div className="moMenuPanel" onClick={(event) => event.stopPropagation()}>

          <label style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"12px 16px"}}>
            {t("language")}
            <select value={language} onChange={event => setLanguage(event.target.value)} style={{padding:8,borderRadius:8,border:"1px solid #dce5e1"}}>
              <option value="sr">Srpski</option><option value="en">English</option><option value="de">Deutsch</option>
            </select>
          </label>
          <nav className="moMenuLinks" aria-label="Mobilna navigacija">

            {links.map((link) => (

              <Link

                key={link.to}

                to={link.to}

                className={isActive(link.to) ? "active" : ""}
                onClick={() => setOpen(false)}
              >

                <span className="moMenuIcon">

                  <Icon name={link.icon} size={20} />

                </span>

                <strong>{link.label}</strong>

                <Icon name="arrow" size={18} strokeWidth={1.7} />

              </Link>

            ))}

          </nav>



          {!loading && profile && (

            <div className="moAccount">

              <div className="moAccountIdentity">

                <Link to={profileUrl} className="moAccountAvatar">

                  {profile.avatar_url ? (

                    <img

                      src={profile.avatar_url}

                      alt={profile.full_name || profile.username || "Profil"}

                    />

                  ) : (

                    <span>{initials}</span>

                  )}

                </Link>



                <div>

                  <strong>{profile.full_name || profile.username}</strong>

                  <small>@{profile.username}</small>

                </div>

              </div>



              <div className="moAccountLinks">
                {isAdmin && <Link to="/admin"><Icon name="dashboard" size={17} />Admin panel</Link>}

                <Link to={profileUrl}>

                  <Icon name="user" size={17} />

                  {labels[6]}

                </Link>



                <Link to="/edit-profile">

                  <Icon name="edit" size={17} />

                  {labels[7]}

                </Link>



                <Link to="/staff"><Icon name="calendar" size={17} />Radni raspored</Link>
                {profile.role === "user" && (
                  <Link to="/my-requests">
                    <Icon name="calendar" size={17} />
                    {labels[1]}
                  </Link>
                )}

                



                <button type="button" onClick={handleLogout}>

                  <Icon name="logout" size={17} />

                  {t("logout")}

                </button>

              </div>

            </div>

          )}



          {!loading && !profile && (

            <div className="moGuestActions">

              <Link to="/login">{t("login")}</Link>

              <Link to="/signup" className="primary">

                {labels[8]}

              </Link>

            </div>

          )}

        </div>

      </div>

    </>

  );

}



function NavbarStyles() {

  return (

    <style>{`
      .moLiveToast{position:fixed;z-index:99999;right:22px;top:86px;width:min(390px,calc(100vw - 28px));padding:18px;border-radius:18px;background:#fff;color:#193b2b;box-shadow:0 18px 65px #112a2240;border:1px solid #dce8da;animation:moToastIn .25s ease-out}
      .moLiveToastTop{display:flex;align-items:center;gap:11px}.moLiveToastIcon{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#e9f5df;color:#265a3b}.moLiveToastTop>div{flex:1;min-width:0}.moLiveToastTop strong{display:block;font-size:14px}.moLiveToastTop small{display:block;color:#839184;font-size:11px;margin-top:3px}.moLiveToastTop button{background:none;border:0;font-size:24px;color:#6f8174;cursor:pointer}.moLiveToast p{font-size:13px;line-height:1.55;margin:12px 0;color:#5c7161}.moLiveToast>a{display:block;text-align:center;background:#173f2d;color:white!important;border-radius:10px;padding:11px;font-size:12px;font-weight:800;text-decoration:none}@keyframes moToastIn{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:translateY(0)}}@media(max-width:700px){.moLiveToast{top:72px;right:14px}}


      * {

        box-sizing: border-box;

      }



      .moNav,

      .moMenu {

        font-family:

          Inter,

          ui-sans-serif,

          system-ui,

          -apple-system,

          BlinkMacSystemFont,

          "Segoe UI",

          sans-serif;

      }



      .moNav a,

      .moMenu a {

        color: inherit;

        text-decoration: none;

      }



      .moNav {

        position: fixed;

        top: 12px;

        left: 18px;

        right: 18px;

        z-index: 5000;

        display: grid;

        grid-template-columns: auto 1fr auto;

        align-items: center;

        min-height: 62px;

        padding: 0 10px 0 16px;

        border: 1px solid rgba(255,255,255,.10);

        border-radius: 18px;

        background: rgba(7,18,12,.92);

        box-shadow: 0 12px 34px rgba(0,0,0,.22);

        backdrop-filter: blur(18px) saturate(125%);

        -webkit-backdrop-filter: blur(18px) saturate(125%);

      }



      .moBrand {

        justify-self: start;

        color: white !important;

        font-size: 17px;

        font-weight: 830;

        letter-spacing: -.055em;

        line-height: 1;

      }



      .moDesktopLinks {

        justify-self: center;

        display: flex;

        align-items: center;

        gap: 4px;

      }



      .moDesktopLinks a {

        position: relative;

        padding: 10px 12px;

        border-radius: 999px;

        color: rgba(255,255,255,.62);

        font-size: 12px;

        font-weight: 720;

        transition: .18s ease;

      }



      .moDesktopLinks a:hover {

        color: white;

        background: rgba(255,255,255,.06);

      }



      .moDesktopLinks a.active {

        color: white;

        background: rgba(255,255,255,.08);

      }



      .moActions {

        justify-self: end;

        display: flex;

        align-items: center;

        gap: 8px;

      }



      .moBell,

      .moAvatar {

        position: relative;

        display: grid;

        place-items: center;

        width: 40px;

        height: 40px;

        border: 1px solid rgba(255,255,255,.10);

        border-radius: 12px;

        background: rgba(255,255,255,.055);

        color: rgba(255,255,255,.82) !important;

      }



      .moBell > span {

        position: absolute;

        top: -5px;

        right: -5px;

        display: grid;

        place-items: center;

        min-width: 19px;

        height: 19px;

        padding: 0 5px;

        border: 2px solid #07120c;

        border-radius: 999px;

        background: #baff9e;

        color: #102117;

        font-size: 7px;

        font-weight: 900;

      }



      .moAvatar {

        overflow: hidden;

      }



      .moAvatar img,

      .moAccountAvatar img {

        width: 100%;

        height: 100%;

        object-fit: cover;

      }



      .moAvatar > span,

      .moAccountAvatar > span {

        display: grid;

        place-items: center;

        width: 100%;

        height: 100%;

        background: #baff9e;

        color: #102117;

        font-size: 10px;

        font-weight: 900;

      }



      .moLogin {

        padding: 10px 14px;

        border-radius: 999px;

        background: white;

        color: #0a1710 !important;

        font-size: 11px;

        font-weight: 800;

      }



      .moMobileMenu {

        display: none;

      }



      .moMenu {

        position: fixed;

        inset: 0;

        z-index: 4900;

        padding-top: 0;

        background: rgba(4,11,7,.72);

        backdrop-filter: blur(10px);

        -webkit-backdrop-filter: blur(10px);

        opacity: 0;

        pointer-events: none;

        transition: opacity .22s ease;

      }



      .moMenu.open {

        opacity: 1;

        pointer-events: auto;

      }



      .moMenuPanel {

        position: absolute;

        top: calc(58px + env(safe-area-inset-top, 0px));

        left: 0;

        right: 0;

        bottom: 0;

        overflow-y: auto;

        padding: 28px 18px calc(28px + env(safe-area-inset-bottom,0px));

        background:

          linear-gradient(180deg, #07120c 0%, #09150e 100%);

        transform: translateY(-8px);

        transition: transform .22s ease;

      }



      .moMenu.open .moMenuPanel {

        transform: translateY(0);

      }



      .moMenuLinks {

        max-width: 520px;

        margin: 0 auto;

      }



      .moMenuLinks a {

        display: grid;

        grid-template-columns: 34px minmax(0,1fr) auto;

        align-items: center;

        gap: 12px;

        min-height: 62px;

        border-bottom: 1px solid rgba(255,255,255,.08);

        color: rgba(255,255,255,.76);

      }



      .moMenuLinks a:first-child {

        border-top: 1px solid rgba(255,255,255,.08);

      }



      .moMenuLinks a.active {

        color: white;

      }



      .moMenuLinks a.active .moMenuIcon {

        color: #baff9e;

      }



      .moMenuLinks strong {

        font-size: 23px;

        font-weight: 760;

        letter-spacing: -.045em;

      }



      .moMenuIcon {

        display: grid;

        place-items: center;

        color: rgba(255,255,255,.48);

      }



      .moAccount {

        max-width: 520px;

        margin: 26px auto 0;

        padding-top: 18px;

        border-top: 1px solid rgba(255,255,255,.08);

      }



      .moAccountIdentity {

        display: grid;

        grid-template-columns: 46px minmax(0,1fr);

        align-items: center;

        gap: 12px;

      }



      .moAccountAvatar {

        display: grid;

        place-items: center;

        width: 46px;

        height: 46px;

        overflow: hidden;

        border-radius: 50%;

        background: rgba(255,255,255,.06);

      }



      .moAccountIdentity strong,

      .moAccountIdentity small {

        display: block;

      }



      .moAccountIdentity strong {

        color: white;

        font-size: 13px;

      }



      .moAccountIdentity small {

        margin-top: 3px;

        color: rgba(255,255,255,.42);

        font-size: 9px;

      }



      .moAccountLinks {

        display: grid;

        grid-template-columns: 1fr 1fr;

        gap: 8px;

        margin-top: 16px;

      }



      .moAccountLinks a,

      .moAccountLinks button {

        display: flex;

        align-items: center;

        gap: 8px;

        min-height: 44px;

        padding: 0 12px;

        border: 1px solid rgba(255,255,255,.09);

        border-radius: 12px;

        background: rgba(255,255,255,.035);

        color: white;

        font: inherit;

        font-size: 9px;

        font-weight: 760;

      }



      .moAccountLinks button {

        cursor: pointer;

        color: rgba(255,255,255,.62);

      }



      .moGuestActions {

        max-width: 520px;

        margin: 26px auto 0;

        display: grid;

        grid-template-columns: 1fr 1fr;

        gap: 8px;

      }



      .moGuestActions a {

        display: grid;

        place-items: center;

        min-height: 46px;

        border: 1px solid rgba(255,255,255,.10);

        border-radius: 12px;

        color: white;

        font-size: 10px;

        font-weight: 800;

      }



      .moGuestActions a.primary {

        border-color: #baff9e;

        background: #baff9e;

        color: #102117;

      }



      @media (max-width: 980px) {

        .moDesktopLinks {

          display: none;

        }



        .moMobileMenu {

          display: grid;

          place-items: center;

          width: 38px;

          height: 38px;

          padding: 0;

          border: 0;

          background: transparent;

          color: white;

          cursor: pointer;

        }



        .moNav {

          top: 0;

          left: 0;

          right: 0;

          width: 100%;

          min-height: calc(58px + env(safe-area-inset-top,0px));

          padding:

            env(safe-area-inset-top,0px)

            12px

            0;

          grid-template-columns: 1fr auto 1fr;

          border: 0;

          border-bottom: 1px solid rgba(255,255,255,.08);

          border-radius: 0;

          background:

            linear-gradient(

              180deg,

              rgba(5,17,10,.99),

              rgba(7,20,12,.985)

            );

          box-shadow: 0 8px 24px rgba(0,0,0,.18);

        }



        .moMobileMenu {

          grid-column: 1;

          grid-row: 1;

          justify-self: start;

        }



        .moBrand {

          grid-column: 2;

          grid-row: 1;

          justify-self: center;

          font-size: 16.5px;

          font-weight: 790;

          letter-spacing: -.05em;

        }



        .moActions {

          grid-column: 3;

          grid-row: 1;

          justify-self: end;

          gap: 5px;

        }



        .moBell,

        .moAvatar {

          width: 34px;

          height: 34px;

          border: 0;

          border-radius: 50%;

          background: transparent;

        }



        .moAvatar {

          border: 1px solid rgba(255,255,255,.12);

        }



        .moLogin {

          padding: 8px 11px;

          font-size: 9px;

        }

      }



      @media (max-width: 390px) {

        .moNav {

          padding-left: 10px;

          padding-right: 10px;

        }



        .moBrand {

          font-size: 15.5px;

        }



        .moBell,

        .moAvatar {

          width: 32px;

          height: 32px;

        }



        .moActions {

          gap: 3px;

        }



        .moMenuPanel {

          padding-left: 15px;

          padding-right: 15px;

        }



        .moMenuLinks strong {

          font-size: 21px;

        }

      }



      /* PREMIUM VISUAL PASS — styling only, no behavior changes */

      .moNav {

        border-color: rgba(255,255,255,.08);

        background: linear-gradient(180deg, rgba(8,21,13,.94), rgba(6,17,11,.92));

        box-shadow: 0 18px 50px rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.045);

        backdrop-filter: blur(24px) saturate(135%);

        -webkit-backdrop-filter: blur(24px) saturate(135%);

      }

      .moBrand { font-size:18px; font-weight:850; letter-spacing:-.06em; text-shadow:0 8px 26px rgba(0,0,0,.28); }

      .moDesktopLinks { gap:2px; padding:3px; border:1px solid rgba(255,255,255,.055); border-radius:999px; background:rgba(255,255,255,.028); }

      .moDesktopLinks a { padding:9px 13px; color:rgba(255,255,255,.58); font-weight:740; letter-spacing:-.015em; }

      .moDesktopLinks a:hover { color:rgba(255,255,255,.95); background:rgba(255,255,255,.055); }

      .moDesktopLinks a.active { color:#f5fff1; background:linear-gradient(180deg, rgba(186,255,158,.10), rgba(186,255,158,.055)); box-shadow:inset 0 0 0 1px rgba(186,255,158,.08),0 8px 22px rgba(0,0,0,.10); }

      .moBell,.moAvatar { border-color:rgba(255,255,255,.095); background:linear-gradient(180deg, rgba(255,255,255,.07), rgba(255,255,255,.035)); box-shadow:inset 0 1px 0 rgba(255,255,255,.045),0 8px 22px rgba(0,0,0,.13); transition:transform .18s ease,border-color .18s ease,background .18s ease; }

      .moBell:hover,.moAvatar:hover { transform:translateY(-1px); border-color:rgba(186,255,158,.20); background:linear-gradient(180deg, rgba(255,255,255,.09), rgba(255,255,255,.045)); }

      .moAvatar { border-radius:13px; }

      .moBell > span { background:#c8ffb1; color:#102117; box-shadow:0 6px 18px rgba(0,0,0,.24); }

      .moLogin { padding:10px 15px; background:linear-gradient(180deg,#fff,#eef5eb); box-shadow:0 8px 20px rgba(0,0,0,.12), inset 0 1px 0 rgba(255,255,255,.8); transition:transform .18s ease,box-shadow .18s ease; }

      .moLogin:hover { transform:translateY(-1px); box-shadow:0 12px 26px rgba(0,0,0,.16), inset 0 1px 0 rgba(255,255,255,.9); }

      .moMenu { background:rgba(2,8,5,.62); backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px); }

      .moMenuPanel { background:radial-gradient(circle at 50% -10%, rgba(186,255,158,.055), transparent 34%), linear-gradient(180deg,#07130c 0%,#08150e 52%,#06100a 100%); box-shadow:inset 0 1px 0 rgba(255,255,255,.035); }

      .moMenuLinks a { min-height:66px; border-bottom-color:rgba(255,255,255,.072); color:rgba(255,255,255,.70); transition:color .18s ease,padding-left .18s ease,background .18s ease; }

      .moMenuLinks a:first-child { border-top-color:rgba(255,255,255,.072); }

      .moMenuLinks a:hover,.moMenuLinks a.active { color:#fff; padding-left:6px; background:linear-gradient(90deg, rgba(186,255,158,.055), transparent 60%); }

      .moMenuLinks a.active .moMenuIcon { color:#c8ffb1; }

      .moMenuLinks strong { font-weight:790; letter-spacing:-.05em; }

      .moMenuIcon { color:rgba(255,255,255,.40); }

      .moAccount { border-top-color:rgba(255,255,255,.072); }

      .moAccountAvatar { border:1px solid rgba(255,255,255,.10); box-shadow:0 8px 22px rgba(0,0,0,.16); }

      .moAccountIdentity strong { font-weight:790; letter-spacing:-.02em; }

      .moAccountIdentity small { color:rgba(255,255,255,.38); }

      .moAccountLinks a,.moAccountLinks button { border-color:rgba(255,255,255,.075); background:linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.025)); transition:transform .18s ease,border-color .18s ease,background .18s ease; }

      .moAccountLinks a:hover,.moAccountLinks button:hover { transform:translateY(-1px); border-color:rgba(186,255,158,.14); background:linear-gradient(180deg, rgba(255,255,255,.065), rgba(255,255,255,.032)); }

      .moGuestActions a { border-color:rgba(255,255,255,.09); background:rgba(255,255,255,.028); }

      .moGuestActions a.primary { border-color:#c8ffb1; background:linear-gradient(180deg,#d7ffc6,#c2f9aa); box-shadow:0 10px 24px rgba(114,180,92,.14); }

      @media (max-width:980px) {

        .moNav { background:radial-gradient(circle at 50% -60%, rgba(186,255,158,.085), transparent 54%), linear-gradient(180deg, rgba(6,18,11,.995), rgba(6,17,10,.985)); border-bottom-color:rgba(255,255,255,.075); box-shadow:0 10px 30px rgba(0,0,0,.20), inset 0 -1px 0 rgba(255,255,255,.015); }

        .moBrand { font-size:17px; font-weight:820; letter-spacing:-.055em; }

        .moMobileMenu { color:rgba(255,255,255,.90); transition:opacity .18s ease,transform .18s ease; }

        .moMobileMenu:hover { opacity:.78; transform:scale(.98); }

        .moBell,.moAvatar { background:transparent; box-shadow:none; }

        .moBell { color:rgba(255,255,255,.78)!important; }

        .moAvatar { border-color:rgba(255,255,255,.14); box-shadow:0 4px 14px rgba(0,0,0,.16); }

        .moMenuPanel { padding-top:24px; }

        .moMenuLinks { padding:0 2px; }

        .moMenuLinks a { min-height:64px; }

        .moMenuLinks strong { font-size:22px; }

      }





      /* =========================================================

         ULTRA PREMIUM VISUAL LAYER — STYLE ONLY

         No routes, auth, notification logic, labels or behavior changed.

         ========================================================= */



      :root {

        --mo-ink: #f7fbf8;

        --mo-muted: rgba(247,251,248,.58);

        --mo-line: rgba(255,255,255,.075);

        --mo-line-strong: rgba(255,255,255,.12);

        --mo-green: #c9ffb1;

        --mo-green-soft: rgba(201,255,177,.10);

        --mo-panel: rgba(7,18,12,.92);

        --mo-shadow: 0 22px 70px rgba(0,0,0,.28);

      }



      .moNav {

        isolation: isolate;

        overflow: hidden;

        border-color: var(--mo-line);

        background:

          radial-gradient(

            140% 160% at 50% -85%,

            rgba(201,255,177,.075) 0%,

            rgba(201,255,177,.022) 34%,

            transparent 62%

          ),

          linear-gradient(

            180deg,

            rgba(8,21,13,.965) 0%,

            rgba(5,15,9,.95) 100%

          );

        box-shadow:

          0 26px 70px rgba(0,0,0,.24),

          0 8px 24px rgba(0,0,0,.14),

          inset 0 1px 0 rgba(255,255,255,.045),

          inset 0 -1px 0 rgba(255,255,255,.018);

        backdrop-filter: blur(30px) saturate(142%);

        -webkit-backdrop-filter: blur(30px) saturate(142%);

      }



      .moNav::before {

        content: "";

        position: absolute;

        inset: 0;

        z-index: -2;

        pointer-events: none;

        background:

          linear-gradient(

            110deg,

            transparent 0%,

            rgba(255,255,255,.024) 35%,

            transparent 58%

          );

        opacity: .9;

      }



      .moNav::after {

        content: "";

        position: absolute;

        left: 14%;

        right: 14%;

        top: 0;

        height: 1px;

        z-index: -1;

        pointer-events: none;

        background:

          linear-gradient(

            90deg,

            transparent,

            rgba(255,255,255,.16),

            transparent

          );

        opacity: .5;

      }



      .moBrand {

        position: relative;

        color: #fbfefb !important;

        font-size: 18.5px;

        font-weight: 860;

        letter-spacing: -.065em;

        text-rendering: geometricPrecision;

        text-shadow:

          0 1px 0 rgba(255,255,255,.03),

          0 10px 30px rgba(0,0,0,.32);

        transition:

          opacity .18s ease,

          transform .18s ease;

      }



      .moBrand:hover {

        opacity: .92;

        transform: translateY(-.5px);

      }



      .moDesktopLinks {

        position: relative;

        gap: 2px;

        padding: 4px;

        border-color: rgba(255,255,255,.06);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.035),

            rgba(255,255,255,.018)

          );

        box-shadow:

          inset 0 1px 0 rgba(255,255,255,.025),

          0 10px 28px rgba(0,0,0,.08);

      }



      .moDesktopLinks a {

        min-width: max-content;

        padding: 9px 14px;

        border: 1px solid transparent;

        color: rgba(255,255,255,.55);

        font-size: 11.5px;

        font-weight: 740;

        letter-spacing: -.015em;

        transition:

          color .18s ease,

          background .18s ease,

          border-color .18s ease,

          transform .18s ease,

          box-shadow .18s ease;

      }



      .moDesktopLinks a:hover {

        color: rgba(255,255,255,.94);

        border-color: rgba(255,255,255,.04);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.06),

            rgba(255,255,255,.025)

          );

        transform: translateY(-1px);

      }



      .moDesktopLinks a.active {

        color: #fbfff9;

        border-color: rgba(201,255,177,.11);

        background:

          linear-gradient(

            180deg,

            rgba(201,255,177,.105),

            rgba(201,255,177,.045)

          );

        box-shadow:

          inset 0 1px 0 rgba(255,255,255,.045),

          0 8px 20px rgba(0,0,0,.10);

      }



      .moActions {

        gap: 7px;

      }



      .moBell,

      .moAvatar {

        border-color: rgba(255,255,255,.085);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.068),

            rgba(255,255,255,.028)

          );

        box-shadow:

          0 10px 28px rgba(0,0,0,.14),

          inset 0 1px 0 rgba(255,255,255,.035);

        transition:

          transform .18s ease,

          border-color .18s ease,

          background .18s ease,

          box-shadow .18s ease,

          color .18s ease;

      }



      .moBell:hover,

      .moAvatar:hover {

        transform: translateY(-1px);

        border-color: rgba(201,255,177,.18);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.09),

            rgba(255,255,255,.038)

          );

        box-shadow:

          0 14px 32px rgba(0,0,0,.18),

          inset 0 1px 0 rgba(255,255,255,.045);

      }



      .moBell {

        color: rgba(255,255,255,.76) !important;

      }



      .moBell:hover {

        color: #fff !important;

      }



      .moAvatar {

        border-radius: 14px;

        overflow: hidden;

      }



      .moAvatar::after,

      .moAccountAvatar::after {

        content: "";

        position: absolute;

        inset: 0;

        pointer-events: none;

        border-radius: inherit;

        box-shadow: inset 0 0 0 1px rgba(255,255,255,.04);

      }



      .moBell > span {

        top: -4px;

        right: -4px;

        min-width: 18px;

        height: 18px;

        padding: 0 4px;

        border-width: 2px;

        background:

          linear-gradient(180deg, #dcffcd, #bff8a6);

        color: #112015;

        font-size: 6.8px;

        font-weight: 950;

        box-shadow:

          0 7px 18px rgba(0,0,0,.24),

          inset 0 1px 0 rgba(255,255,255,.6);

      }



      .moLogin {

        position: relative;

        overflow: hidden;

        padding: 10px 16px;

        border: 1px solid rgba(255,255,255,.38);

        background:

          linear-gradient(180deg, #ffffff 0%, #eef5ec 100%);

        color: #0b1710 !important;

        box-shadow:

          0 12px 30px rgba(0,0,0,.16),

          inset 0 1px 0 rgba(255,255,255,.9);

      }



      .moLogin::after {

        content: "";

        position: absolute;

        inset: 0;

        background:

          linear-gradient(

            120deg,

            transparent 12%,

            rgba(255,255,255,.52) 34%,

            transparent 54%

          );

        transform: translateX(-120%);

        transition: transform .55s ease;

      }



      .moLogin:hover::after {

        transform: translateX(120%);

      }



      .moMenu {

        background: rgba(2,7,4,.54);

        backdrop-filter: blur(20px) saturate(120%);

        -webkit-backdrop-filter: blur(20px) saturate(120%);

      }



      .moMenuPanel {

        overflow-x: hidden;

        background:

          radial-gradient(

            100% 72% at 50% -8%,

            rgba(201,255,177,.07) 0%,

            rgba(201,255,177,.022) 35%,

            transparent 66%

          ),

          radial-gradient(

            70% 45% at 100% 12%,

            rgba(255,255,255,.025),

            transparent 70%

          ),

          linear-gradient(

            180deg,

            #07120c 0%,

            #08150e 54%,

            #061009 100%

          );

        box-shadow:

          inset 0 1px 0 rgba(255,255,255,.035),

          0 -12px 40px rgba(0,0,0,.14);

      }



      .moMenuPanel::before {

        content: "";

        position: fixed;

        left: 0;

        right: 0;

        top: calc(58px + env(safe-area-inset-top, 0px));

        height: 1px;

        pointer-events: none;

        background:

          linear-gradient(

            90deg,

            transparent,

            rgba(255,255,255,.11),

            transparent

          );

      }



      .moMenuLinks {

        position: relative;

      }



      .moMenuLinks a {

        position: relative;

        min-height: 68px;

        padding-left: 2px;

        border-bottom-color: rgba(255,255,255,.065);

        color: rgba(255,255,255,.70);

        transition:

          color .2s ease,

          padding-left .2s ease,

          background .2s ease,

          border-color .2s ease;

      }



      .moMenuLinks a:first-child {

        border-top-color: rgba(255,255,255,.065);

      }



      .moMenuLinks a::before {

        content: "";

        position: absolute;

        left: -18px;

        top: 14px;

        bottom: 14px;

        width: 2px;

        border-radius: 99px;

        background:

          linear-gradient(180deg, #ddffd0, #aee993);

        opacity: 0;

        transform: scaleY(.45);

        transition:

          opacity .2s ease,

          transform .2s ease;

      }



      .moMenuLinks a:hover,

      .moMenuLinks a.active {

        color: #fff;

        padding-left: 8px;

        border-bottom-color: rgba(255,255,255,.085);

        background:

          linear-gradient(

            90deg,

            rgba(201,255,177,.055) 0%,

            rgba(201,255,177,.018) 36%,

            transparent 76%

          );

      }



      .moMenuLinks a:hover::before,

      .moMenuLinks a.active::before {

        opacity: 1;

        transform: scaleY(1);

      }



      .moMenuLinks a.active .moMenuIcon,

      .moMenuLinks a:hover .moMenuIcon {

        color: #d4ffc1;

      }



      .moMenuLinks strong {

        font-size: 24px;

        font-weight: 805;

        letter-spacing: -.055em;

        line-height: 1;

        text-shadow: 0 8px 24px rgba(0,0,0,.18);

      }



      .moMenuLinks > a > svg:last-child {

        color: rgba(255,255,255,.28);

        transition:

          color .2s ease,

          transform .2s ease;

      }



      .moMenuLinks a:hover > svg:last-child,

      .moMenuLinks a.active > svg:last-child {

        color: rgba(255,255,255,.70);

        transform: translateX(2px);

      }



      .moMenuIcon {

        color: rgba(255,255,255,.38);

        transition: color .2s ease;

      }



      .moAccount {

        margin-top: 30px;

        padding-top: 20px;

        border-top-color: rgba(255,255,255,.065);

      }



      .moAccountIdentity {

        gap: 13px;

      }



      .moAccountAvatar {

        position: relative;

        width: 48px;

        height: 48px;

        border: 1px solid rgba(255,255,255,.10);

        box-shadow:

          0 12px 26px rgba(0,0,0,.20),

          inset 0 1px 0 rgba(255,255,255,.04);

      }



      .moAccountIdentity strong {

        color: rgba(255,255,255,.96);

        font-size: 13.5px;

        font-weight: 810;

        letter-spacing: -.025em;

      }



      .moAccountIdentity small {

        margin-top: 4px;

        color: rgba(255,255,255,.34);

        font-size: 8.8px;

      }



      .moAccountLinks {

        gap: 9px;

        margin-top: 18px;

      }



      .moAccountLinks a,

      .moAccountLinks button {

        min-height: 46px;

        border-color: rgba(255,255,255,.072);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.046),

            rgba(255,255,255,.021)

          );

        color: rgba(255,255,255,.82);

        box-shadow:

          inset 0 1px 0 rgba(255,255,255,.025);

      }



      .moAccountLinks a:hover,

      .moAccountLinks button:hover {

        transform: translateY(-1px);

        border-color: rgba(201,255,177,.14);

        color: #fff;

        background:

          linear-gradient(

            180deg,

            rgba(201,255,177,.058),

            rgba(255,255,255,.028)

          );

        box-shadow:

          0 10px 24px rgba(0,0,0,.10),

          inset 0 1px 0 rgba(255,255,255,.032);

      }



      .moGuestActions {

        gap: 9px;

      }



      .moGuestActions a {

        min-height: 48px;

        border-color: rgba(255,255,255,.08);

        background:

          linear-gradient(

            180deg,

            rgba(255,255,255,.042),

            rgba(255,255,255,.02)

          );

      }



      .moGuestActions a.primary {

        border-color: rgba(201,255,177,.65);

        background:

          linear-gradient(

            180deg,

            #dcffcd 0%,

            #bef5a6 100%

          );

        color: #0f1d13;

        box-shadow:

          0 14px 30px rgba(118,184,96,.16),

          inset 0 1px 0 rgba(255,255,255,.54);

      }



      @media (max-width: 980px) {

        .moNav {

          min-height: calc(60px + env(safe-area-inset-top,0px));

          background:

            radial-gradient(

              100% 160% at 50% -105%,

              rgba(201,255,177,.10),

              rgba(201,255,177,.02) 42%,

              transparent 68%

            ),

            linear-gradient(

              180deg,

              rgba(5,16,10,.997) 0%,

              rgba(6,18,11,.99) 100%

            );

          border-bottom-color: rgba(255,255,255,.072);

          box-shadow:

            0 12px 34px rgba(0,0,0,.22),

            inset 0 1px 0 rgba(255,255,255,.025);

        }



        .moNav::after {

          left: 26%;

          right: 26%;

          opacity: .32;

        }



        .moBrand {

          font-size: 17.6px;

          font-weight: 830;

          letter-spacing: -.06em;

          text-shadow:

            0 1px 0 rgba(255,255,255,.02),

            0 8px 24px rgba(0,0,0,.28);

        }



        .moMobileMenu {

          width: 40px;

          height: 40px;

          color: rgba(255,255,255,.90);

          border-radius: 50%;

          transition:

            color .18s ease,

            background .18s ease,

            transform .18s ease;

        }



        .moMobileMenu:hover {

          opacity: 1;

          color: #fff;

          background: rgba(255,255,255,.045);

          transform: scale(.98);

        }



        .moActions {

          gap: 4px;

        }



        .moBell,

        .moAvatar {

          width: 34px;

          height: 34px;

          background: transparent;

          box-shadow: none;

        }



        .moBell {

          color: rgba(255,255,255,.74) !important;

        }



        .moBell:hover {

          transform: none;

          background: rgba(255,255,255,.04);

        }



        .moAvatar {

          border-color: rgba(255,255,255,.13);

          box-shadow:

            0 6px 16px rgba(0,0,0,.18),

            inset 0 0 0 1px rgba(255,255,255,.025);

        }



        .moAvatar:hover {

          transform: none;

        }



        .moMenuPanel {

          top: calc(60px + env(safe-area-inset-top, 0px));

          padding-top: 28px;

        }



        .moMenuPanel::before {

          top: calc(60px + env(safe-area-inset-top, 0px));

        }



        .moMenuLinks {

          padding: 0 3px;

        }



        .moMenuLinks a {

          min-height: 66px;

        }



        .moMenuLinks strong {

          font-size: 22.5px;

          letter-spacing: -.052em;

        }



        .moAccount {

          margin-top: 28px;

        }

      }





      /* =========================================================

         MOBILE NAVBAR — SIGNATURE PREMIUM BAR

         Visual only. Desktop + behavior untouched.

         ========================================================= */

      @media (max-width: 980px) {

        .moNav {

          min-height: calc(64px + env(safe-area-inset-top,0px));

          padding:

            env(safe-area-inset-top,0px)

            12px

            0;

          overflow: visible;

          border-bottom: 1px solid rgba(218,255,202,.10);

          background:

            radial-gradient(75% 120% at 50% -35%, rgba(198,255,173,.13) 0%, rgba(198,255,173,.035) 42%, transparent 72%),

            linear-gradient(180deg, rgba(5,17,10,.995) 0%, rgba(5,15,9,.985) 100%);

          box-shadow:

            0 12px 30px rgba(0,0,0,.22),

            0 2px 8px rgba(0,0,0,.14),

            inset 0 1px 0 rgba(255,255,255,.045);

          backdrop-filter: blur(28px) saturate(145%);

          -webkit-backdrop-filter: blur(28px) saturate(145%);

        }



        .moNav::before {

          inset: auto 12% -1px 12%;

          height: 1px;

          z-index: 1;

          background: linear-gradient(90deg, transparent, rgba(190,255,164,.25), transparent);

          opacity: .7;

        }



        .moNav::after {

          left: 31%;

          right: 31%;

          top: calc(env(safe-area-inset-top,0px) + 1px);

          background: linear-gradient(90deg, transparent, rgba(255,255,255,.22), transparent);

          opacity: .42;

        }



        .moMobileMenu {

          position: relative;

          width: 42px;

          height: 42px;

          border: 1px solid rgba(255,255,255,.075);

          border-radius: 14px;

          background:

            linear-gradient(180deg, rgba(255,255,255,.065), rgba(255,255,255,.022));

          color: rgba(248,255,245,.92);

          box-shadow:

            inset 0 1px 0 rgba(255,255,255,.035),

            0 8px 20px rgba(0,0,0,.12);

        }



        .moMobileMenu:active {

          transform: scale(.94);

          background: rgba(255,255,255,.075);

        }



        .moBrand {

          position: relative;

          font-size: 18px;

          font-weight: 900;

          letter-spacing: -.067em;

          color: #fbfff9 !important;

          text-shadow:

            0 1px 0 rgba(255,255,255,.04),

            0 8px 24px rgba(0,0,0,.32);

        }



        .moBrand::after {

          content: "";

          position: absolute;

          left: 50%;

          bottom: -8px;

          width: 22px;

          height: 2px;

          border-radius: 99px;

          background: linear-gradient(90deg, transparent, #c9ffb1, transparent);

          transform: translateX(-50%);

          opacity: .65;

          box-shadow: 0 0 10px rgba(201,255,177,.18);

        }



        .moActions {

          gap: 6px;

        }



        .moBell,

        .moAvatar {

          width: 38px;

          height: 38px;

          border-radius: 13px;

        }



        .moBell {

          border: 1px solid rgba(255,255,255,.07);

          background:

            linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.018));

          color: rgba(249,255,246,.84) !important;

          box-shadow:

            inset 0 1px 0 rgba(255,255,255,.03),

            0 7px 18px rgba(0,0,0,.11);

        }



        .moBell:active {

          transform: scale(.94);

          background: rgba(255,255,255,.07);

        }



        .moAvatar {

          border: 1px solid rgba(211,255,192,.24);

          background: rgba(255,255,255,.045);

          box-shadow:

            0 0 0 2px rgba(201,255,177,.035),

            0 8px 20px rgba(0,0,0,.20),

            inset 0 0 0 1px rgba(255,255,255,.045);

        }



        .moAvatar img {

          border-radius: 12px;

        }



        .moBell > span {

          top: -4px;

          right: -5px;

          min-width: 18px;

          height: 18px;

          border: 2px solid #06110a;

          background: linear-gradient(180deg,#e0ffd2,#baf29f);

          box-shadow:

            0 5px 14px rgba(0,0,0,.30),

            0 0 0 1px rgba(201,255,177,.10);

        }



        .moLogin {

          min-height: 38px;

          display: inline-flex;

          align-items: center;

          padding: 0 14px;

          border-radius: 12px;

          font-size: 9px;

          font-weight: 900;

          letter-spacing: -.015em;

          box-shadow: 0 8px 20px rgba(0,0,0,.16);

        }



        .moMenuPanel {

          top: calc(64px + env(safe-area-inset-top,0px));

        }



        .moMenuPanel::before {

          top: calc(64px + env(safe-area-inset-top,0px));

        }

      }





      /* =========================================================

         MOBILE NAVBAR — SIGNATURE V2

         Final visual override only. No behavior/desktop changes.

         ========================================================= */

      @media (max-width: 980px) {

        .moNav {

          min-height: calc(68px + env(safe-area-inset-top,0px));

          padding:

            env(safe-area-inset-top,0px)

            10px

            0;

          border-bottom: 1px solid rgba(202,255,178,.12);

          background:

            radial-gradient(52% 125% at 50% -45%, rgba(199,255,174,.16) 0%, rgba(199,255,174,.045) 42%, transparent 72%),

            radial-gradient(32% 90% at 0% 50%, rgba(255,255,255,.025), transparent 76%),

            radial-gradient(32% 90% at 100% 50%, rgba(255,255,255,.025), transparent 76%),

            linear-gradient(180deg, #07180f 0%, #06130c 54%, #051009 100%);

          box-shadow:

            0 15px 34px rgba(0,0,0,.25),

            0 3px 9px rgba(0,0,0,.12),

            inset 0 1px 0 rgba(255,255,255,.055),

            inset 0 -1px 0 rgba(255,255,255,.018);

          backdrop-filter: blur(32px) saturate(155%);

          -webkit-backdrop-filter: blur(32px) saturate(155%);

        }



        .moNav::before {

          left: 8%;

          right: 8%;

          bottom: -1px;

          top: auto;

          height: 1px;

          background:

            linear-gradient(

              90deg,

              transparent 0%,

              rgba(200,255,176,.05) 15%,

              rgba(200,255,176,.38) 50%,

              rgba(200,255,176,.05) 85%,

              transparent 100%

            );

          opacity: .8;

          filter: drop-shadow(0 0 5px rgba(200,255,176,.12));

        }



        .moNav::after {

          top: calc(env(safe-area-inset-top,0px) + 1px);

          left: 34%;

          right: 34%;

          height: 1px;

          background: linear-gradient(90deg, transparent, rgba(255,255,255,.28), transparent);

          opacity: .46;

        }



        .moMobileMenu {

          width: 44px;

          height: 44px;

          border: 1px solid rgba(255,255,255,.09);

          border-radius: 15px;

          background:

            radial-gradient(circle at 35% 20%, rgba(255,255,255,.08), transparent 55%),

            linear-gradient(180deg, rgba(255,255,255,.055), rgba(255,255,255,.018));

          color: #f6fff2;

          box-shadow:

            0 9px 22px rgba(0,0,0,.15),

            inset 0 1px 0 rgba(255,255,255,.045);

        }



        .moMobileMenu svg {

          width: 22px;

          height: 22px;

          stroke-width: 1.8;

        }



        .moMobileMenu:active {

          transform: scale(.94);

          border-color: rgba(200,255,176,.16);

          background: rgba(200,255,176,.055);

        }



        .moBrand {

          top: -1px;

          font-size: 18.7px;

          font-weight: 920;

          letter-spacing: -.071em;

          color: #fbfff9 !important;

          text-shadow:

            0 1px 0 rgba(255,255,255,.055),

            0 9px 25px rgba(0,0,0,.34);

        }



        .moBrand::before {

          content: "";

          position: absolute;

          left: -9px;

          top: 50%;

          width: 4px;

          height: 4px;

          border-radius: 50%;

          background: #caffb4;

          transform: translateY(-45%);

          box-shadow: 0 0 9px rgba(202,255,180,.48);

          opacity: .88;

        }



        .moBrand::after {

          left: 50%;

          bottom: -10px;

          width: 34px;

          height: 2px;

          border-radius: 99px;

          background:

            linear-gradient(

              90deg,

              transparent,

              rgba(202,255,180,.24) 20%,

              #caffb4 50%,

              rgba(202,255,180,.24) 80%,

              transparent

            );

          transform: translateX(-50%);

          opacity: .72;

          box-shadow: 0 0 11px rgba(202,255,180,.18);

        }



        .moActions {

          gap: 5px;

        }



        .moBell,

        .moAvatar {

          width: 40px;

          height: 40px;

          border-radius: 14px;

        }



        .moBell {

          border: 1px solid rgba(255,255,255,.085);

          background:

            radial-gradient(circle at 35% 20%, rgba(255,255,255,.075), transparent 55%),

            linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.016));

          color: rgba(250,255,247,.88) !important;

          box-shadow:

            0 8px 20px rgba(0,0,0,.13),

            inset 0 1px 0 rgba(255,255,255,.04);

        }



        .moBell svg {

          width: 19px;

          height: 19px;

          stroke-width: 1.8;

        }



        .moBell:active {

          transform: scale(.94);

          border-color: rgba(202,255,180,.16);

        }



        .moAvatar {

          padding: 2px;

          overflow: hidden;

          border: 1px solid rgba(202,255,180,.34);

          background:

            linear-gradient(145deg, rgba(218,255,202,.18), rgba(255,255,255,.035));

          box-shadow:

            0 0 0 2px rgba(202,255,180,.025),

            0 9px 22px rgba(0,0,0,.22),

            inset 0 1px 0 rgba(255,255,255,.10);

        }



        .moAvatar img,

        .moAvatar > span {

          border-radius: 11px;

        }



        .moAvatar > span {

          background:

            linear-gradient(145deg, #d9ffca 0%, #baf29f 100%);

          color: #112217;

        }



        .moBell > span {

          top: -3px;

          right: -4px;

          min-width: 18px;

          height: 18px;

          padding: 0 4px;

          border: 2px solid #06130c;

          background: linear-gradient(180deg,#e8ffde,#baf29f);

          color: #102015;

          font-size: 6.5px;

          font-weight: 950;

          box-shadow:

            0 6px 15px rgba(0,0,0,.32),

            0 0 10px rgba(202,255,180,.10);

        }



        .moLogin {

          min-height: 40px;

          padding: 0 15px;

          border: 1px solid rgba(255,255,255,.5);

          border-radius: 14px;

          background: linear-gradient(180deg,#ffffff 0%,#edf6e9 100%);

          font-size: 9px;

          font-weight: 900;

          box-shadow:

            0 9px 22px rgba(0,0,0,.17),

            inset 0 1px 0 rgba(255,255,255,.95);

        }



        .moMenuPanel {

          top: calc(68px + env(safe-area-inset-top, 0px));

        }



        .moMenuPanel::before {

          top: calc(68px + env(safe-area-inset-top, 0px));

        }

      }





      /* MeetOutdoors mobile signature mark — visual only */

      .moBrandMark {

        display: none;

      }



      @media (max-width: 980px) {

        .moBrand {

          display: inline-flex;

          align-items: center;

          gap: 7px;

          white-space: nowrap;

        }



        /* Supersedes the old decorative dot; the mark is now the identity. */

        .moBrand::before {

          display: none;

        }



        .moBrandMark {

          position: relative;

          display: grid;

          place-items: center;

          width: 25px;

          height: 25px;

          flex: 0 0 25px;

          border: 1px solid rgba(204,255,183,.22);

          border-radius: 9px;

          background:

            radial-gradient(circle at 35% 20%, rgba(255,255,255,.12), transparent 48%),

            linear-gradient(145deg, rgba(201,255,177,.13), rgba(201,255,177,.035));

          color: #d8ffca;

          box-shadow:

            0 7px 18px rgba(0,0,0,.17),

            0 0 0 1px rgba(201,255,177,.018),

            inset 0 1px 0 rgba(255,255,255,.07);

          overflow: hidden;

          transform: translateZ(0);

          animation: moMarkBreathe 4.8s ease-in-out infinite;

        }



        .moBrandMark::after {

          content: "";

          position: absolute;

          width: 32px;

          height: 8px;

          left: -34px;

          top: -2px;

          background: linear-gradient(90deg, transparent, rgba(255,255,255,.28), transparent);

          transform: rotate(-45deg);

          animation: moMarkShine 6.5s ease-in-out infinite;

          pointer-events: none;

        }



        .moBrandMark svg {

          position: relative;

          z-index: 1;

          width: 16px;

          height: 16px;

          fill: none;

          stroke: currentColor;

          stroke-width: 1.7;

          stroke-linecap: round;

          stroke-linejoin: round;

        }



        .moBrandWord {

          display: inline-block;

          transform: translateY(-.3px);

        }



        @keyframes moMarkBreathe {

          0%, 72%, 100% {

            border-color: rgba(204,255,183,.20);

            box-shadow:

              0 7px 18px rgba(0,0,0,.17),

              0 0 0 1px rgba(201,255,177,.018),

              inset 0 1px 0 rgba(255,255,255,.07);

          }

          82% {

            border-color: rgba(204,255,183,.38);

            box-shadow:

              0 7px 18px rgba(0,0,0,.17),

              0 0 15px rgba(201,255,177,.10),

              inset 0 1px 0 rgba(255,255,255,.09);

          }

        }



        @keyframes moMarkShine {

          0%, 72% { left: -34px; opacity: 0; }

          76% { opacity: .85; }

          88% { left: 30px; opacity: 0; }

          100% { left: 30px; opacity: 0; }

        }



        @media (prefers-reduced-motion: reduce) {

          .moBrandMark,

          .moBrandMark::after {

            animation: none;

          }

        }

      }



      @media (max-width: 390px) {

        .moBrand {

          gap: 5px;

          font-size: 16.4px;

        }



        .moMenuLinks strong {

          font-size: 21.5px;

        }



        .moAccountLinks {

          gap: 7px;

        }

      }




      /* Premium navigation: one consistent visual system. */
      .moNav,.moMenu{font-family:Manrope,Inter,Arial,sans-serif}
      .moNav{position:fixed;top:12px;left:18px;right:18px;width:auto;max-width:1500px;margin-inline:auto;min-height:64px;display:flex;align-items:center;gap:16px;padding:8px 14px;background:rgba(255,255,255,.96);border:1px solid #dce5e1;border-radius:18px;box-shadow:0 8px 32px #153d3c18;backdrop-filter:blur(20px);color:#153d3c}
      .moNav::before,.moNav::after,.moBrand::before,.moBrand::after,.moBrandMark::after,.moMenuPanel::before{display:none}
      .moNav .moBrand{position:static;display:flex;align-items:center;gap:9px;flex-shrink:0;color:#153d3c!important;font-size:19px;font-weight:800;letter-spacing:-.055em;text-shadow:none;white-space:nowrap;transform:none}
      .moBrandMark{display:grid;place-items:center;width:34px;height:34px;flex:0 0 34px;background:#153d3c;color:#bce8df;border:0;border-radius:10px;box-shadow:none;animation:none}
      .moBrandMark svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
      .moDesktopLinks{margin-inline:auto;display:flex;gap:2px;padding:0;border:0;background:none;white-space:nowrap}
      .moDesktopLinks a{color:#496461;font-size:12px;font-weight:700;padding:10px 9px;border-radius:9px}
      .moDesktopLinks a:hover,.moDesktopLinks a.active{color:#087e82;background:#eaf5f2;box-shadow:none}
      .moActions{margin-left:auto;gap:8px;flex-shrink:0}
      .moNav .moAdminShortcut{display:inline-flex;align-items:center;gap:6px;border:1px solid #dce5e1;border-radius:12px;color:#153d3c!important;background:#f4f8f6;padding:10px 12px;font-size:13px;font-weight:800;text-decoration:none;white-space:nowrap}
      @media(max-width:1000px){.moNav .moAdminShortcut{display:none}}
      .moNav .moBell,.moNav .moAvatar,.moNav .moMobileMenu{width:42px;height:42px;border:1px solid #dce5e1;border-radius:50%;background:#f4f8f6;color:#153d3c!important;box-shadow:none;padding:0}
      .moNav .moAvatar img,.moNav .moAvatar>span{border-radius:50%}
      .moNav .moAvatar>span,.moAccountAvatar>span{background:#d2ebe5;color:#153d3c;font-size:13px}
      .moNav .moBell>span{background:#087e82;color:white;border-color:white;font-size:9px;box-shadow:none}
      .moNav .moLogin{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:0 17px;border:0;border-radius:999px;background:#153d3c;color:white!important;font-size:12px;box-shadow:none}
      .moMenu{background:#153d3c66;visibility:hidden}
      .moMenu.open{visibility:visible}
      .moMenu .moMenuPanel{top:88px;left:auto;right:18px;bottom:auto;width:min(440px,calc(100% - 36px));max-height:calc(100dvh - 105px);padding:22px;background:#fff;color:#153d3c;border:1px solid #dce5e1;border-radius:20px;box-shadow:0 18px 60px #153d3c26}
      .moMenuLinks a,.moMenuLinks a:first-child{min-height:51px;padding:8px 12px;border:0;border-radius:10px;color:#153d3c;gap:10px}
      .moMenuLinks a.active,.moMenuLinks a:hover{background:#eaf5f2;color:#087e82}
      .moMenuLinks strong{font-size:16px;font-weight:700;letter-spacing:-.02em}
      .moMenuIcon,.moMenuLinks a.active .moMenuIcon{color:#087e82}
      .moMenu .moAccount{border-top:1px solid #dce5e1;margin-top:18px;padding-top:18px}
      .moMenu .moAccountIdentity strong{color:#153d3c}
      .moMenu .moAccountIdentity small{color:#526b68}
      .moMenu .moAccountLinks a,.moMenu .moAccountLinks button,.moMenu .moGuestActions a{background:#f4f8f6;color:#153d3c;border:1px solid #dce5e1;box-shadow:none;font-size:13px}
      .moMenu .moGuestActions a.primary{background:#153d3c;color:#fff;border-color:#153d3c}
      .moNav a:focus-visible,.moNav button:focus-visible,.moMenu a:focus-visible,.moMenu button:focus-visible{outline:2px solid #087e82;outline-offset:3px}
      @media(min-width:1281px){.moNav .moMobileMenu{display:grid;place-items:center;order:4;flex-shrink:0}}
      @media(max-width:1280px){
        .moNav{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px}
        .moNav .moDesktopLinks{display:none}
        .moNav .moMobileMenu{display:grid;place-items:center}
        .moNav .moBrand{justify-self:center}
      }
      @media(max-width:760px){
        .moNav{top:0;left:0;right:0;min-height:calc(64px + env(safe-area-inset-top,0px));padding:env(safe-area-inset-top,0px) 12px 0;border:0;border-bottom:1px solid #dce5e1;border-radius:0;gap:6px}
        .moNav .moBrand{font-size:17px;gap:6px}
        .moBrandMark{width:28px;height:28px;flex-basis:28px}
        .moBrandMark svg{width:19px;height:19px}
        .moNav .moBell,.moNav .moAvatar,.moNav .moMobileMenu{width:38px;height:38px}
        .moActions{gap:5px}
        .moNav .moLogin{padding:0 12px;min-height:38px;font-size:11px}
        .moMenu .moMenuPanel{top:calc(72px + env(safe-area-inset-top,0px));left:10px;right:10px;width:auto;max-height:calc(100dvh - 90px - env(safe-area-inset-top,0px));padding:16px}
      }
      @media(max-width:360px){.moNav .moBrand{font-size:15px}.moNav .moBrandMark{display:none}.moNav{padding-inline:8px}}
      @media(prefers-reduced-motion:reduce){.moNav *,.moMenu,.moMenuPanel{transition:none!important;animation:none!important}}
    
@media(max-width:760px){body .moNav{grid-template-columns:44px minmax(0,1fr) auto!important;gap:4px!important}body .moNav .moBrand{min-width:0!important;max-width:100%!important}body .moNav .moBrandWord{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}body .moNav :is(.moBell,.moAvatar,.moMobileMenu){width:44px!important;height:44px!important;flex-shrink:0!important}body .moNav .moActions{min-width:0!important;gap:4px!important}body .moMenu .moMenuPanel{overscroll-behavior:contain;overflow-y:auto!important;padding-bottom:calc(16px + env(safe-area-inset-bottom,0px))!important}body .moMenu .moMenuLinks a{min-height:44px!important}}@media(max-width:360px){body .moNav .moBrandMark{display:none!important}body .moNav .moBrandWord{font-size:14px!important}}
`}</style>

  );

}
