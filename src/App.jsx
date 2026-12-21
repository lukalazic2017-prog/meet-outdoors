import {readMarketplaceDraft} from "./utils/marketplaceDraft";
import {consumeBookingReturn} from "./utils/bookingReturn";
import "./pages/PublicRedesign.css";
import { lazy, Suspense, useState, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
  Link,
} from "react-router-dom";

import {
  AuthProvider,
  useAuth,
} from "./context/AuthContext";

import Navbar from "./components/Navbar";
import { RouteSeo } from "./seo/SeoHead";
import CookieConsent from "./components/CookieConsent";
import { supabase } from "./supabaseClient";
import { useLanguage } from "./i18n";
import { clearAdminLinkRequest, hasAdminLinkRequest } from "./utils/adminEmailLogin";

// Start only the matching public route immediately on direct visits.
 // This overlaps its download with app startup without preloading unrelated pages.
const initialPath = window.location.pathname;
function earlyRoute(loader, path) {
  const started = path.test(initialPath) ? loader().catch(() => null) : null;
  return lazy(async () => (await started) || loader());
}
const Home = earlyRoute(() => import("./pages/Home"), /^\/$/);
const Signup = earlyRoute(() => import("./pages/Signup"), /^\/(signup|register)\/?$/);
const Login = earlyRoute(() => import("./pages/Login"), /^\/login\/?$/);
const UserProfile = lazy(() => import("./pages/UserProfile"));
const HostProfile = earlyRoute(() => import("./pages/HostProfile"), /^\/h\/[^/]+\/?$/);
const EditProfile = lazy(() => import("./pages/EditProfile"));
const Hosts = earlyRoute(() => import("./pages/Hosts"), /^\/hosts\/?$/);
const Activities = lazy(() => import("./pages/Activities"));
const CreateEvent = lazy(() => import("./pages/CreateEvent"));
const Events = earlyRoute(() => import("./pages/Events"), /^\/events(?:\/destinacije\/[^/]+)?\/?$/);
const EventDetails = earlyRoute(() => import("./pages/EventDetails"), /^\/event\/[^/]+\/?$/);
const EditEvent = lazy(() => import("./pages/EditEvent"));
const InterestedUsers = lazy(() => import("./pages/InterestedUsers"));
const MyInterestedEvents = lazy(() => import("./pages/MyInterestedEvents"));
const Notifications = lazy(() => import("./pages/Notifications"));

const MyBookings = lazy(() => import("./pages/MyBookings"));
const PlaceDetails = lazy(() => import("./pages/PlaceDetails"));
const AdminLogin = lazy(() => import("./pages/AdminLogin"));
const BlockedAccount = lazy(() => import("./pages/BlockedAccount"));
const HostDemandDetails = lazy(() => import("./pages/HostDemandDetails"));
const AdventureRequestDetails = lazy(() => import("./pages/AdventureRequestDetails"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const CookiePolicy = lazy(() => import("./pages/CookiePolicy"));
const TermsOfUse = lazy(() => import("./pages/TermsOfUse"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const HostTerms = lazy(() => import("./pages/HostTerms"));
const Safety = lazy(() => import("./pages/Safety"));
const About = lazy(() => import("./pages/About"));
const Stays = earlyRoute(() => import("./pages/Stays"), /^\/stays\/?$/);
const BookingSearch = earlyRoute(() => import("./pages/BookingSearch"), /^\/booking-search\/?$/);
const DeleteAccount = lazy(() => import("./pages/DeleteAccount"));
const Marketplace = earlyRoute(() => import("./pages/Marketplace"), /^\/marketplace\/?$/);
const MyOffers = lazy(() => import("./pages/MyOffers"));
const MyRequests = lazy(() => import("./pages/MyRequests"));
const CreateRequest = lazy(() => import("./pages/CreateRequest"));

// NOVO
const AccommodationDetails = earlyRoute(() => import("./pages/AccommodationDetails"), /^\/accommodation\/[^/]+\/?$/);
const ServiceDetails = earlyRoute(() => import("./pages/ServiceDetails"), /^\/service\/[^/]+\/?$/);
const RentalDetails = earlyRoute(() => import("./pages/RentalDetails"), /^\/rental\/[^/]+\/?$/);

const HostDashboard = lazy(() => import("./pages/HostDashboard"));
const StaffWorkspace = lazy(() => import("./pages/StaffWorkspace"));
const EditPackageGallery = lazy(() => import("./pages/EditPackageGallery"));
const HostBookings = lazy(() => import("./pages/HostBookings"));
const ListingBookingSettings = lazy(() => import("./pages/ListingBookingSettings"));
function LegacyBookingRedirect(){const location=useLocation();return <Navigate replace to={{pathname:"/host-bookings",search:location.search,hash:location.hash}} />;}
const ExploreMap = lazy(() => import("./pages/ExploreMap"));
const AddPlace = lazy(() => import("./pages/AddPlace"));
const HostInvitations = lazy(() => import("./pages/HostInvitations"));
const ActivateHost = lazy(() => import("./pages/ActivateHost"));
const AdminCEO = lazy(() => import("./pages/AdminCEO"));
const AdminPeople = lazy(() => import("./pages/AdminPeople"));
const AdminExplore = lazy(() => import("./pages/AdminExplore"));
const AdminMarketplace = lazy(() => import("./pages/AdminMarketplace"));
const Agent = lazy(() => import("./pages/Agent"));

function BookingReturnHome(){
 const {profile,loading,authError,isAdmin,isBanned,isSuspended}=useAuth();
 const navigate=useNavigate();
 useEffect(()=>{
  if(loading||authError||!profile||profile.onboarding_required)return;
  const path=consumeBookingReturn();
  if(!isAdmin&&!isBanned&&!isSuspended){if(path)navigate(path,{replace:true});else if(readMarketplaceDraft())navigate("/create-request",{replace:true});else if(profile.role==="host")navigate("/dashboard",{replace:true});}
 },[profile,loading,authError,isAdmin,isBanned,isSuspended,navigate]);
 if(!loading&&!authError&&profile?.role==="host"&&!profile.onboarding_required&&!isAdmin&&!isBanned&&!isSuspended)return <main aria-busy="true" style={{minHeight:"70vh",background:"#f4f7f5"}}/>;
 return <Home/>;
}
function LegalConsentGate({profile}) {
  const {reloadAuth,logout}=useAuth();
  const {language}=useLanguage();
  const [accepted,setAccepted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const host=profile.role==="host";
  const tr=(sr,en,de)=>language==="de"?de:language==="en"?en:sr;
  async function submit(e){
    e.preventDefault(); if(!accepted||busy)return;
    setBusy(true);setError("");
    try{
      const {error}=await supabase.rpc("accept_my_legal_terms_version",{p_version:"2026-12-14",accepted_terms:true,accepted_privacy:true,accepted_host_terms:host,accepted_safety_rules:host});
      if(error)throw error;
      await reloadAuth();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:20,background:"#eef1ec",color:"#20352a"}}>
    <form onSubmit={submit} style={{width:"100%",maxWidth:480,boxSizing:"border-box",background:"white",padding:28,borderRadius:18,display:"grid",gap:18}}>
      <strong>MEETOUTDOORS</strong><h1>{tr("Potvrdi uslove korišćenja","Confirm the terms","Nutzungsbedingungen bestätigen")}</h1>
      <p>{tr("Pre nastavka pročitaj i prihvati dokumente.","Read and accept the documents before continuing.","Lies und akzeptiere die Dokumente, bevor du fortfährst.")}</p>
      <label style={{display:"flex",gap:12,alignItems:"flex-start"}}><input type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>{tr("Prihvatam","I accept","Ich akzeptiere")} <Link to="/terms" target="_blank" rel="noopener">{tr("Uslove korišćenja","Terms of use","Nutzungsbedingungen")}</Link> · <Link to="/privacy" target="_blank" rel="noopener">{tr("Politiku privatnosti","Privacy policy","Datenschutzrichtlinie")}</Link>{host&&<> · <Link to="/host-terms" target="_blank" rel="noopener">{tr("Uslove za domaćine","Host terms","Gastgeberbedingungen")}</Link> · <Link to="/safety" target="_blank" rel="noopener">{tr("Bezbednosna pravila","Safety rules","Sicherheitsregeln")}</Link></>}</span></label>
      {host&&<p style={{fontSize:13}}>{tr("Prihvatanjem uslova za domaćine izjavljuješ da ispunjavaš zakonske uslove za ponude i da ćeš na opravdan zahtev dostaviti dokaze.","By accepting the Host Terms, you declare that you meet the applicable legal requirements for your listings and will provide evidence on justified request.","Mit der Annahme der Gastgeberbedingungen erklärst du, dass du die geltenden gesetzlichen Anforderungen erfüllst und auf begründete Anfrage Nachweise vorlegst.")}</p>}
      {error&&<p role="alert">{error}</p>}
      <button disabled={!accepted||busy} style={{padding:14,background:"#234b37",color:"white",border:0,borderRadius:9}}>{tr("Prihvati i nastavi","Accept and continue","Akzeptieren und weiter")}</button>
      <button type="button" onClick={logout}>{tr("Odjavi se","Sign out","Abmelden")}</button>
    </form></main>;
}

function RouteNotice({error=false}) {
  const {language,t}=useLanguage();
  const {reloadAuth,logout}=useAuth();
  const tr=(sr,en,de)=>language==="de"?de:language==="en"?en:sr;
  return <main style={{minHeight:"75vh",display:"grid",placeItems:"center",padding:24,background:"#eef1ec",color:"#20352a"}}>
    <section style={{width:"100%",maxWidth:460,background:"white",padding:28,borderRadius:18,boxSizing:"border-box",display:"grid",gap:16}}>
      <strong>MEETOUTDOORS</strong>
      <h1>{error?tr("Nalog trenutno nije dostupan","Account temporarily unavailable","Konto vorübergehend nicht verfügbar"):tr("Stranica nije pronađena","Page not found","Seite nicht gefunden")}</h1>
      <p role={error?"alert":undefined}>{error?tr("Nismo uspeli da proverimo sesiju ili učitamo profil. Pokušaj ponovo ili se odjavi.","We could not verify your session or load your profile. Try again or sign out.","Deine Sitzung oder dein Profil konnte nicht geladen werden. Versuche es erneut oder melde dich ab."):tr("Možda je link zastareo ili je stranica premeštena.","This link may be outdated or the page may have moved.","Dieser Link ist möglicherweise veraltet oder die Seite wurde verschoben.")}</p>
      {error?<><button type="button" onClick={reloadAuth}>{t("retry")}</button><button type="button" onClick={logout}>{t("logout")}</button></>:<Link to="/">{t("home")} →</Link>}
    </section>
  </main>;
}

function AppRoutes() {
  const {
    loading,
    authError,
    profile,
    isBanned,
    isSuspended,
    needsProfileCompletion,
    isAdmin,
  } = useAuth();

  const location = useLocation();

  const isAdminLogin = location.pathname === "/admin-login";
  const isAdminArea = location.pathname === "/admin" || location.pathname.startsWith("/admin/");
  // A provider may fall back to the configured site URL rather than the requested
  // callback. Only a verified active admin receives the convenience redirect.
  const returnToAdmin = !loading && !authError && isAdmin &&
    location.pathname === "/" && hasAdminLinkRequest();
  useEffect(() => {
    if (!loading && !authError && isAdmin && isAdminArea) clearAdminLinkRequest();
  }, [loading, authError, isAdmin, isAdminArea]);
  const hideNavbar = isAdminLogin || isAdminArea || needsProfileCompletion || ["/reset-password","/activate-host"].includes(location.pathname);

  const publicAccountRoute = ["/activate-host", "/reset-password", "/terms", "/privacy", "/host-terms", "/safety", "/cookies", "/delete-account", "/terms-of-service", "/privacy-policy"].includes(location.pathname);
  if (!loading && authError && !publicAccountRoute) return <RouteNotice error />;
  if (returnToAdmin) return <Navigate to="/admin" replace />;

  if (
    !loading &&
    (isBanned || isSuspended) &&
    location.pathname !== "/blocked" && !publicAccountRoute &&
    !isAdminLogin
  ) {
    return <Navigate to="/blocked" replace />;
  }

  if (!loading && profile?.onboarding_required && !isBanned && !isSuspended &&
      !publicAccountRoute && (profile.hostInvitation || !["/signup", "/blocked"].includes(location.pathname))) {
    return <Navigate to={profile.hostInvitation?"/activate-host":"/signup"} replace />;
  }

  if (!loading && profile && !profile.onboarding_required && !isBanned && !isSuspended &&
      (!profile.terms_accepted || !profile.privacy_accepted || !profile.legal_consent_at || profile.legal_consent_version!=="2026-12-14" || (profile.role==="host" && (!profile.host_terms_accepted || !profile.safety_rules_accepted))) &&
      !publicAccountRoute) {
    return <LegalConsentGate profile={profile}/>;
  }

  // Jedina nova zaštita: nepotpuni host mora prvo da završi profil.
  // Ne preusmerava dok se autentifikacija učitava, niti sa same stranice
  // za uređivanje. Postojeći admin tok ostaje dostupan administratorima.
  const hostCompletionExempt =
    location.pathname === "/edit-profile" ||
    (profile?.role === "host" && location.pathname === "/notifications") ||
    location.pathname === "/blocked" ||
    location.pathname === "/delete-account" ||
    ["/reset-password","/activate-host"].includes(location.pathname) ||
    publicAccountRoute ||
    isAdminLogin ||
    (isAdmin && isAdminArea);

  if (
    !loading &&
    !isBanned &&
    !isSuspended &&
    needsProfileCompletion &&
    !hostCompletionExempt
  ) {
    return <Navigate to="/edit-profile" replace />;
  }

  return (
    <>
      <style>{`@import url("https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap");

body .hostsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .hostsPage .hostsHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .hostsPage .hostsHero h1 em{font-style:normal!important}
body .hostsPage .hostCard,body .hostsPage .hostsTrustSection{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .hostsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .staysPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .staysPage .staysHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .staysPage .staysHero h1 em{font-style:normal!important}
body .staysPage .stayDiscoveryCard,body .staysPage .staysFilterShell{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .staysPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .userPassportPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .userPassportPage .userPassportHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .userPassportPage .userPassportHero h1 em{font-style:normal!important}
body .userPassportPage .userPassportIdentityCard,body .userPassportPage .userPassportPanel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .userPassportPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .hostProfilePage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .hostProfilePage .profileIdentityCard h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .hostProfilePage .profileIdentityCard h1 em{font-style:normal!important}
body .hostProfilePage .hostListingCard,body .hostProfilePage .stayCard,body .hostProfilePage .offerCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .hostProfilePage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .editProfilePage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .editProfilePage .editProfileContent h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .editProfilePage .editProfileContent h1 em{font-style:normal!important}
body .editProfilePage .formSection{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .editProfilePage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .eventPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .eventPage .eventHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .eventPage .eventHero h1 em{font-style:normal!important}
body .eventPage .eventPanel,body .eventPage .eventDecisionStrip{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .eventPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .hdPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .hdPage .hdHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .hdPage .hdHero h1 em{font-style:normal!important}
body .hdPage .hdMetric,body .hdPage .hdSection,body .hdPage .hdSideCard,body .hdPage .hdInventoryCard,body .hdPage .hdMarketPanel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .hdPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .cr-page{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .cr-page .cr-head h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .cr-page .cr-head h1 em{font-style:normal!important}
body .cr-page .cr-panel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .cr-page :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .mrPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .mrPage .mrHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .mrPage .mrHero h1 em{font-style:normal!important}
body .mrPage .mrCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .mrPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .mo-root{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .mo-root .mo-hero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .mo-root .mo-hero h1 em{font-style:normal!important}
body .mo-root .mo-card,body .mo-root .mo-panel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .mo-root :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .bookingsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .bookingsPage .bookingsHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .bookingsPage .bookingsHero h1 em{font-style:normal!important}
body .bookingsPage .bookingCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .bookingsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .hostBookingsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .hostBookingsPage .hostBookingsHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .hostBookingsPage .hostBookingsHero h1 em{font-style:normal!important}
body .hostBookingsPage .hostBookingCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .hostBookingsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .bookingRequestsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .bookingRequestsPage .bookingRequestsHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .bookingRequestsPage .bookingRequestsHero h1 em{font-style:normal!important}
body .bookingRequestsPage .bookingRequestCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .bookingRequestsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .detailsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .detailsPage .stayHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .detailsPage .stayHero h1 em{font-style:normal!important}
body .detailsPage .infoBlock,body .detailsPage .unitCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .detailsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .offerDetailsPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .offerDetailsPage .offerHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .offerDetailsPage .offerHero h1 em{font-style:normal!important}
body .offerDetailsPage .mainCard,body .offerDetailsPage .contactCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .offerDetailsPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .requestPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .requestPage .hero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .requestPage .hero h1 em{font-style:normal!important}
body .requestPage .summaryPanel,body .requestPage .offerCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .requestPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .demandPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .demandPage .pageShell h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .demandPage .pageShell h1 em{font-style:normal!important}
body .demandPage .detailItem{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .demandPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .detailPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .detailPage .detailHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .detailPage .detailHero h1 em{font-style:normal!important}
body .detailPage .detailPanel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .detailPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .interestedUsersPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .interestedUsersPage .interestedUsersHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .interestedUsersPage .interestedUsersHero h1 em{font-style:normal!important}
body .interestedUsersPage .interestedUsersEmpty{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .interestedUsersPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .interestedPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .interestedPage .interestedHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .interestedPage .interestedHero h1 em{font-style:normal!important}
body .interestedPage .interestedEmpty{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .interestedPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .galleryPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .galleryPage .galleryHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .galleryPage .galleryHero h1 em{font-style:normal!important}
body .galleryPage .galleryUploadPanel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .galleryPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .createEventPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .createEventPage .createEventHeader h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .createEventPage .createEventHeader h1 em{font-style:normal!important}
body .createEventPage .eventFormSection{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .createEventPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .editEventPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .editEventPage .editEventHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .editEventPage .editEventHero h1 em{font-style:normal!important}
body .editEventPage .editEventPanel{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .editEventPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .legalPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .legalPage .legalHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .legalPage .legalHero h1 em{font-style:normal!important}
body .legalPage .legalContent{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .legalPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .cookiePolicyPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .cookiePolicyPage .cookiePolicyHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .cookiePolicyPage .cookiePolicyHero h1 em{font-style:normal!important}
body .cookiePolicyPage .policyTable{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .cookiePolicyPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .safetyPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .safetyPage .safetyHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .safetyPage .safetyHero h1 em{font-style:normal!important}
body .safetyPage .safetyFooterCard{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .safetyPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .deletePage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .deletePage .deleteCard h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .deletePage .deleteCard h1 em{font-style:normal!important}

body .deletePage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .blockedAccountPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .blockedAccountPage .blockedAccountCard h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .blockedAccountPage .blockedAccountCard h1 em{font-style:normal!important}

body .blockedAccountPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .adminExplore{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .adminExplore .adminHero h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .adminExplore .adminHero h1 em{font-style:normal!important}
body .adminExplore .adminMain{border-color:#dce5e1!important;border-radius:18px!important;box-shadow:0 6px 24px #153d3c0b!important;}
body .adminExplore :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .adminLoginPage{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .adminLoginPage .adminLoginCard h1{font-family:Georgia,serif!important;letter-spacing:-.045em!important;line-height:1.08!important}
body .adminLoginPage .adminLoginCard h1 em{font-style:normal!important}

body .adminLoginPage :is(input,select,textarea):focus-visible{outline:2px solid #087e82;outline-offset:2px}

body .ntFinal{font-family:Manrope,Arial,sans-serif!important;background:#f8faf8!important}
body .ntFinal .ntShell{max-width:960px}
body .ntFinal .ntHeader{padding:26px 28px;background:linear-gradient(120deg,#153d3c,#176367);border-radius:20px;margin-bottom:22px}
body .ntFinal .ntHeader h1{font-family:Georgia,serif;color:white!important;font-size:clamp(32px,5vw,52px)!important}
body .ntFinal .ntHeader p,body .ntFinal .ntEyebrow{color:#ccebe4!important}
body .ntFinal .ntOverview>div{border-color:#dce5e1}
body .ntFinal .ntOverview strong{color:#087e82;font-size:28px}
body .ntFinal .ntTabs button.active{background:#153d3c;border-color:#153d3c}
body .ntFinal .notificationCard{padding:20px!important;border-color:#dce5e1!important;min-height:120px!important;max-height:none!important;grid-template-columns:52px minmax(0,1fr)!important;gap:15px!important}
body .ntFinal .notificationCard.unread{background:#eff8f5!important;border-left:4px solid #087e82!important}
body .ntFinal .notificationIcon{width:52px;height:52px;border-radius:14px}
body .ntFinal .notificationBody h3{font-size:17px!important;color:#153d3c}
body .ntFinal .notificationBody p{font-size:14px!important;line-height:1.6!important}
body .ntFinal .notificationMeta small,body .ntFinal .metaLeft>span{font-size:11px!important}
body .ntFinal .readState,body .ntFinal .detailAction{font-size:11px!important}
body .hostsPage .hostsGrid,body .staysPage .staysGrid{align-items:stretch}
body .hostsPage .hostCard,body .staysPage .stayDiscoveryCard{min-width:0;overflow:hidden}
body .hostsPage .hostCardBody,body .staysPage .stayDiscoveryBody{padding:18px}
body .hostsPage .hostMedia,body .staysPage .stayDiscoveryMedia{min-height:210px}
body .hdPage .hdHero,body .mrPage .mrHero,body .mo-root .mo-hero,body .bookingsPage .bookingsHero,body .hostBookingsPage .hostBookingsHero,body .bookingRequestsPage .bookingRequestsHero{background:linear-gradient(120deg,#153d3c,#176367)!important;color:white!important}
body .hdPage .hdHero h1,body .mrPage .mrHero h1,body .mo-root .mo-hero h1,body .bookingsPage .bookingsHero h1,body .hostBookingsPage .hostBookingsHero h1,body .bookingRequestsPage .bookingRequestsHero h1{color:white!important}
body .mo-agent-page{font-family:Manrope,Arial,sans-serif!important}
body .mo-agent-page .mo-chat-shell{border-color:#dce5e1!important;border-radius:22px}
body .mo-agent-page .agent-bubble{border-radius:18px}
body .mo-agent-page .mo-composer{border-radius:18px}
body .moExplore .moMapHeader{font-family:Manrope,Arial,sans-serif;border-radius:16px}
body .moExplore .moPlaceSheet,body .moExplore .moHostSheet{border-radius:20px 20px 0 0}
body .capturePage{font-family:Manrope,Arial,sans-serif}
body .capturePage .captureIntro h1{font-family:Georgia,serif}
@media(max-width:700px){
body .ntFinal .ntHeader{padding:20px 16px}
body .ntFinal .ntOverview{flex-wrap:wrap}
body .ntFinal .ntOverview>div{flex:1;min-width:75px}
body .ntFinal .ntOverview>button{margin-left:0}
body .ntFinal .notificationCard{padding:14px!important;grid-template-columns:42px minmax(0,1fr)!important;gap:10px!important}
body .ntFinal .notificationIcon{width:42px;height:42px}
body .ntFinal .notificationBody h3{font-size:16px!important}
body .ntFinal .notificationBody p{font-size:13px!important}
body .hostsPage .hostsGrid,body .staysPage .staysGrid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important;width:100%!important;margin-inline:auto!important}
body .hostsPage .hostCard,body .staysPage .stayDiscoveryCard{width:100%!important;max-width:none!important;margin:0!important}
body .hostsPage .hostMedia,body .staysPage .stayDiscoveryMedia{min-height:0;height:150px!important}
body .hostsPage .hostCardBody,body .staysPage .stayDiscoveryBody{padding:12px!important}
}
@media(max-width:350px){body .hostsPage .hostsGrid,body .staysPage .staysGrid{grid-template-columns:1fr!important}}
`}</style>
      {!hideNavbar && <Navbar />}
      <Suspense fallback={<div role="status" style={{minHeight:"60vh",display:"grid",placeItems:"center",padding:"100px 20px",color:"#153d3c",background:"#f8faf8"}}>Učitavanje…</div>}>
      <Routes>
        <Route path="/" element={<BookingReturnHome />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/activate-host" element={<ActivateHost />} />
        <Route path="/register" element={<Navigate to="/signup" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin-login" element={<AdminLogin />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/admin" element={<AdminCEO />} />
        <Route path="/admin/people" element={<AdminPeople />} />
        <Route path="/cookies" element={<CookiePolicy />} />
        <Route path="/blocked" element={<BlockedAccount />} />
        <Route path="/u/:username" element={<UserProfile />} />
        <Route path="/h/:username" element={<HostProfile />} />
        <Route path="/my-offers" element={<MyOffers />} />
        <Route path="/edit-profile" element={<EditProfile />} />
        <Route path="/my-requests" element={<MyRequests />} />
        <Route path="/hosts" element={<Hosts />} />
        <Route path="/activities" element={<Activities />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/host-terms" element={<HostTerms />} />
        <Route path="/safety" element={<Safety />} />
        <Route path="/about" element={<About />} />
        <Route path="/o-nama" element={<Navigate to="/about" replace />} />
        <Route path="/create-event" element={<CreateEvent />} />
        <Route path="/terms" element={<TermsOfUse />} />
        <Route path="/events" element={<Events />} />
        <Route path="/events/destinacije/:destination" element={<Events />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/marketplace" element={<Marketplace />} />
        <Route path="/event/:id" element={<EventDetails />} />
        {/* NOVO - SMEŠTAJ */}
        <Route path="/accommodation/:id" element={<AccommodationDetails />} />
        {/* NOVO - USLUGE */}
        <Route path="/service/:id" element={<ServiceDetails />} />
        {/* NOVO - IZNAJMLJIVANJE */}
        <Route path="/rental/:id" element={<RentalDetails />} />
        <Route path="/dashboard" element={<HostDashboard />} />
        <Route path="/staff" element={<StaffWorkspace />} />
        <Route path="/host-dashboard" element={<Navigate to="/dashboard" replace />} />
        <Route path="/packages" element={<Navigate to="/events" replace />} />
        <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
        <Route path="/terms-of-service" element={<Navigate to="/terms" replace />} />
        <Route path="/edit-event/:id" element={<EditEvent />} />
        <Route path="/event/:id/interested" element={<InterestedUsers />} />
        <Route path="/my-events" element={<MyInterestedEvents />} />
        <Route path="/stays" element={<Stays />} />
        <Route path="/booking-search" element={<BookingSearch />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/host/demand/:id" element={<HostDemandDetails />} />
        <Route path="/agent/request/:id" element={<AdventureRequestDetails />} />
        <Route path="/booking-requests" element={<LegacyBookingRedirect />} />
        <Route path="/my-bookings" element={<MyBookings />} />
        <Route
  path="/create-request"
  element={<CreateRequest />}
/>
        <Route path="/edit-package/:id/gallery" element={<EditPackageGallery />} />
        <Route path="/host-bookings" element={<HostBookings />} />
        <Route path="/booking-settings/:category/:resourceId" element={<ListingBookingSettings />} />
        <Route path="/explore" element={<ExploreMap />} />
        <Route path="/agent" element={<Agent />} />
        <Route path="/explore/add" element={<AddPlace />} />
        <Route path="/mesta/:slug" element={<PlaceDetails />} />
        <Route path="/explore/:id" element={<PlaceDetails />} />
        <Route path="/admin/explore" element={<AdminExplore />} />
        <Route path="/admin/marketplace" element={<AdminMarketplace />} />
        <Route path="/admin/host-invitations" element={<HostInvitations />} />
        <Route path="*" element={<RouteNotice />} />
      </Routes>
      </Suspense>
    </>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <RouteSeo />
        <AppRoutes />
        <CookieConsent />
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
