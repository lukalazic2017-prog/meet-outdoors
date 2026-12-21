import BookingStaffChoice from "../components/BookingStaffChoice";
import "../components/PremiumBooking.css";
import PublicHostContacts from "../components/PublicHostContacts";
import BookingRoleNotice from "../components/BookingRoleNotice";
import ListingViewSignal from "../components/ListingViewSignal";
import BookingReceipt from "../components/BookingReceipt";
import { responsivePhoto } from "../utils/responsivePhoto";
import {useMarketplaceBooking,marketplacePriceMatches,MarketplaceBookingNotice} from "../components/MarketplaceBookingContext";
import BookingTimeSlots from "../components/BookingTimeSlots";
import {CancellationPolicy} from "../components/HostCancellationSettings";
import BookingPriceBreakdown from "../components/BookingPriceBreakdown";
import { Localized } from "../i18n";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { supabase } from "../supabaseClient";
import useBookingConfirmation from "../utils/useBookingConfirmation";
import { useAuth } from "../context/AuthContext";
import ShareSheet from "../components/ShareSheet";
import SeoHead from "../seo/SeoHead";
import "./AdventurePages.css";
import { isFixedAdventure, formatAdventureDuration } from "../utils/adventureSchedule";


function EventBooking({eventId, profile, bookingDetails, onRefresh, providerName}) {
  const {details,loading,error:loadError}=bookingDetails;
  const {search,hash}=useLocation();
  const [expanded,setExpanded]=useState(()=>hash==="#event-booking"||new URLSearchParams(search).has("marketplaceResponse")||new URLSearchParams(search).has("bookingGuests"));
  useEffect(()=>{if(hash==="#event-booking")setExpanded(true);},[hash]);
  const responseId=new URLSearchParams(search).get("marketplaceResponse");
  const market=useMarketplaceBooking(responseId,profile?.id);
  const [start,setStart]=useState(()=>{const raw=new URLSearchParams(search).get("bookingStartIso");if(!raw)return "";const d=new Date(raw);if(!Number.isFinite(d.getTime()))return "";return d.toISOString();});
  const [guests,setGuests]=useState(()=>{const n=Number(new URLSearchParams(search).get("bookingGuests"));return Number.isInteger(n)&&n>=1&&n<=100?n:1;});
  const returnParams=new URLSearchParams(search);
  returnParams.set("bookingGuests",String(guests));
  const selectedStart=start?new Date(start):null;
  if(selectedStart&&Number.isFinite(selectedStart.getTime()))returnParams.set("bookingStartIso",selectedStart.toISOString());
  else returnParams.delete("bookingStartIso");
  
  const [availability,setAvailability]=useState(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [roleAccepted,setRoleAccepted]=useState(false);
  const [memberId,setMemberId]=useState(()=>new URLSearchParams(search).get("bookingMember")||"");
  if(details?.package_id)returnParams.set("bookingPackage",details.package_id);
  if(memberId)returnParams.set("bookingMember",memberId);else returnParams.delete("bookingMember");
  const bookingReturn="/event/"+eventId+"?"+returnParams.toString()+"#event-booking";
  useEffect(()=>{const q=new URLSearchParams(search);setMemberId(details?.package_id&&q.get("bookingPackage")===details.package_id?q.get("bookingMember")||"":"");},[details?.package_id,search]);
  const [done,setDone]=useState(null);
  const confirmation=useBookingConfirmation(details?.package_id,profile?.id);
  const policy=confirmation.settings;
  const instant=policy?.confirmation_mode==="instant";
  const [checking,setChecking]=useState(false);
  const [quote,setQuote]=useState(null);
  const [revision,setRevision]=useState(0);
  const userId=profile?.id;
  const quoteKey=JSON.stringify([eventId,details?.package_id,start,guests,userId,revision,memberId]);
  useEffect(()=>{
    let active=true;
    setAvailability(null);setQuote(null);setMessage("");setChecking(false);
    if(!details?.booking_enabled || (details.booking_mode==="on_request" && !start)) return;
    const date=details.booking_mode==="on_request"?new Date(start):null;
    if(date && !Number.isFinite(date.getTime())) return;
    setChecking(true);
    const request=userId?supabase.rpc("preview_event_booking_with_staff",{p_member_id:memberId||null,p_event_id:eventId,p_start_at:date?.toISOString()||null,p_guests:guests}):supabase.rpc("get_event_booking_availability",{p_event_id:eventId,p_start_at:date?.toISOString()||null});
    request.then(({data,error})=>{
      if(active){if(userId&&data&&!error){setQuote({...data,key:quoteKey});setAvailability({scheduled_start_at:data.start_at,scheduled_end_at:data.end_at,available_capacity:data.available});}else{setAvailability(Array.isArray(data)?data[0]||null:null);}setMessage(error?error.message:!data||(Array.isArray(data)&&!data.length)?"Termin nije dostupan. Izaberi drugi termin.":"");setChecking(false);}
    });
    return ()=>{active=false;};
  },[eventId,details,start,guests,userId,quoteKey,memberId]);
  const currentQuote=quote?.key===quoteKey?quote:null;
  const total=currentQuote?Number(currentQuote.total):null;
  const marketOk=!responseId||marketplacePriceMatches(market.data,details?.package_id,guests,currentQuote);
  const canSubmit=roleAccepted&&marketOk&&!busy&&!checking&&!done&&!!profile?.id&&!!policy&&policy.cancellation_hours!=null&&!!currentQuote?.can_book&&currentQuote.staff_available!==false&&!!availability&&Number.isInteger(guests)&&guests>=1&&guests<=availability.available_capacity;
  async function submit(e){
    e.preventDefault();
    if(!canSubmit)return;
    setBusy(true);setMessage("");
    try{
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError || !user?.email)throw new Error("Prijavi se ponovo.");
      const names=(profile.full_name || "").trim().split(/\s+/);
      if(names.length<2)throw new Error("Dopuni ime i prezime na profilu.");
      const {data,error}=await supabase.rpc("create_booking_with_staff_choice",{p_member_id:memberId||null,p_share_contact:true,
        ...(responseId?{p_response_id:responseId}:{}),
        p_package_id:details.package_id,p_first_name:names[0],p_last_name:names.slice(1).join(" "),p_email:user.email,
        p_guests:guests,p_quantity:1,p_start_at:availability.scheduled_start_at,p_end_at:availability.scheduled_end_at,
        p_expected_total:total,p_expected_currency:currentQuote.currency,p_expected_mode:policy.confirmation_mode,p_expected_response_hours:policy.response_hours,p_expected_cancellation_hours:policy.cancellation_hours,p_note:null
      });
      if(error){if(error.code==="PT409"){setAvailability(null);setQuote(null);setRevision(v=>v+1);confirmation.reload();}throw error;}
      setDone(data);
    }catch(error){setMessage(error.message || "Rezervacija nije poslata.");}finally{setBusy(false);}
  }
  if(!loading&&!loadError&&!details?.booking_enabled)return <section id="event-booking" className="eventPanel eventBookingPanel bookingContactNotice"><h2><Localized text="Dogovor direktno sa domaćinom"/></h2><p><Localized text="Online rezervacije nisu uključene za ovu ponudu."/></p><a className="listingContactLink" href="#event-contact"><Localized text="Kontaktiraj domaćina"/> →</a></section>;
  return <section id="event-booking" className="eventPanel eventBookingPanel moBookingPremium">
    <header className="bkHero"><small className="bkKicker">MEETOUTDOORS / BOOKING</small><h2>{details?.booking_enabled?"Rezerviši":"Dostupnost rezervacije"}</h2><p><Localized text="Tvoj sledeći doživljaj počinje ovde."/></p></header>
    {done?<BookingReceipt booking={done}/>
    :loading?<p role="status">Proveravamo dostupnost rezervacije…</p>
    :loadError?<div role="alert"><p>Nismo uspeli da proverimo dostupnost. Pokušaj ponovo.</p><button type="button" onClick={onRefresh}>Proveri ponovo</button></div>
    :!details?.booking_enabled?<p>Ova avantura je objavljena, ali rezervacije još nisu otvorene. Vrati se kasnije i proveri dostupnost.</p>
    :!expanded?<button type="button" className="eventJoinButton bkPrimary" onClick={()=>setExpanded(true)}>Rezerviši →</button>:<form onSubmit={submit} className="eventBookingForm">
<div className="bkSteps" aria-label="Tok rezervacije"><span><b>1</b><Localized text="Ponuda i termin"/></span><span><b>2</b><Localized text="Tvoji podaci"/></span><span><b>3</b><Localized text="Potvrda"/></span></div>      <div className="bookingPrice"><strong>{Number(details.price).toLocaleString("sr-Latn-RS")} {details.currency}</strong><span> / osoba · osnovna cena</span></div>
      <fieldset disabled={busy}>
      {responseId&&profile?.id&&<MarketplaceBookingNotice context={market.data} error={market.error} quote={currentQuote} packageId={details.package_id} guests={guests}/> }
      <div className="bkSection"><h3 className="bkSectionTitle"><span>1</span><Localized text="Termin i učesnici"/></h3>{details.booking_mode==="on_request"?<label>Željeni datum i vreme (vreme tvog uređaja)<input type="datetime-local" value={start?new Date(new Date(start).getTime()-new Date(start).getTimezoneOffset()*60000).toISOString().slice(0,16):""} onChange={e=>{setAvailability(null);const d=new Date(e.target.value);setStart(Number.isFinite(d.getTime())?d.toISOString():"");}} required /></label>:<p className="bkFixed"><strong>Fiksni termin</strong>{new Date(details.start_date).toLocaleString("sr-RS")} – {new Date(details.end_date).toLocaleString("sr-RS")}</p>}
      {checking&&<p role="status">Proveravamo slobodna mesta…</p>}
      {availability && <div className="bookingAvailability"><Icon name="check" size={18}/><div><strong>Slobodno mesta: {availability.available_capacity}</strong><small>Završetak: {new Date(availability.scheduled_end_at).toLocaleString("sr-RS")}</small></div></div>}
      <label>Broj učesnika<input type="number" min="1" max={availability?.available_capacity ?? details.capacity} value={guests} onChange={e=>setGuests(Number(e.target.value))} required /></label>
      {details.booking_mode==="on_request"&&<BookingTimeSlots key={details.package_id} packageId={details.package_id} guests={guests} disabled={busy} onSelect={slot=>{setAvailability(null);setStart(slot.start_at);}}/>}
      <small>Minimalan broj za realizaciju grupe (domaćin organizuje grupu): {details.min_participants}</small></div>
      {currentQuote?.staff_available===false&&<p role="status">{currentQuote.staff_required&&!memberId?"Izaberi instruktora za konačnu cenu.":"Izabrani instruktor nije slobodan za ovaj termin."}</p>}{profile?.id&&<BookingStaffChoice packageId={details.package_id} quote={currentQuote} value={memberId} onChange={setMemberId} disabled={busy||checking}/>}
      {profile?.id&&<div className="bkSection"><h3 className="bkSectionTitle"><span>2</span><Localized text="Tvoji podaci"/></h3><div className="bkNotice"><strong>{profile.full_name}</strong><p>Telefon: {profile.phone||"Nije unet"}</p><Link to="/edit-profile">Uredi podatke na profilu</Link><small style={{display:"block"}}>Slanjem zahteva deliš kontakt samo sa domaćinom ove ponude radi dogovora i realizacije rezervacije.</small></div></div>}
      <div className="bkSection"><h3 className="bkSectionTitle"><span>3</span><Localized text="Pregled i potvrda"/></h3>{currentQuote?<><BookingPriceBreakdown value={currentQuote.price_breakdown}/><div className="bookingTotal"><span>Ukupno</span><strong>{total.toLocaleString("sr-Latn-RS")} {currentQuote.currency}</strong></div></>:<small>{userId?"Izaberi termin i broj učesnika za konačan obračun.":"Prijavi se za konačan obračun cene."}</small>}
      <small>Plaćanje direktno domaćinu. Za dogovor možeš koristiti javne kontakte domaćina.</small>
      {profile?.id&&<p>{policy?(instant?"Instant rezervacija — odmah potvrđena":"Rezervacija na zahtev — odgovor u roku do "+policy.response_hours+" h"):(confirmation.error||"Proveravamo pravila rezervacije…")} {confirmation.error&&<button type="button" onClick={confirmation.reload}>Pokušaj ponovo</button>}</p>}
      {policy&&<><CancellationPolicy hours={policy.cancellation_hours} start={currentQuote?.start_at}/><small>Potvrdom rezervacije prihvataš prikazane uslove otkazivanja.</small></>}
      {profile?.id&&<BookingRoleNotice accepted={roleAccepted} onChange={setRoleAccepted} providerName={providerName}/>}
      {profile?.id?<button className="eventJoinButton bkPrimary" disabled={!canSubmit}>{busy?"Slanje…":instant?"Potvrdi rezervaciju":"Pošalji zahtev"}</button>:<Link className="eventJoinButton bkPrimary" to="/login" state={{bookingReturn}}>Prijavi se za rezervaciju</Link>}</div>
      </fieldset>
    </form>}
    {message && <div role="alert"><p>{message}</p><button type="button" disabled={busy} onClick={()=>{setRevision(v=>v+1);onRefresh();}}>Osveži ponudu i proveri termin</button></div>}
  </section>;
}

const FALLBACK_COVER =
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1600&auto=format&fit=crop";

const FALLBACK_AVATAR =
  "https://api.dicebear.com/8.x/initials/svg?seed=MeetOutdoors";

const ACTIVITY_LABELS = Object.fromEntries([
  ["hiking", "Planinarenje"],
  ["trekking", "Trekking"],
  ["camping", "Kampovanje"],
  ["cycling", "Biciklizam"],
  ["mountain biking", "MTB"],
  ["trail running", "Trail running"],
  ["climbing", "Penjanje"],
  ["via ferrata", "Via ferrata"],
  ["caving", "Speleologija"],
  ["canyoning", "Kanjoning"],
  ["rafting", "Rafting"],
  ["kayaking", "Kajak"],
  ["canoeing", "Kanu"],
  ["sup", "SUP"],
  ["sailing", "Jedrenje"],
  ["surfing", "Surfing"],
  ["kitesurfing", "Kitesurfing"],
  ["diving", "Ronjenje"],
  ["paragliding", "Paraglajding"],
  ["skydiving", "Padobranstvo"],
  ["skiing", "Skijanje"],
  ["archery", "Streličarstvo"],
  ["snowboarding", "Snowboarding"],
  ["snowshoeing", "Krpljanje"],
  ["horse riding", "Jahanje"],
  ["fishing", "Ribolov"],
  ["off-road", "Off-road / 4x4"],
  ["nature trip", "Izlet u prirodi"],
  ["other", "Ostalo"],
]);

function Icon({ name, size = 20, strokeWidth = 2 }) {
  const icons = {
    mapPin: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2" />
        <path d="M16 4.5a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v2" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),
    message: (
      <>
        <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z" />
        <path d="M8 9h8M8 13h5" />
      </>
    ),
    phone: (
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.78.62 2.63a2 2 0 0 1-.45 2.11L8 9.73a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.85.29 1.73.5 2.63.62A2 2 0 0 1 22 16.92Z" />
    ),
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
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M18.4 9A7 7 0 0 0 6 6.5L4 9M5.6 15A7 7 0 0 0 18 17.5l2-2.5" />
      </>
    ),
    sparkle: (
      <>
        <path d="m12 3 1.1 3.3L16 8l-2.9 1.7L12 13l-1.1-3.3L8 8l2.9-1.7L12 3Z" />
        <path d="m18 14 .7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14Z" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    x: (
      <>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </>
    ),
    bolt: <path d="m13 2-8 12h7l-1 8 8-12h-7l1-8Z" />,
    eye: (
      <>
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
      </>
    ),
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r=".7" fill="currentColor" stroke="none" />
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

function formatDate(value) {
  if (!value) return "Termin po dogovoru";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Nije postavljeno";
  }

  return new Intl.DateTimeFormat("sr-Latn-RS", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}



function LoadingState() {
  return (
    <>

      <main className="eventStatePage">
        <div className="eventStateCard">
          <span className="eventLoader" />
          <h1>Učitavanje avanture</h1>
          <p>Pripremamo sve detalje avanture.</p>
        </div>
      </main>
    </>
  );
}

export default function EventDetails() {
  const { id } = useParams();
  const { profile } = useAuth();

  const [event, setEvent] = useState(null);
  const [host, setHost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bookingDetails,setBookingDetails]=useState({details:null,loading:true,error:null});
  const [bookingRefresh,setBookingRefresh]=useState(0);
  const refreshBooking=useCallback(()=>setBookingRefresh(n=>n+1),[]);
  useEffect(()=>{
    let active=true;setBookingDetails({details:null,loading:true,error:null});
    supabase.rpc("get_event_booking_details",{p_event_id:id}).then(({data,error})=>{
      if(active)setBookingDetails({details:data?.[0]||null,loading:false,error});
    });
    return ()=>{active=false;};
  },[id,bookingRefresh]);
  const bookingAvailable=bookingDetails.details?.booking_enabled===true;
  const bookingTarget=bookingAvailable?"event-booking":"event-contact";
  const bookingActionLabel=bookingDetails.loading?"Provera dostupnosti…":bookingAvailable?"Rezerviši":"Kontaktiraj domaćina";
  const [bookingInView, setBookingInView] = useState(false);
  useEffect(() => {
    if (loading || typeof IntersectionObserver === "undefined") return;
    const panel = document.getElementById(bookingTarget);
    if (!panel) return;
    const observer = new IntersectionObserver(([entry]) => setBookingInView(entry.isIntersecting), {threshold: 0.12});
    observer.observe(panel);
    return () => { observer.disconnect(); setBookingInView(false); };
  }, [loading, event?.id, event?.host_id, profile?.id, bookingTarget]);



  const [comments, setComments] = useState([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentLoading, setCommentLoading] = useState(false);

  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [lightboxIndex, setLightboxIndex] = useState(null);
  const lightboxTouchStartX = useRef(null);
  const lightboxReturnFocus = useRef(null);
  const lightboxRef = useRef(null);
  const lightboxOpen = lightboxIndex !== null;

  const loadComments = useCallback(async (eventId) => {
    const { data, error: commentsError } = await supabase
      .from("event_comments")
      .select(`
        id,
        body,
        created_at,
        profiles:user_id (
          id,
          role,
          username,
          full_name,
          avatar_url
        )
      `)
      .eq("event_id", eventId)
      .order("created_at", { ascending: false });

    if (commentsError) {
      console.error("Greška pri učitavanju komentara:", commentsError);
      setComments([]);
      return;
    }

    setComments(data || []);
  }, []);

  const loadEvent = useCallback(async () => {
    if (!id) {
      setEvent(null);
      setHost(null);
      setComments([]);
      setError("ID avanture nije dostupan.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const { data, error: eventError } = await supabase
        .from("events")
        .select("*")
        .eq("id", id)
        .single();

      if (eventError || !data) {
        throw eventError || new Error("Avantura nije pronađena.");
      }

      setEvent(data);

      const [hostResult] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id, username, full_name, avatar_url, role"
          )
          .eq("id", data.host_id)
          .single(),
        loadComments(data.id),
      ]);

      if (hostResult.error) {
        console.error(
          "Greška pri učitavanju organizatora:",
          hostResult.error
        );
      }

      setHost(hostResult.data || null);
    } catch (loadError) {
      console.error("Greška pri učitavanju događaja:", loadError);

      setEvent(null);
      setHost(null);
      setComments([]);
      setError(
        loadError?.message ||
          "Avanturu trenutno nije moguće učitati."
      );
    } finally {
      setLoading(false);
    }
  }, [id, loadComments]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  useEffect(() => {
    if (!event?.id) return undefined;

    const commentsChannel = supabase
      .channel(`event-comments-${event.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "event_comments",
          filter: `event_id=eq.${event.id}`,
        },
        () => {
          void loadComments(event.id);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(commentsChannel);
    };
  }, [event?.id, loadComments]);

  useEffect(() => {
    if (!actionMessage) return undefined;

    const timer = window.setTimeout(() => {
      setActionMessage("");
    }, 3500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [actionMessage]);

  async function submitComment() {
    if (!profile?.id) {
      alert("Moraš da budeš prijavljen/a.");
      return;
    }

    if (!event?.id) return;

    const body = commentBody.trim();

    if (!body) {
      alert("Komentar je prazan.");
      return;
    }

    try {
      setCommentLoading(true);

      const { error: commentError } = await supabase
        .from("event_comments")
        .insert({
          event_id: event.id,
          user_id: profile.id,
          body,
        });

      if (commentError) throw commentError;

      setCommentBody("");
      await loadComments(event.id);
    } catch (commentError) {
      console.error(
        "Greška pri objavljivanju komentara:",
        commentError
      );

      alert(
        commentError?.message ||
          "Komentar trenutno nije moguće objaviti."
      );
    } finally {
      setCommentLoading(false);
    }
  }

  const location = useMemo(
    () =>
      [event?.location, event?.country]
        .filter(Boolean)
        .join(", ") || "Lokacija nije navedena",
    [event?.location, event?.country]
  );

  const eventPhotos = useMemo(
    () =>
      Array.from(
        new Set(
          [
            event?.cover_url,
            ...(Array.isArray(event?.gallery_urls)
              ? event.gallery_urls
              : []),
          ].filter(Boolean)
        )
      ).slice(0, 8),
    [event?.cover_url, event?.gallery_urls]
  );

  useEffect(() => {
    if (!lightboxOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    lightboxRef.current?.querySelector(".eventLightboxClose")?.focus();

    const handleKeyDown = (keyboardEvent) => {
      if (keyboardEvent.key === "Tab") {
        const buttons = [...(lightboxRef.current?.querySelectorAll("button:not([disabled])") || [])];
        if (!buttons.length) return;
        if (keyboardEvent.shiftKey && document.activeElement === buttons[0]) {
          keyboardEvent.preventDefault(); buttons[buttons.length - 1].focus();
        } else if (!keyboardEvent.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
          keyboardEvent.preventDefault(); buttons[0].focus();
        }
        return;
      }
      if (keyboardEvent.key === "Escape") {
        setLightboxIndex(null);
        return;
      }

      if (eventPhotos.length < 2) return;

      if (keyboardEvent.key === "ArrowRight") {
        setLightboxIndex((current) =>
          current === null
            ? 0
            : (current + 1) % eventPhotos.length
        );
      }

      if (keyboardEvent.key === "ArrowLeft") {
        setLightboxIndex((current) =>
          current === null
            ? 0
            : (current - 1 + eventPhotos.length) % eventPhotos.length
        );
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      lightboxReturnFocus.current?.focus();
    };
  }, [lightboxOpen, eventPhotos.length]);

  function openLightbox(index) {
    lightboxReturnFocus.current = document.activeElement;
    setLightboxIndex(index);
  }

  function closeLightbox() {
    setLightboxIndex(null);
    lightboxTouchStartX.current = null;
  }

  function showPreviousPhoto() {
    if (!eventPhotos.length) return;

    setLightboxIndex((current) =>
      current === null
        ? 0
        : (current - 1 + eventPhotos.length) % eventPhotos.length
    );
  }

  function showNextPhoto() {
    if (!eventPhotos.length) return;

    setLightboxIndex((current) =>
      current === null
        ? 0
        : (current + 1) % eventPhotos.length
    );
  }

  function handleLightboxTouchStart(touchEvent) {
    lightboxTouchStartX.current =
      touchEvent.changedTouches?.[0]?.clientX ?? null;
  }

  function handleLightboxTouchEnd(touchEvent) {
    const startX = lightboxTouchStartX.current;
    const endX = touchEvent.changedTouches?.[0]?.clientX;

    lightboxTouchStartX.current = null;

    if (
      startX === null ||
      typeof endX !== "number" ||
      eventPhotos.length < 2
    ) {
      return;
    }

    const distance = endX - startX;
    if (Math.abs(distance) < 45) return;

    if (distance < 0) {
      showNextPhoto();
    } else {
      showPreviousPhoto();
    }
  }

  const eventActivities = Array.isArray(event?.activities)
    ? event.activities
    : [];

  const includedItems = Array.isArray(event?.included_items)
    ? event.included_items.filter(Boolean)
    : [];

  const capacity = Number(event?.capacity || 0);
  const minParticipants = Number(event?.min_participants || 0);
  const isHost = Boolean(
    profile?.id &&
      event?.host_id &&
      profile.id === event.host_id
  );

  if (loading) {
    return <LoadingState />;
  }

  if (!event) {
    return (
      <>

        <main className="eventStatePage">
          <div className="eventStateCard">
            <span className="eventStateIcon">
              <Icon name="alert" size={28} />
            </span>

            <h1>Avantura nije pronađena</h1>

            <p>
              {error ||
                "Ova avantura ne postoji ili više nije dostupna."}
            </p>

            <div className="eventStateActions">
              <button
                type="button"
                onClick={() => void loadEvent()}
              >
                <Icon name="refresh" size={16} />
                <Localized text="Pokušaj ponovo" />
              </button>

              <Link to="/events">
                <Icon name="arrowLeft" size={16} />
                Sve avanture
              </Link>
            </div>
          </div>
        </main>
      </>
    );
  }

  const fixedSchedule = isFixedAdventure(event);
  const adventureTerm = fixedSchedule ? formatDate(event.start_date) : "Termin po dogovoru";
  const adventureDuration = formatAdventureDuration(event);
  const hasDateWindow = !!(event.start_date || event.end_date);

  return (
    <>
      <SeoHead
        title={`${event.title}${event.location ? ` – ${event.location}` : ""}`}
        description={
          event.description?.slice(0, 155) ||
          `Istraži avanturu ${event.title} na MeetOutdoors-u. Pogledaj lokaciju, termin, cenu, organizatora i kontakt podatke.`
        }
        canonicalPath={`/event/${event.id}`}
        image={eventPhotos[0] || FALLBACK_COVER}
        type="article"
        structuredData={{
          "@context": "https://schema.org",
          "@type": "Event",
          name: event.title,
          description: event.description || undefined,
          image: eventPhotos.length ? eventPhotos : undefined,
          startDate: fixedSchedule ? event.start_date || undefined : undefined,
          endDate: fixedSchedule ? event.end_date || undefined : undefined,
          eventStatus: "https://schema.org/EventScheduled",
          eventAttendanceMode:
            "https://schema.org/OfflineEventAttendanceMode",
          location: {
            "@type": "Place",
            name: event.location || event.title,
            address: {
              "@type": "PostalAddress",
              addressLocality: event.location || undefined,
              addressCountry: event.country || "Serbia",
            },
          },
          organizer: host
            ? {
                "@type": "Organization",
                name:
                  host.full_name ||
                  host.username ||
                  "MeetOutdoors host",
                url: host.username
                  ? `https://www.meetoutdoors.app/h/${host.username}`
                  : undefined,
              }
            : undefined,
          offers: {
            "@type": "Offer",
            url: `https://www.meetoutdoors.app/event/${event.id}`,
            price: Number(event.price || 0),
            priceCurrency: event.currency || "EUR",
            availability: !bookingDetails.loading && !bookingDetails.error && !bookingDetails.details?.booking_enabled
              ? "https://schema.org/OutOfStock" : undefined,
          },
          url: `https://www.meetoutdoors.app/event/${event.id}`,
        }}
      />


      <main className="eventPage">
        {actionMessage && (
          <div className="eventActionToast">
            <span>
              <Icon name="check" size={17} />
            </span>
            <p>{actionMessage}</p>
          </div>
        )}

        {lightboxIndex !== null && eventPhotos[lightboxIndex] && (
          <div
            className="eventLightboxBackdrop"
            role="presentation"
            onMouseDown={(mouseEvent) => {
              if (mouseEvent.target === mouseEvent.currentTarget) {
                closeLightbox();
              }
            }}
            onTouchStart={handleLightboxTouchStart}
            onTouchEnd={handleLightboxTouchEnd}
          >
            <section
              className="eventLightbox"
              ref={lightboxRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Fotografija ${lightboxIndex + 1} od ${
                eventPhotos.length
              }`}
            >
              <button
                type="button"
                className="eventLightboxClose"
                onClick={closeLightbox}
                aria-label="Zatvori galeriju"
              >
                <Icon name="x" size={22} />
              </button>

              <div className="eventLightboxStage">
                {eventPhotos.length > 1 && (
                  <button
                    type="button"
                    className="eventLightboxArrow previous"
                    onClick={showPreviousPhoto}
                    aria-label="Prethodna fotografija"
                  >
                    <Icon name="arrowLeft" size={24} />
                  </button>
                )}

                <img
                  src={eventPhotos[lightboxIndex]}
                  alt={`${event.title} — fotografija ${
                    lightboxIndex + 1
                  }`}
                  draggable="false"
                />

                {eventPhotos.length > 1 && (
                  <button
                    type="button"
                    className="eventLightboxArrow next"
                    onClick={showNextPhoto}
                    aria-label="Sledeća fotografija"
                  >
                    <Icon name="arrowRight" size={24} />
                  </button>
                )}
              </div>

              {eventPhotos.length > 1 && (
                <div
                  className="eventLightboxThumbs"
                  aria-label="Fotografije avanture"
                >
                  {eventPhotos.map((url, index) => (
                    <button
                      type="button"
                      key={`${url}-${index}`}
                      className={
                        index === lightboxIndex ? "active" : ""
                      }
                      onClick={() => setLightboxIndex(index)}
                      aria-label={`Otvori fotografiju ${index + 1}`}
                    >
                      <img loading="lazy" decoding="async"
                        {...responsivePhoto(url,[96,160,240],"100px")}
                        alt=""
                        aria-hidden="true"
                        draggable="false"
                      />
                    </button>
                  ))}
                </div>
              )}

              <small className="eventLightboxHint">
                {eventPhotos.length > 1
                  ? "Koristi strelice, tastaturu ili prevuci prstom."
                  : "Pritisni ESC ili × za zatvaranje."}
              </small>
            </section>
          </div>
        )}

        <div className="detailTop">
          <nav className="detailBreadcrumb" aria-label="Navigacija avanture">
            <Link to="/events"><Icon name="arrowLeft" size={17} /> Sve avanture</Link>
            <span>/</span><span>{location}</span>
          </nav>
          <header className="detailHeader">
            <div>
              <div className="eventActivityChips">
                {eventActivities.length ? eventActivities.map((activity) => (
                  <span key={activity}>{ACTIVITY_LABELS[activity] || activity}</span>
                )) : <span>Avantura</span>}
              </div>
              <ListingViewSignal category="adventure" listingId={event.id}/>
<h1>{event.title}</h1>
              <p className="eventHeroLocation"><Icon name="mapPin" size={18}/>{location}</p>
            </div>
            <ShareSheet
              type="event"
              title={event.title || "Outdoor avantura"}
              image={eventPhotos[0] || FALLBACK_COVER}
              location={location}
              subtitle={event.price == null ? adventureTerm : `${adventureTerm} · ${event.price} ${event.currency || "EUR"}`}
              url={`https://www.meetoutdoors.app/event/${event.id}`}
              triggerClassName="eventShareButton"
              triggerEyebrow="PODELI"
              triggerLabel="Avantura"
            />
          </header>

          <section className={`detailGallery ${eventPhotos.length > 2 ? "galleryMosaic" : eventPhotos.length === 2 ? "galleryPair" : "gallerySingle"}`} aria-label="Galerija fotografija avanture">
            {(eventPhotos.length ? eventPhotos.slice(0, 3) : [FALLBACK_COVER]).map((url, index) => (
              <button key={url} type="button" className={`detailPhoto photo-${index}`}
                onClick={() => eventPhotos.length && openLightbox(index)}
                disabled={!eventPhotos.length}
                aria-label={eventPhotos.length ? `Otvori fotografiju ${index + 1} od ${eventPhotos.length}` : "Naslovna fotografija"}>
                <img {...responsivePhoto(url,[480,800,1200,1600],index===0?"(max-width: 760px) 100vw, 66vw":"33vw")} alt={`${event.title} — fotografija ${index + 1}`} loading={index === 0 ? "eager" : "lazy"} decoding="async" fetchPriority={index===0?"high":"auto"} />
              </button>
            ))}
            {eventPhotos.length > 0 && <button className="detailPhotoCount" type="button" onClick={() => openLightbox(0)}>
              <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" fill="none" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg>
              {eventPhotos.length} {eventPhotos.length >= 2 && eventPhotos.length <= 4 ? "fotografije" : "fotografija"} <Icon name="arrowRight" size={16}/>
            </button>}
          </section>
        </div>

        <section className="eventContent">
          <section className="eventDecisionStrip" aria-label="Najvažnije informacije">
            <article><span className="eventDecisionIcon"><Icon name="mapPin" size={21}/></span><div><small>Lokacija</small><strong>{location}</strong></div></article>
            <article><span className="eventDecisionIcon"><Icon name="calendar" size={21}/></span><div><small>Termin</small><strong>{adventureTerm}</strong></div></article>
            <article><span className="eventDecisionIcon"><Icon name="users" size={21}/></span><div><small>Broj učesnika</small><strong>{minParticipants > 0 && capacity > 0 ? `${minParticipants}–${capacity} osoba` : capacity > 0 ? `Do ${capacity} osoba` : minParticipants > 0 ? `Od ${minParticipants} osoba` : "Po dogovoru"}</strong></div></article>
            <article><span className="eventDecisionIcon"><Icon name="sparkle" size={21}/></span><div><small>Cena po osobi</small><strong>{Number(event.price || 0).toLocaleString("sr-Latn-RS")} {event.currency || "EUR"}</strong></div></article>
          </section>

          {!isHost && <div className={`detailMobileBooking ${bookingInView ? "bookingVisible" : ""}`}>
            <div><small>Cena po osobi</small><strong>{Number(bookingDetails.details?.booking_enabled ? bookingDetails.details.price : event.price || 0).toLocaleString("sr-Latn-RS")} {bookingDetails.details?.booking_enabled ? bookingDetails.details.currency : event.currency || "EUR"}</strong></div>
            <button type="button" className="eventJoinButton" onClick={() => {window.location.hash=bookingTarget;document.getElementById(bookingTarget)?.scrollIntoView({behavior:"smooth",block:"start"});}} disabled={bookingDetails.loading}>
              {bookingActionLabel}<Icon name="arrowRight" size={17}/>
            </button>
          </div>}

          <div className="eventMainGrid">
            <div className="eventMainColumn">
              <section className="eventPanel">
                <div className="eventSectionHeader">
                  <div>
                    <span>O avanturi</span>
                    <h2>O ovom iskustvu</h2>
                  </div>
                </div>

                <p className="eventDescription">{event.description || "Opis još nije dodat."}</p>
              </section>

              {includedItems.length > 0 && (
                <section className="eventPanel">
                  <div className="eventSectionHeader">
                    <div>
                      <span>Šta je uključeno</span>
                      <h2>Uključeno u cenu</h2>
                    </div>
                  </div>

                  <div className="eventIncludedList">
                    {includedItems.map((item) => (
                      <article key={item}>
                        <span>✓</span>
                        <strong>{item}</strong>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              <section className="eventPanel eventTimelinePanel">
                <div className="eventSectionHeader">
                  <div>
                    <span>Vreme avanture</span>
                    <h2>{fixedSchedule ? "Termin avanture" : "Termin po dogovoru"}</h2>
                  </div>
                </div>
                {!fixedSchedule && hasDateWindow && <p className="eventScheduleNote">Period dostupnosti za dogovor sa domaćinom</p>}
                <div className="eventTimeline">
                  {!hasDateWindow ? (
                    <article className="eventTimelineAgreement">
                      <span className="eventTimelineIcon"><Icon name="calendar" size={20}/></span>
                      <div><small>Termin</small><strong>{fixedSchedule ? "Datum nije naveden" : "Po dogovoru sa domaćinom"}</strong></div>
                    </article>
                  ) : (
                    <>
                      {event.start_date && <article>
                        <span className="eventTimelineIcon"><Icon name="calendar" size={20}/></span>
                        <div><small>{fixedSchedule ? "Početak" : "Dostupno od"}</small><strong>{formatDate(event.start_date)}</strong></div>
                      </article>}
                      {event.start_date && event.end_date && <span className="eventTimelineLine"/>}
                      {event.end_date && <article>
                        <span className="eventTimelineIcon"><Icon name="clock" size={20}/></span>
                        <div><small>{fixedSchedule ? "Kraj" : "Dostupno do"}</small><strong>{formatDate(event.end_date)}</strong></div>
                      </article>}
                    </>
                  )}
                </div>
                <p className="eventScheduleDuration"><strong>Trajanje:</strong> {adventureDuration || "Nije navedeno"}</p>
              </section>
            </div>

            <aside className="eventSidebar">
              {isHost && <section className="eventPanel"><h2>Podešavanje rezervacija</h2><p>{bookingDetails.details?.booking_enabled?"Rezervacije ove avanture su otvorene.":"Rezervacije ove avanture još nisu otvorene."}</p><Link to="/dashboard#booking-setup">Proveri spremnost naloga</Link> · <Link to={`/edit-event/${event.id}`}>Uredi avanturu</Link> · <Link to={`/booking-settings/adventure/${event.id}`}>Cene, termini i pravila rezervacija →</Link></section>}
              {!isHost && <EventBooking key={event.id} eventId={event.id} profile={profile} bookingDetails={bookingDetails} onRefresh={refreshBooking} providerName={host?.full_name||host?.username}/>}
              {!isHost && <div id="event-contact" className="listingContactTarget"><PublicHostContacts hostId={event.host_id} /></div>}
              {host && (
                <section className="eventPanel eventHostCard">
                  <span className="eventPanelKicker">
                    Domaćin
                  </span>

                  {host.username ? (
                    <Link
                      to={`/h/${host.username}`}
                      className="eventHostProfile"
                    >
                      <img
                        src={host.avatar_url || FALLBACK_AVATAR}
                        alt={host.full_name || host.username}
                      />

                      <div>
                        <strong>
                          {host.full_name || host.username}
                        </strong>
                        <span>@{host.username}</span>
                      </div>

                      <Icon name="arrowRight" size={16} />
                    </Link>
                  ) : (
                    <div className="eventHostProfile">
                      <img
                        src={host.avatar_url || FALLBACK_AVATAR}
                        alt={host.full_name || "Domaćin"}
                      />
                      <div>
                        <strong>{host.full_name || "Domaćin"}</strong>
                        <span>MeetOutdoors host</span>
                      </div>
                    </div>
                  )}

                  <p>
                    Pogledaj profil domaćina, njegove avanture, smeštaj,
                    recenzije i informacije.
                  </p>

                </section>
              )}
            </aside>
          </div>

          <section className="eventPanel eventCommentsSection">
            <div className="eventSectionHeader">
              <div>
                <span>Komentari</span>
                <h2>Pitanja i komentari</h2>
              </div>

              <small>{comments.length}</small>
            </div>

            <div className="eventCommentForm">
              <textarea
                placeholder="Postavi pitanje ili napiši komentar..."
                aria-label="Komentar ili pitanje"
                value={commentBody}
                onChange={(changeEvent) =>
                  setCommentBody(changeEvent.target.value)
                }
              />

              <button
                type="button"
                onClick={submitComment}
                disabled={commentLoading}
              >
                <Icon name="message" size={17} />
                {commentLoading
                  ? "Objavljivanje..."
                  : "Objavi komentar"}
              </button>
            </div>

            <div className="eventCommentsList">
              {comments.length === 0 ? (
                <div className="eventEmpty">
                  Još nema komentara.
                </div>
              ) : (
                comments.map((comment) => {
                  const user = comment.profiles;
                  const userUrl =
                    user?.role === "host"
                      ? `/h/${user.username}`
                      : `/u/${user?.username}`;

                  return (
                    <article
                      className="eventComment"
                      key={comment.id}
                    >
                      {user?.username ? (
                        <Link to={userUrl}>
                          <img
                            src={user?.avatar_url || FALLBACK_AVATAR}
                            alt={
                              user?.full_name ||
                              user?.username ||
                              "Korisnik"
                            }
                          />
                        </Link>
                      ) : (
                        <img
                          src={FALLBACK_AVATAR}
                          alt="Korisnik"
                        />
                      )}

                      <div>
                        <div className="eventCommentTop">
                          {user?.username ? (
                            <Link to={userUrl}>
                              {user?.full_name ||
                                user?.username ||
                                "Nepoznat korisnik"}
                            </Link>
                          ) : (
                            <strong>Nepoznat korisnik</strong>
                          )}

                          <small>
                            {formatDate(comment.created_at)}
                          </small>
                        </div>

                        <p>{comment.body}</p>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          <section className="eventExploreCard">
            <div>
              <span className="eventSectionLabel">
                Još avantura
              </span>

              <h2>
                Pronađi sledeću avanturu koja odgovara tvom tempu.
              </h2>

              <p>
                Istraži MeetOutdoors, pronađi iskustvo koje ti odgovara
                i poveži se direktno sa domaćinom.
              </p>
            </div>

            <Link to="/events">
              Pregledaj avanture
              <Icon name="arrowRight" size={16} />
            </Link>
          </section>
        </section>
      </main>
    </>
  );
}
