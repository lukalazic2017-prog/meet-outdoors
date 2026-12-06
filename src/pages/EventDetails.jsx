import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";
import ShareSheet from "../components/ShareSheet";
import SeoHead from "../seo/SeoHead";


function EventBooking({eventId, profile}) {
  const [details,setDetails]=useState(null);
  const [start,setStart]=useState("");
  const [guests,setGuests]=useState(1);
  const [availability,setAvailability]=useState(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  useEffect(()=>{
    let active=true;
    setDetails(null); setAvailability(null); setDone(false); setMessage("");
    supabase.rpc("get_event_booking_details",{p_event_id:eventId}).then(({data,error})=>{
      if(active){setDetails(data?.[0] || null); if(error)setMessage(error.message);}
    });
    return ()=>{active=false;};
  },[eventId]);
  useEffect(()=>{
    let active=true;
    setAvailability(null);
    if(!details?.booking_enabled || (details.booking_mode==="on_request" && !start)) return;
    const date=details.booking_mode==="on_request"?new Date(start):null;
    if(date && !Number.isFinite(date.getTime())) return;
    supabase.rpc("get_event_booking_availability",{p_event_id:eventId,p_start_at:date?.toISOString() || null}).then(({data,error})=>{
      if(active){setAvailability(data?.[0] || null);setMessage(error?error.message:!data?.length?"Termin nije dostupan.":"");}
    });
    return ()=>{active=false;};
  },[eventId,details,start]);
  async function submit(e){
    e.preventDefault();
    if(busy || done || !profile?.id || !availability || guests<1 || !Number.isInteger(guests) || guests>availability.available_capacity)return;
    setBusy(true);setMessage("");
    try{
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError || !user?.email)throw new Error("Prijavi se ponovo.");
      const {data:contacts,error:contactError}=await supabase.rpc("get_my_private_contacts");
      if(contactError)throw contactError;
      const phone=(Array.isArray(contacts)?contacts[0]:contacts)?.phone;
      const names=(profile.full_name || "").trim().split(/\s+/);
      if(!phone || names.length<2)throw new Error("Dopuni ime, prezime i telefon na profilu.");
      const {error}=await supabase.rpc("create_package_booking",{
        target_package_id:details.package_id,booking_first_name:names[0],booking_last_name:names.slice(1).join(" "),booking_email:user.email,booking_phone:phone,booking_guests:guests,booking_note:null,booking_start_at:availability.scheduled_start_at
      });
      if(error)throw error;
      setDone(true);
    }catch(error){setMessage(error.message || "Rezervacija nije poslata.");}finally{setBusy(false);}
  }
  return <section id="event-booking" className="eventPanel" style={{scrollMarginTop:110}}>
    <span className="eventPanelKicker">REZERVACIJA</span>
    <h2>Rezerviši avanturu</h2>
    {details && <h3>{Number(details.price).toLocaleString("sr-RS")} {details.currency} / osoba</h3>}
    {!details?.booking_enabled ? <p>Rezervisanje trenutno nije dostupno.</p> : done ? <p role="status">Zahtev je poslat. <Link to="/my-bookings">Moje rezervacije</Link></p> : <form onSubmit={submit} style={{display:"grid",gap:12}}>
      {details.booking_mode==="on_request"?<label>Željeni datum i vreme<input style={{display:"block",width:"100%",padding:10}} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} required /></label>:<p>{new Date(details.start_date).toLocaleString("sr-RS")} – {new Date(details.end_date).toLocaleString("sr-RS")}</p>}
      {availability && <p>Slobodno mesta: {availability.available_capacity} · Završetak: {new Date(availability.scheduled_end_at).toLocaleString("sr-RS")}</p>}
      <label>Broj učesnika<input style={{display:"block",width:"100%",padding:10}} type="number" min="1" max={availability?.available_capacity || details.capacity} value={guests} onChange={e=>setGuests(Number(e.target.value))} required /></label>
      <small>Minimalan broj za realizaciju grupe: {details.min_participants}</small>
      <strong>Ukupno: {(Number(details.price)*guests).toLocaleString("sr-RS")} {details.currency}</strong>
      <small>Plaćanje direktno domaćinu nakon odobrenja. Kontakti se otključavaju nakon prihvatanja.</small>
      {profile?.id?<button className="eventJoinButton" disabled={busy || !availability || guests<1 || !Number.isInteger(guests) || guests>availability.available_capacity}>{busy?"Slanje…":"Pošalji zahtev"}</button>:<Link to="/login">Prijavi se za rezervaciju</Link>}
    </form>}
    {message && <p role="alert">{message}</p>}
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

function normalizeExternalUrl(value) {
  if (!value) return "";

  const trimmed = String(value).trim();
  if (!trimmed) return "";

  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function normalizeInstagramUrl(value) {
  if (!value) return "";

  const trimmed = String(value).trim();
  if (!trimmed) return "";

  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  const username = trimmed
    .replace(/^@/, "")
    .replace(/^instagram\.com\//i, "")
    .replace(/^www\.instagram\.com\//i, "")
    .split(/[/?#]/)[0];

  return username ? `https://instagram.com/${username}` : "";
}

function LoadingState() {
  return (
    <>
      <EventDetailsStyles />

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

  const [comments, setComments] = useState([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentLoading, setCommentLoading] = useState(false);

  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const [contactOpen, setContactOpen] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  const [lightboxIndex, setLightboxIndex] = useState(null);
  const lightboxTouchStartX = useRef(null);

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

      if (event.host_id !== profile.id) {
        const { error: notificationError } = await supabase
          .from("notifications")
          .insert({
            user_id: event.host_id,
            from_user_id: profile.id,
            event_id: event.id,
            type: "event_comment",
            title: "Novi komentar",
            message: `${
              profile.full_name || profile.username || "Korisnik"
            } je komentarisao/la avanturu: ${event.title}`,
            is_read: false,
          });

        if (notificationError) {
          console.error("Obaveštenje nije poslato:", notificationError);
        }
      }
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
    if (lightboxIndex === null) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (keyboardEvent) => {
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
    };
  }, [lightboxIndex, eventPhotos.length]);

  function openLightbox(index) {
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

  function scrollGallery(direction) {
    const gallery = document.getElementById("eventGalleryRail");
    if (!gallery) return;

    const amount = Math.max(gallery.clientWidth * 0.78, 280);
    gallery.scrollBy({
      left: direction * amount,
      behavior: "smooth",
    });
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

  const phoneHref = host?.phone
    ? `tel:${String(host.phone).replace(/[^\d+]/g, "")}`
    : "";

  const instagramHref = normalizeInstagramUrl(host?.instagram_url);
  const websiteHref = normalizeExternalUrl(host?.website_url);
  const hasDirectContact = Boolean(phoneHref || instagramHref || websiteHref);

  const hostProfileHref = host?.username
    ? `/h/${host.username}`
    : "";

  if (loading) {
    return <LoadingState />;
  }

  if (!event) {
    return (
      <>
        <EventDetailsStyles />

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
                Pokušaj ponovo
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
          startDate: event.start_date || undefined,
          endDate: event.end_date || undefined,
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
            availability: "https://schema.org/InStock",
          },
          url: `https://www.meetoutdoors.app/event/${event.id}`,
        }}
      />

      <EventDetailsStyles />

      <main className="eventPage">
        {actionMessage && (
          <div className="eventActionToast">
            <span>
              <Icon name="check" size={17} />
            </span>
            <p>{actionMessage}</p>
          </div>
        )}

        {contactOpen && host && (
          <div
            className="eventFinishModalBackdrop"
            role="presentation"
            onMouseDown={(mouseEvent) => {
              if (mouseEvent.target === mouseEvent.currentTarget) {
                setContactOpen(false);
              }
            }}
          >
            <section
              className="eventFinishModal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="eventContactModalTitle"
            >
              <button
                type="button"
                className="eventFinishModalClose"
                onClick={() => setContactOpen(false)}
                aria-label="Zatvori kontakt"
              >
                <Icon name="x" size={18} />
              </button>

              <span className="eventFinishModalKicker">
                DIREKTAN KONTAKT
              </span>
              <h2 id="eventContactModalTitle">
                Rezerviši avanturu.
              </h2>
              <p className="eventFinishModalIntro">
                MeetOutdoors prikazuje ponudu i povezuje te direktno sa domaćinom.
                Dalji dogovor, dostupnost i komunikacija odvijaju se van MeetOutdoors-a.
              </p>

              <div className="eventFinishChoices">
                {phoneHref && (
                  <a
                    className="eventFinishChoice primary"
                    href={phoneHref}
                    onClick={() => setContactOpen(false)}
                  >
                    <span className="eventFinishChoiceIcon">
                      <Icon name="phone" size={19} />
                    </span>
                    <span>
                      <strong>Pozovi domaćina</strong>
                      <small>{host.phone}</small>
                    </span>
                    <Icon name="arrowRight" size={17} />
                  </a>
                )}

                {instagramHref && (
                  <a
                    className="eventFinishChoice"
                    href={instagramHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setContactOpen(false)}
                  >
                    <span className="eventFinishChoiceIcon muted">
                      <Icon name="instagram" size={19} />
                    </span>
                    <span>
                      <strong>Instagram</strong>
                      <small>Otvori profil domaćina</small>
                    </span>
                    <Icon name="arrowRight" size={17} />
                  </a>
                )}

                {websiteHref && (
                  <a
                    className="eventFinishChoice"
                    href={websiteHref}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setContactOpen(false)}
                  >
                    <span className="eventFinishChoiceIcon muted">
                      <Icon name="globe" size={19} />
                    </span>
                    <span>
                      <strong>Website</strong>
                      <small>Poseti sajt domaćina</small>
                    </span>
                    <Icon name="arrowRight" size={17} />
                  </a>
                )}

                {hostProfileHref && (
                  <Link
                    className="eventFinishChoice"
                    to={hostProfileHref}
                    onClick={() => setContactOpen(false)}
                  >
                    <span className="eventFinishChoiceIcon muted">
                      <Icon name="eye" size={19} />
                    </span>
                    <span>
                      <strong>Profil domaćina</strong>
                      <small>
                        Avanture, smeštaj, recenzije i informacije
                      </small>
                    </span>
                    <Icon name="arrowRight" size={17} />
                  </Link>
                )}
              </div>
            </section>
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
                      <img
                        src={url}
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

        <section
          className="eventHero"
          style={{
            backgroundImage: `linear-gradient(
              180deg,
              rgba(6, 20, 12, 0.08),
              rgba(6, 20, 12, 0.88)
            ), url(${eventPhotos[0] || FALLBACK_COVER})`,
          }}
        >
          <div className="eventHeroCopy">
            <span className="eventEyebrow">
              <span />
              MeetOutdoors avantura
            </span>

            <h1>{event.title}</h1>

            <p className="eventHeroLocation">
              <Icon name="mapPin" size={17} />
              {location}
            </p>

            {eventActivities.length > 0 && (
              <div className="eventActivityChips">
                {eventActivities.map((activity) => (
                  <span key={activity}>
                    {ACTIVITY_LABELS[activity] || activity}
                  </span>
                ))}
              </div>
            )}

            <div className="eventHeroJoinLine">
              <span className="eventHeroLiveDot" />
              <strong>
                Rezerviši avanturu za dostupnost
              </strong>
            </div>
          </div>

        </section>

        <section className="eventContent">
          <section className="eventDecisionStrip" aria-label="Najvažnije informacije">
            <article>
              <span className="eventDecisionIcon"><Icon name="mapPin" size={18} /></span>
              <div>
                <small>Lokacija</small>
                <strong>{location}</strong>
              </div>
            </article>

            <article>
              <span className="eventDecisionIcon"><Icon name="users" size={18} /></span>
              <div>
                <small>Broj osoba</small>
                <strong>
                  {minParticipants > 0 && capacity > 0
                    ? `${minParticipants}–${capacity}`
                    : capacity > 0
                    ? `Do ${capacity}`
                    : "Po dogovoru"}
                </strong>
              </div>
            </article>

            <article>
              <span className="eventDecisionIcon"><Icon name="calendar" size={18} /></span>
              <div>
                <small>Termin</small>
                <strong>{formatDate(event.start_date)}</strong>
              </div>
            </article>

            <article>
              <span className="eventDecisionIcon"><Icon name="sparkle" size={18} /></span>
              <div>
                <small>Cena</small>
                <strong>{event.price || 0} {event.currency || "EUR"}</strong>
              </div>
            </article>
          </section>

          <div className="eventActionBar">
            <div className="eventActionLeft">
              <span className="eventActionLabel">
                Direktan kontakt
              </span>

              <strong>
                Zanima te ova avantura? Pošalji zahtev za rezervaciju.
              </strong>

              <small>
                Kontakt podaci se otključavaju nakon odobrenja rezervacije.
              </small>
            </div>

            <div className="eventActionButtons">
              <ShareSheet
                type="event"
                title={event.title || "Outdoor avantura"}
                image={eventPhotos[0] || FALLBACK_COVER}
                location={location}
                subtitle={`${formatDate(event.start_date)} · €${
                  event.price || 0
                }`}
                url={`https://www.meetoutdoors.app/event/${event.id}`}
                triggerClassName="eventShareButton"
                triggerEyebrow="PODELI"
                triggerLabel="Avantura"
              />

              {!isHost && (
                <button
                  type="button"
                  className="eventJoinButton"
                  onClick={() => document.getElementById("event-booking")?.scrollIntoView({behavior:"smooth",block:"start"})}
                  disabled={!host}
                >
                  <Icon name="phone" size={18} />
                  Rezerviši avanturu
                </button>
              )}

            </div>
          </div>

          {eventPhotos.length > 1 && (
            <section className="eventPanel eventGalleryPanel">
              <div className="eventSectionHeader eventGalleryHeader">
                <div>
                  <span>Galerija</span>
                  <h2>Fotografije avanture.</h2>
                </div>

                <div className="eventGalleryHeaderActions">
                  <small>{eventPhotos.length} fotografija</small>

                  <div className="eventGalleryArrows">
                    <button
                      type="button"
                      onClick={() => scrollGallery(-1)}
                      aria-label="Prethodne fotografije"
                    >
                      <Icon name="arrowLeft" size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={() => scrollGallery(1)}
                      aria-label="Sledeće fotografije"
                    >
                      <Icon name="arrowRight" size={17} />
                    </button>
                  </div>
                </div>
              </div>

              <div
                className="eventGalleryGrid"
                id="eventGalleryRail"
                aria-label="Galerija fotografija avanture"
              >
                {eventPhotos.map((url, index) => (
                  <button
                    type="button"
                    key={`${url}-${index}`}
                    className={`eventGalleryItem ${
                      index === 0 ? "featured" : ""
                    }`}
                    onClick={() => openLightbox(index)}
                    aria-label={`Otvori fotografiju ${index + 1} od ${
                      eventPhotos.length
                    }`}
                  >
                    <img
                      src={url}
                      alt={`${event.title} — fotografija ${index + 1}`}
                      draggable="false"
                    />
                    {index === 0 && (
                      <span className="eventGalleryCoverBadge">
                        Naslovna
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <small className="eventGallerySwipeHint">
                Prevuci fotografije ili koristi strelice.
              </small>
            </section>
          )}

          <div className="eventMainGrid">
            <div className="eventMainColumn">
              <section className="eventPanel">
                <div className="eventSectionHeader">
                  <div>
                    <span>O avanturi</span>
                    <h2>Sve što treba da znaš.</h2>
                  </div>
                </div>

                <div
                  className={`eventDescriptionWrap ${
                    descriptionExpanded ? "expanded" : ""
                  }`}
                >
                  <p className="eventDescription">
                    {event.description || "Opis još nije dodat."}
                  </p>

                  {!descriptionExpanded && event.description && (
                    <span className="eventDescriptionFade" aria-hidden="true" />
                  )}
                </div>

                {event.description && (
                  <button
                    type="button"
                    className="eventDescriptionToggle"
                    onClick={() =>
                      setDescriptionExpanded((current) => !current)
                    }
                    aria-expanded={descriptionExpanded}
                  >
                    {descriptionExpanded ? "Prikaži manje" : "Prikaži ceo opis"}
                    <Icon
                      name={descriptionExpanded ? "arrowLeft" : "arrowRight"}
                      size={15}
                    />
                  </button>
                )}
              </section>

              {includedItems.length > 0 && (
                <section className="eventPanel">
                  <div className="eventSectionHeader">
                    <div>
                      <span>Šta je uključeno</span>
                      <h2>U sklopu iskustva.</h2>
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
                    <h2>
                      {event.start_date
                        ? "Planiraj unapred."
                        : "Termin po dogovoru."}
                    </h2>
                  </div>
                </div>

                <div className="eventTimeline">
                  {!event.start_date && !event.end_date ? (
                    <article className="eventTimelineAgreement">
                      <span className="eventTimelineIcon">
                        <Icon name="calendar" size={20} />
                      </span>

                      <div>
                        <small>Termin</small>
                        <strong>Po dogovoru sa domaćinom</strong>
                      </div>
                    </article>
                  ) : (
                    <>
                      <article>
                        <span className="eventTimelineIcon">
                          <Icon name="calendar" size={20} />
                        </span>

                        <div>
                          <small>Početak</small>
                          <strong>{formatDate(event.start_date)}</strong>
                        </div>
                      </article>

                      <span className="eventTimelineLine" />

                      <article>
                        <span className="eventTimelineIcon">
                          <Icon name="clock" size={20} />
                        </span>

                        <div>
                          <small>Kraj</small>
                          <strong>{formatDate(event.end_date)}</strong>
                        </div>
                      </article>
                    </>
                  )}
                </div>
              </section>
            </div>

            <aside className="eventSidebar">
              {!isHost && <EventBooking key={event.id} eventId={event.id} profile={profile}/>}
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

                  {!isHost && (
                    <button
                      type="button"
                      className="eventJoinButton"
                      onClick={() => document.getElementById("event-booking")?.scrollIntoView({behavior:"smooth",block:"start"})}
                      
                    >
                      <Icon name="phone" size={17} />
                      Rezerviši avanturu
                    </button>
                  )}
                </section>
              )}

              <section className="eventPanel eventFactsCard">
                <span className="eventPanelKicker">
                  Na prvi pogled
                </span>

                <div className="eventFacts">
                  <article>
                    <Icon name="mapPin" size={18} />

                    <div>
                      <span>Lokacija</span>
                      <strong>{location}</strong>
                    </div>
                  </article>

                  <article>
                    <Icon name="users" size={18} />

                    <div>
                      <span>Minimalan broj</span>
                      <strong>
                        {minParticipants > 0
                          ? `${minParticipants} osoba`
                          : "Nije navedeno"}
                      </strong>
                    </div>
                  </article>

                  <article>
                    <Icon name="users" size={18} />

                    <div>
                      <span>Maksimalan broj</span>
                      <strong>
                        {capacity > 0
                          ? `${capacity} osoba`
                          : "Po dogovoru"}
                      </strong>
                    </div>
                  </article>


                  <article>
                    <Icon name="sparkle" size={18} />

                    <div>
                      <span>Cena</span>
                      <strong>{event.price || 0} {event.currency || "EUR"}</strong>
                    </div>
                  </article>
                </div>
              </section>
            </aside>
          </div>

          <section className="eventPanel eventCommentsSection">
            <div className="eventSectionHeader">
              <div>
                <span>Komentari</span>
                <h2>Pitanja i razgovor.</h2>
              </div>

              <small>{comments.length}</small>
            </div>

            <div className="eventCommentForm">
              <textarea
                placeholder="Postavi pitanje ili napiši komentar..."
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

function EventDetailsStyles() {
  return (
    <style>{`
      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        background: #e9eee5;
      }

      button,
      textarea,
      input {
        font: inherit;
      }

      button,
      a {
        -webkit-tap-highlight-color: transparent;
      }

      .eventPage,
      .eventStatePage {
        min-height: 100vh;
        color: #203229;
        font-family:
          Inter,
          ui-sans-serif,
          system-ui,
          -apple-system,
          BlinkMacSystemFont,
          "Segoe UI",
          sans-serif;
      }

      .eventPage {
        position: relative;
        padding: 118px 28px 70px;
        background:
          radial-gradient(
            circle at 7% 0%,
            rgba(177, 211, 139, 0.2),
            transparent 27%
          ),
          radial-gradient(
            circle at 94% 25%,
            rgba(64, 106, 75, 0.11),
            transparent 24%
          ),
          #e9eee5;
      }

      .eventPage a {
        color: inherit;
        text-decoration: none;
      }

      .eventActionToast {
        position: fixed;
        top: 96px;
        right: 24px;
        z-index: 5000;
        display: flex;
        align-items: center;
        gap: 10px;
        max-width: min(420px, calc(100vw - 32px));
        padding: 12px 14px;
        border: 1px solid rgba(186, 255, 158, 0.25);
        border-radius: 16px;
        background: rgba(16, 49, 29, 0.95);
        color: white;
        box-shadow: 0 20px 55px rgba(17, 44, 27, 0.25);
        backdrop-filter: blur(18px);
      }

      .eventActionToast > span {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: 11px;
        background: #baff9e;
        color: #173b27;
      }

      .eventActionToast p {
        margin: 0;
        font-size: 10px;
        line-height: 1.5;
      }


      .eventFinishModalBackdrop {
        position: fixed;
        inset: 0;
        z-index: 6100;
        display: grid;
        place-items: center;
        padding: 22px;
        background: rgba(7, 22, 13, 0.64);
        backdrop-filter: blur(14px);
      }

      .eventFinishModal {
        position: relative;
        width: min(570px, 100%);
        padding: 32px;
        overflow: hidden;
        border: 1px solid rgba(211, 226, 207, 0.95);
        border-radius: 30px;
        background: linear-gradient(145deg, #fcfefa, #f2f7ee);
        box-shadow: 0 36px 100px rgba(6, 27, 14, 0.36);
      }

      .eventFinishModal::before {
        position: absolute;
        top: -90px;
        right: -80px;
        width: 250px;
        height: 250px;
        border-radius: 50%;
        background: radial-gradient(circle, rgba(160, 204, 126, 0.2), transparent 68%);
        content: "";
        pointer-events: none;
      }

      .eventFinishModalClose {
        position: absolute;
        top: 18px;
        right: 18px;
        z-index: 2;
        display: grid;
        place-items: center;
        width: 38px;
        height: 38px;
        padding: 0;
        border: 1px solid #d7e2d4;
        border-radius: 12px;
        background: rgba(255,255,255,.76);
        color: #4d6355;
        cursor: pointer;
      }

      .eventFinishModalKicker {
        color: #6f914e;
        font-size: 9px;
        font-weight: 950;
        letter-spacing: .11em;
      }

      .eventFinishModal h2 {
        margin: 8px 48px 0 0;
        color: #203229;
        font-size: clamp(30px, 5vw, 46px);
        line-height: .96;
        letter-spacing: -.05em;
      }

      .eventFinishModalIntro {
        max-width: 460px;
        margin: 14px 0 22px;
        color: #718078;
        font-size: 11px;
        line-height: 1.65;
      }

      .eventFinishChoices { display:grid; gap:10px; }
      .eventFinishChoice { display:grid; grid-template-columns:42px minmax(0,1fr) auto; align-items:center; gap:12px; width:100%; min-height:78px; padding:12px 14px; border:1px solid #d7e1d4; border-radius:17px; background:#fff; color:#344a3b; text-align:left; cursor:pointer; transition:.2s ease; }
      .eventFinishChoice:hover:not(:disabled) { transform:translateY(-2px); border-color:#a9c49a; box-shadow:0 14px 30px rgba(31,58,39,.08); }
      .eventFinishChoice.primary { border-color:#a9c99a; background:linear-gradient(135deg,#f3faed,#fff); }
      .eventFinishChoice:disabled,.eventFinishModalClose:disabled { cursor:not-allowed; opacity:.62; }
      .eventFinishChoiceIcon { display:grid; place-items:center; width:42px; height:42px; border-radius:13px; background:#dff1d3; color:#426532; }
      .eventFinishChoiceIcon.muted { background:#eef2eb; color:#68776c; }
      .eventFinishChoice strong,.eventFinishChoice small { display:block; }
      .eventFinishChoice strong { font-size:10px; font-weight:950; }
      .eventFinishChoice small { margin-top:4px; color:#87928a; font-size:8px; line-height:1.45; }

      .eventHero {
        position: relative;
        isolation: isolate;
        width: min(1240px, 100%);
        min-height: 690px;
        margin: 0 auto;
        padding: 38px;
        overflow: hidden;
        border-radius: 38px;
        background-position: center;
        background-size: cover;
        color: white;
        box-shadow:
          0 36px 95px rgba(23, 54, 36, 0.21);
      }

      .eventHero::before {
        position: absolute;
        inset: 0;
        z-index: -1;
        background:
          linear-gradient(
            180deg,
            rgba(5, 18, 11, 0.02),
            rgba(5, 18, 11, 0.48)
          );
        content: "";
      }

      .eventHeroCopy {
        max-width: 940px;
        padding-top: 145px;
      }

      .eventEyebrow {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 9px 13px;
        border:
          1px solid rgba(255, 255, 255, 0.14);
        border-radius: 999px;
        background:
          rgba(255, 255, 255, 0.07);
        color:
          rgba(255, 255, 255, 0.76);
        font-size: 9px;
        font-weight: 900;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        backdrop-filter: blur(13px);
      }

      .eventEyebrow > span {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #baff9e;
        box-shadow:
          0 0 0 5px rgba(186, 255, 158, 0.13);
      }

      .eventHeroCopy h1 {
        margin: 24px 0 0;
        font-size:
          clamp(60px, 7.8vw, 102px);
        line-height: 0.88;
        letter-spacing: -0.078em;
      }

      .eventHeroLocation {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 24px 0 0;
        color:
          rgba(255, 255, 255, 0.72);
        font-size: 13px;
        font-weight: 750;
      }

      .eventActivityChips{
        display:flex;flex-wrap:wrap;gap:7px;margin-top:12px;
      }
      .eventActivityChips span{
        padding:7px 10px;border-radius:999px;
        background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);
        color:#fff;font-size:10px;font-weight:800;backdrop-filter:blur(8px);
      }

      .eventHeroJoinLine {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 20px;
        color: rgba(255, 255, 255, 0.78);
      }

      .eventHeroLiveDot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #baff9e;
        box-shadow:
          0 0 0 5px rgba(186, 255, 158, 0.11);
      }

      .eventHeroJoinLine strong {
        font-size: 10px;
      }

      .eventHeroJoinLine small {
        color: rgba(255, 255, 255, 0.48);
        font-size: 9px;
      }

      .eventHeroStats {
        position: absolute;
        right: 38px;
        bottom: 38px;
        left: 38px;
        display: grid;
        grid-template-columns:
          repeat(4, minmax(0, 1fr));
        gap: 12px;
      }

      .eventHeroStats article {
        padding: 17px;
        border:
          1px solid rgba(255, 255, 255, 0.13);
        border-radius: 17px;
        background:
          rgba(12, 35, 21, 0.34);
        backdrop-filter: blur(16px);
      }

      .eventHeroStats span,
      .eventHeroStats strong {
        display: block;
      }

      .eventHeroStats span {
        color:
          rgba(255, 255, 255, 0.5);
        font-size: 8px;
        font-weight: 800;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .eventHeroStats strong {
        margin-top: 7px;
        overflow: hidden;
        font-size: 14px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .eventContent {
        width: min(1140px, 100%);
        margin: 18px auto 0;
      }

      .eventDecisionStrip {
        width: min(1180px, calc(100% - 48px));
        margin: -46px auto 28px;
        position: relative;
        z-index: 20;
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        overflow: hidden;
        border: 1px solid rgba(214, 226, 210, 0.92);
        border-radius: 24px;
        background: rgba(252, 254, 250, 0.94);
        box-shadow: 0 24px 60px rgba(22, 54, 35, 0.14);
        backdrop-filter: blur(20px);
      }

      .eventDecisionStrip article {
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 18px 20px;
        border-right: 1px solid #e3eae0;
      }

      .eventDecisionStrip article:last-child { border-right: 0; }

      .eventDecisionIcon {
        flex: 0 0 auto;
        display: grid;
        place-items: center;
        width: 42px;
        height: 42px;
        border-radius: 14px;
        background: #edf5e8;
        color: #527641;
      }

      .eventDecisionStrip div { min-width: 0; }

      .eventDecisionStrip small,
      .eventDecisionStrip strong {
        display: block;
      }

      .eventDecisionStrip small {
        margin-bottom: 4px;
        color: #8b978e;
        font-size: 8px;
        font-weight: 900;
        letter-spacing: .08em;
        text-transform: uppercase;
      }

      .eventDecisionStrip strong {
        overflow: hidden;
        color: #263b2d;
        font-size: 11px;
        font-weight: 950;
        line-height: 1.35;
        text-overflow: ellipsis;
      }

      .eventActionBar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
        padding: 22px;
        border: 1px solid #d6e1d3;
        border-radius: 24px;
        background:
          rgba(255, 255, 255, 0.86);
        box-shadow:
          0 18px 46px rgba(31, 51, 38, 0.08);
      }

      .eventActionLeft span,
      .eventActionLeft strong,
      .eventActionLeft small {
        display: block;
      }

      .eventActionLabel {
        color: #6f914e;
        font-size: 9px;
        font-weight: 900;
        letter-spacing: 0.1em;
        text-transform: uppercase;
      }

      .eventActionLeft strong {
        margin-top: 6px;
        color: #30473a;
        font-size: 13px;
      }

      .eventActionLeft small {
        margin-top: 5px;
        color: #8a958d;
        font-size: 9px;
      }

      .eventActionButtons {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 9px;
      }

      .eventActionButtons button,
      .eventCommentForm button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-height: 46px;
        padding: 0 16px;
        border-radius: 14px;
        font-size: 10px;
        font-weight: 900;
        transition: 0.2s ease;
      }

      .eventJoinButton {
        min-width: 155px;
        border: 1px solid #173b27;
        background: #173b27;
        color: white;
        cursor: pointer;
        box-shadow: 0 12px 28px rgba(23, 59, 39, 0.17);
      }

      .eventJoinButton:hover:not(:disabled) {
        transform: translateY(-2px);
        background: #224f35;
      }

      .eventJoinButton.active {
        border-color: #9bcf81;
        background: #eaf6e3;
        color: #3e6633;
        box-shadow: none;
      }

      .eventJoinButton:disabled {
        cursor: not-allowed;
        opacity: 0.62;
      }

      .eventLeaveButton {
        border: 1px solid #ddb1ab;
        background: #fff1ef;
        color: #a34d43;
        cursor: pointer;
      }

      .eventFinishButton {
        border: 1px solid #9fbf8e;
        background: #eef8e8;
        color: #456836;
        cursor: pointer;
      }

      .eventFinishButton:hover:not(:disabled) {
        transform: translateY(-2px);
        border-color: #7ea56a;
        background: #e4f3db;
      }

      .eventFinishButton:disabled { cursor:not-allowed; opacity:.62; }

      .eventHostParticipantsButton {
        border: 1px solid #d5dfd2;
        background: #f8faf6;
        color: #4f6657;
        cursor: pointer;
      }

      .eventShareButton {
        display: inline-grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        min-height: 46px;
        padding: 7px 14px;
        border: 1px solid #d5dfd2;
        border-radius: 14px;
        background: #f8faf6;
        color: #4f6657;
        cursor: pointer;
        text-align: left;
        transition: 0.2s ease;
      }

      .eventShareButton:hover {
        transform: translateY(-2px);
        border-color: #b7c8b2;
        background: #ffffff;
      }

      .eventShareButton > div {
        min-width: 0;
      }

      .eventShareButton small,
      .eventShareButton strong {
        display: block;
      }

      .eventShareButton small {
        color: #7c9664;
        font-size: 6px;
        font-weight: 900;
        letter-spacing: 0.08em;
      }

      .eventShareButton strong {
        margin-top: 2px;
        font-size: 9px;
      }





      .eventParticipantCount {
        display: flex;
        align-items: center;
        gap: 10px;
        flex: 0 0 auto;
        padding: 12px 14px;
        border: 1px solid #d3e0cf;
        border-radius: 16px;
        background: white;
      }

      .eventParticipantCount > span {
        display: grid;
        place-items: center;
        width: 38px;
        height: 38px;
        border-radius: 12px;
        background: #e7f0dc;
        color: #608047;
      }

      .eventParticipantCount strong,
      .eventParticipantCount small {
        display: block;
      }

      .eventParticipantCount strong {
        color: #2e4637;
        font-size: 17px;
      }

      .eventParticipantCount small {
        margin-top: 3px;
        color: #89938c;
        font-size: 8px;
      }

      .eventAvatarStack {
        display: flex;
        align-items: center;
        margin-top: 24px;
        padding-left: 5px;
      }

      .eventParticipantAvatar,
      .eventParticipantMore {
        position: relative;
        display: grid;
        place-items: center;
        width: 58px;
        height: 58px;
        margin-left: -10px;
        overflow: hidden;
        border: 4px solid #f5f8f1;
        border-radius: 18px;
        background: #dfe9d9;
        box-shadow: 0 9px 24px rgba(31, 51, 38, 0.12);
        transition: 0.18s ease;
      }

      .eventParticipantAvatar:first-child {
        margin-left: 0;
      }

      .eventParticipantAvatar:hover {
        z-index: 3;
        transform: translateY(-4px) scale(1.04);
      }

      .eventParticipantAvatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .eventParticipantMore {
        z-index: 2;
        background: #173b27;
        color: #baff9e;
        font-size: 10px;
        font-weight: 900;
      }

      .eventParticipantNames {
        display: flex;
        flex-wrap: wrap;
        gap: 6px 10px;
        margin-top: 14px;
        color: #53665a;
        font-size: 9px;
        font-weight: 800;
      }

      .eventParticipantNames span::after {
        margin-left: 10px;
        color: #a0aaa2;
        content: "·";
      }

      .eventParticipantNames span:last-of-type::after {
        display: none;
      }

      .eventParticipantNames small {
        color: #7c8b80;
        font-size: 9px;
      }






      .eventHostParticipantList {
        display: grid;
        grid-template-columns:
          repeat(2, minmax(0, 1fr));
        gap: 9px;
        margin-top: 22px;
        padding-top: 20px;
        border-top: 1px solid #dde5da;
      }

      .eventHostParticipantList article {
        display: grid;
        grid-template-columns:
          auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 10px;
        min-width: 0;
        padding: 11px;
        border: 1px solid #dde5da;
        border-radius: 15px;
        background: rgba(255, 255, 255, 0.72);
      }

      .eventHostParticipantList img {
        width: 43px;
        height: 43px;
        border-radius: 13px;
        object-fit: cover;
      }

      .eventHostParticipantList strong,
      .eventHostParticipantList small {
        display: block;
      }

      .eventHostParticipantList strong {
        overflow: hidden;
        color: #3d5144;
        font-size: 9px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .eventHostParticipantList small {
        margin-top: 3px;
        color: #89938c;
        font-size: 8px;
      }

      .eventHostParticipantList a {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-height: 33px;
        padding: 0 9px;
        border: 1px solid #d4ded1;
        border-radius: 10px;
        background: #f8faf6;
        color: #53665a;
        font-size: 8px;
        font-weight: 850;
      }

      .eventIncludedList{
        display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;
      }
      .eventIncludedList article{
        display:flex;align-items:center;gap:10px;min-height:44px;
        padding:10px 12px;border-radius:13px;background:#f4f7f3;
        border:1px solid rgba(26,57,40,.09);
      }
      .eventIncludedList article span{
        display:grid;place-items:center;flex:0 0 auto;width:23px;height:23px;
        border-radius:50%;background:#244d36;color:#fff;font-size:11px;font-weight:900;
      }
      .eventIncludedList article strong{
        color:#203d2d;font-size:11px;line-height:1.35;
      }
      @media(max-width:640px){
        .eventIncludedList{grid-template-columns:1fr}
      }

      .eventHostParticipantIdentity { min-width: 0; }
      .eventRegistrationStatus { display:inline-flex; align-items:center; width:fit-content; margin-top:7px; padding:5px 8px; border-radius:999px; font-size:8px; font-weight:950; letter-spacing:.04em; text-transform:uppercase; }
      .eventRegistrationStatus.pending { background:#fff4cf; color:#8a6a13; }
      .eventRegistrationStatus.confirmed { background:#e7f6df; color:#3f6b36; }
      .eventHostParticipantActions { display:flex; align-items:flex-end; flex-direction:column; gap:8px; margin-left:auto; }
      .eventParticipantPhone { display:inline-flex; align-items:center; gap:6px; color:#315b3e; font-size:10px; font-weight:900; }
      .eventParticipantPhone.missing { color:#9aa49d; font-size:9px; }
      .eventParticipantActionRow { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:7px; }
      .eventConfirmParticipantButton { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:34px; padding:0 10px; border:1px solid #9bcf81; border-radius:10px; background:#eaf6e3; color:#3e6633; font-size:9px; font-weight:950; cursor:pointer; }
      .eventConfirmParticipantButton:disabled { cursor:wait; opacity:.65; }

      .eventGalleryPanel{margin-bottom:18px}
      .eventGalleryGrid{
        display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;
      }
      .eventGalleryGrid a{
        position:relative;overflow:hidden;border-radius:16px;
        aspect-ratio:4/3;background:#edf1ec;display:block;
      }
      .eventGalleryGrid a.featured{grid-column:span 2;grid-row:span 2}
      .eventGalleryGrid img{
        width:100%;height:100%;object-fit:cover;display:block;
        transition:transform .25s ease;
      }
      .eventGalleryGrid a:hover img{transform:scale(1.025)}
      .eventGalleryGrid span{
        position:absolute;left:9px;top:9px;padding:6px 9px;border-radius:999px;
        background:rgba(10,30,20,.82);color:#fff;font-size:9px;font-weight:800;
      }
      @media(max-width:700px){
        .eventGalleryGrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
        .eventGalleryGrid a.featured{grid-column:span 2;grid-row:auto;aspect-ratio:16/10}
      }

      .eventMainGrid {
        display: grid;
        grid-template-columns:
          minmax(0, 1.3fr)
          minmax(300px, 0.7fr);
        gap: 18px;
        margin-top: 18px;
      }

      .eventMainColumn,
      .eventSidebar {
        display: grid;
        align-content: start;
        gap: 18px;
      }

      .eventPanel {
        padding: 26px;
        border: 1px solid #dbe4d8;
        border-radius: 26px;
        background:
          rgba(255, 255, 255, 0.76);
        box-shadow:
          0 14px 38px rgba(31, 51, 38, 0.05);
      }

      .eventSectionHeader {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 18px;
        margin-bottom: 16px;
      }

      .eventSectionHeader span,
      .eventPanelKicker,
      .eventSectionLabel {
        color: #789456;
        font-size: 9px;
        font-weight: 900;
        letter-spacing: 0.13em;
        text-transform: uppercase;
      }

      .eventSectionHeader h2 {
        margin: 8px 0 0;
        color: #2f4437;
        font-size: 28px;
        line-height: 1.05;
        letter-spacing: -0.05em;
      }

      .eventSectionHeader small {
        color: #8d978f;
        font-size: 9px;
      }

      .eventDescription {
        margin: 0;
        color: #6e7a72;
        font-size: 12px;
        line-height: 1.8;
        white-space: pre-wrap;
      }

      .eventTimeline {
        display: grid;
        grid-template-columns:
          minmax(0, 1fr)
          34px
          minmax(0, 1fr);
        align-items: center;
        gap: 12px;
      }

      .eventTimeline article {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 16px;
        border: 1px solid #e0e7dd;
        border-radius: 17px;
        background: #f8faf6;
      }

      .eventTimelineIcon {
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        width: 42px;
        height: 42px;
        border-radius: 13px;
        background: #e7f0dc;
        color: #608047;
      }

      .eventTimeline small,
      .eventTimeline strong {
        display: block;
      }

      .eventTimeline small {
        color: #929b95;
        font-size: 8px;
      }

      .eventTimeline strong {
        margin-top: 4px;
        color: #405347;
        font-size: 10px;
        line-height: 1.4;
      }

      .eventTimelineLine {
        height: 1px;
        background: #cbd6c7;
      }

      .eventHostProfile {
        display: grid;
        grid-template-columns:
          auto minmax(0, 1fr) auto;
        align-items: center;
        gap: 12px;
        margin-top: 16px;
        padding: 13px;
        border: 1px solid #dfe6dc;
        border-radius: 17px;
        background: #f8faf6;
      }

      .eventHostProfile img {
        width: 54px;
        height: 54px;
        border-radius: 16px;
        object-fit: cover;
      }

      .eventHostProfile strong,
      .eventHostProfile span {
        display: block;
      }

      .eventHostProfile strong {
        color: #35493c;
        font-size: 12px;
      }

      .eventHostProfile span {
        margin-top: 4px;
        color: #8b958e;
        font-size: 9px;
      }

      .eventHostCard > p {
        margin: 14px 0 0;
        color: #758178;
        font-size: 10px;
        line-height: 1.65;
      }

      .eventFacts {
        display: grid;
        gap: 10px;
        margin-top: 16px;
      }

      .eventFacts article {
        display: flex;
        align-items: center;
        gap: 11px;
        padding: 13px;
        border: 1px solid #e0e7dd;
        border-radius: 15px;
        background: #f8faf6;
        color: #65804c;
      }

      .eventFacts span,
      .eventFacts strong {
        display: block;
      }

      .eventFacts span {
        color: #8b958e;
        font-size: 8px;
      }

      .eventFacts strong {
        margin-top: 3px;
        color: #405347;
        font-size: 9px;
      }

      .eventCommentsSection {
        margin-top: 18px;
      }

      .eventCommentForm {
        display: grid;
        gap: 10px;
      }

      .eventCommentForm textarea {
        width: 100%;
        min-height: 115px;
        padding: 14px;
        border: 1px solid #dbe4d8;
        border-radius: 15px;
        background: #f8faf6;
        color: #33483b;
        outline: none;
        line-height: 1.6;
        resize: vertical;
      }

      .eventCommentForm textarea:focus {
        border-color: #9db28f;
        box-shadow:
          0 0 0 4px rgba(126, 158, 92, 0.1);
      }

      .eventCommentForm button {
        justify-self: start;
        border: 1px solid #244d34;
        background: #183a27;
        color: white;
        cursor: pointer;
      }

      .eventCommentForm button:disabled {
        cursor: wait;
        opacity: 0.65;
      }

      .eventCommentsList {
        display: grid;
        gap: 10px;
        margin-top: 18px;
      }

      .eventComment {
        display: grid;
        grid-template-columns:
          auto minmax(0, 1fr);
        gap: 12px;
        padding: 14px;
        border: 1px solid #e0e7dd;
        border-radius: 17px;
        background: #f8faf6;
      }

      .eventComment img {
        width: 46px;
        height: 46px;
        border-radius: 14px;
        object-fit: cover;
      }

      .eventCommentTop {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .eventCommentTop a {
        color: #3d5144;
        font-size: 10px;
        font-weight: 850;
      }

      .eventCommentTop small {
        color: #929b95;
        font-size: 7px;
      }

      .eventComment p {
        margin: 7px 0 0;
        color: #6f7b73;
        font-size: 10px;
        line-height: 1.65;
      }

      .eventEmpty {
        padding: 24px;
        border: 1px dashed #ccd7c8;
        border-radius: 16px;
        color: #879289;
        text-align: center;
        font-size: 10px;
      }

      .eventExploreCard {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 30px;
        margin-top: 18px;
        padding: 31px;
        border: 1px solid #dbe4d8;
        border-radius: 27px;
        background:
          rgba(255, 255, 255, 0.72);
        box-shadow:
          0 14px 38px rgba(31, 51, 38, 0.05);
      }

      .eventExploreCard p {
        max-width: 650px;
        margin: 13px 0 0;
        color: #7d8981;
        font-size: 11px;
        line-height: 1.7;
      }

      .eventExploreCard > a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        flex: 0 0 auto;
        min-height: 45px;
        padding: 0 16px;
        border-radius: 14px;
        background: #183a27;
        color: white !important;
        font-size: 10px;
        font-weight: 850;
        transition: 0.2s ease;
      }

      .eventExploreCard > a:hover {
        gap: 11px;
        transform: translateY(-2px);
        background: #214b32;
      }

      .eventStatePage {
        display: grid;
        place-items: center;
        padding: 118px 24px 24px;
        background:
          radial-gradient(
            circle at top left,
            rgba(166, 203, 126, 0.18),
            transparent 30%
          ),
          #e9eee5;
      }

      .eventStateCard {
        display: grid;
        place-items: center;
        width: min(500px, 100%);
        padding: 50px 30px;
        border: 1px solid #dce3d9;
        border-radius: 28px;
        background:
          rgba(255, 255, 255, 0.84);
        text-align: center;
        box-shadow:
          0 20px 60px rgba(28, 48, 35, 0.08);
      }

      .eventLoader {
        width: 38px;
        height: 38px;
        border: 3px solid #dce5d7;
        border-top-color: #52783c;
        border-radius: 50%;
        animation:
          eventSpin 0.8s linear infinite;
      }

      @keyframes eventSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .eventStateIcon {
        display: grid;
        place-items: center;
        width: 62px;
        height: 62px;
        border-radius: 20px;
        background: #ffe9e5;
        color: #a85247;
      }

      .eventStateCard h1 {
        margin: 18px 0 0;
        color: #263a2f;
        font-size: 28px;
        letter-spacing: -0.04em;
      }

      .eventStateCard p {
        max-width: 380px;
        margin: 9px 0 0;
        color: #7e8981;
        font-size: 11px;
        line-height: 1.65;
      }

      .eventStateActions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 9px;
        margin-top: 20px;
      }

      .eventStateActions button,
      .eventStateActions a {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-height: 42px;
        padding: 0 14px;
        border-radius: 12px;
        font-size: 10px;
        font-weight: 850;
      }

      .eventStateActions button {
        border: 0;
        background: #183a27;
        color: white;
        cursor: pointer;
      }

      .eventStateActions a {
        border: 1px solid #d5ded2;
        background: white;
        color: #51665a;
        text-decoration: none;
      }

      @media (max-width: 960px) {
        .eventMainGrid {
          grid-template-columns: 1fr;
        }

        .eventHeroStats {
          grid-template-columns:
            repeat(2, minmax(0, 1fr));
        }

        .eventHero {
          min-height: 760px;
        }
      }

      @media (max-width: 700px) {
        .eventPage {
          padding: 84px 0 64px;
        }

        .eventStatePage {
          padding-top: 84px;
        }

        .eventHero {
          min-height: 800px;
          padding: 24px;
          border-radius: 0 0 32px 32px;
        }

        .eventHeroCopy {
          padding-top: 135px;
        }

        .eventHeroStats {
          right: 24px;
          bottom: 24px;
          left: 24px;
        }

        .eventContent {
          padding: 0 18px;
        }

        .eventActionBar,
        .eventParticipantsHeader {
          align-items: flex-start;
          flex-direction: column;
        }

        .eventActionButtons {
          width: 100%;
          justify-content: flex-start;
        }

        .eventActionButtons button {
          flex: 1;
        }

        .eventTimeline {
          grid-template-columns: 1fr;
        }

        .eventTimelineLine {
          width: 1px;
          height: 24px;
          margin-left: 21px;
        }

        .eventHostParticipantList {
          grid-template-columns: 1fr;
        }

        .eventExploreCard {
          align-items: flex-start;
          flex-direction: column;
        }
      }

      @media (max-width: 480px) {
        .eventHero {
          min-height: 840px;
          padding: 19px;
        }

        .eventHeroCopy h1 {
          font-size: 49px;
        }

        .eventHeroStats {
          right: 19px;
          bottom: 19px;
          left: 19px;
        }

        .eventContent {
          padding: 0 13px;
        }

        .eventActionButtons {
          flex-direction: column;
        }

        .eventActionButtons button {
          width: 100%;
        }

        .eventParticipantsPanel,
        .eventPanel {
          padding: 20px;
        }

        .eventParticipantAvatar,
        .eventParticipantMore {
          width: 50px;
          height: 50px;
          border-radius: 15px;
        }

        .eventCommentTop {
          align-items: flex-start;
          flex-direction: column;
        }

        .eventExploreCard {
          padding: 22px;
        }
      }


      /* =========================================================
         EVENT DETAILS — ULTRA COMPACT UX
         Visual/UX only. Existing Supabase, join, comments,
         notifications, ShareSheet and routes stay unchanged.
         ========================================================= */

      .eventPage{
        padding:88px 18px 34px;
      }

      .eventHero{
        width:min(1240px,100%);
        min-height:430px;
        padding:26px;
        border-radius:28px;
      }

      .eventHeroCopy{
        max-width:780px;
        padding-top:58px;
      }

      .eventEyebrow{
        gap:7px;
        padding:7px 10px;
        font-size:7px;
      }

      .eventHeroCopy h1{
        margin-top:15px;
        font-size:clamp(44px,5.4vw,72px);
        line-height:.92;
      }

      .eventHeroLocation{
        margin-top:12px;
        font-size:10px;
      }

      .eventHeroJoinLine{
        margin-top:10px;
        gap:6px;
      }

      .eventHeroJoinLine strong{font-size:8px}
      .eventHeroJoinLine small{font-size:7px}

      .eventHeroStats{
        right:26px;
        bottom:26px;
        left:26px;
        gap:7px;
      }

      .eventHeroStats article{
        padding:10px 12px;
        border-radius:13px;
      }

      .eventHeroStats span{font-size:6px}
      .eventHeroStats strong{
        margin-top:4px;
        font-size:10px;
      }

      .eventContent{
        width:min(1180px,100%);
        margin-top:10px;
      }

      .eventActionBar{
        gap:12px;
        padding:12px 14px;
        border-radius:16px;
      }

      .eventActionLabel{font-size:7px}
      .eventActionLeft strong{
        margin-top:3px;
        font-size:10px;
      }
      .eventActionLeft small{
        margin-top:2px;
        font-size:7px;
      }

      .eventActionButtons{gap:6px}

      .eventActionButtons button,
      .eventCommentForm button{
        min-height:38px;
        padding:0 11px;
        border-radius:10px;
        font-size:8px;
      }

      .eventJoinButton{min-width:125px}

      .eventShareButton{
        min-height:38px;
        padding:5px 10px;
        border-radius:10px;
      }





      .eventSectionLabel{font-size:6px}

      .eventParticipantCount{
        gap:7px;
        padding:7px 9px;
        border-radius:11px;
      }

      .eventParticipantCount>span{
        width:29px;
        height:29px;
        border-radius:9px;
      }

      .eventParticipantCount strong{font-size:12px}
      .eventParticipantCount small{
        margin-top:1px;
        font-size:6px;
      }

      .eventAvatarStack{
        margin-top:10px;
      }

      .eventParticipantAvatar,
      .eventParticipantMore{
        width:40px;
        height:40px;
        margin-left:-7px;
        border-width:3px;
        border-radius:12px;
      }

      .eventParticipantMore{font-size:7px}

      .eventParticipantNames{
        gap:4px 7px;
        margin-top:7px;
        font-size:7px;
      }

      .eventParticipantNames span::after{margin-left:7px}
      .eventParticipantNames small{font-size:7px}


      .eventHostParticipantList{
        grid-template-columns:repeat(2,minmax(0,1fr));
        gap:5px;
        max-height:230px;
        margin-top:9px;
        overflow:auto;
      }

      .eventHostParticipantList article{
        padding:7px;
        border-radius:10px;
      }

      .eventMainGrid{
        grid-template-columns:minmax(0,1.5fr) minmax(250px,.5fr);
        gap:9px;
        margin-top:9px;
      }

      .eventMainColumn,
      .eventSidebar{
        gap:9px;
      }

      .eventPanel{
        padding:14px;
        border-radius:17px;
      }

      .eventSectionHeader{
        margin-bottom:8px;
      }

      .eventSectionHeader span,
      .eventPanelKicker{
        font-size:6px;
      }

      .eventSectionHeader h2{
        margin-top:4px;
        font-size:20px;
      }

      .eventDescription{
        font-size:9px;
        line-height:1.55;
      }

      .eventTimeline{
        gap:8px;
      }

      .eventTimeline article{
        gap:7px;
        padding:8px;
        border-radius:11px;
      }

      .eventTimelineIcon{
        width:31px;
        height:31px;
        border-radius:9px;
      }

      .eventTimeline small{font-size:6px}
      .eventTimeline strong{
        margin-top:2px;
        font-size:7.5px;
      }

      .eventHostProfile{
        gap:8px;
        margin-top:8px;
        padding:8px;
        border-radius:11px;
      }

      .eventHostProfile img{
        width:40px;
        height:40px;
        border-radius:11px;
      }

      .eventHostProfile strong{font-size:8px}
      .eventHostProfile span{font-size:6px}
      .eventHostCard>p{
        margin-top:7px;
        font-size:6.5px;
        line-height:1.4;
      }

      .eventFacts{
        gap:5px;
        margin-top:8px;
      }

      .eventFacts article{
        gap:7px;
        padding:7px;
        border-radius:10px;
      }

      .eventFacts article>svg{width:15px;height:15px}
      .eventFacts span{font-size:5.5px}
      .eventFacts strong{
        margin-top:2px;
        font-size:7px;
      }

      .eventCommentsSection{
        margin-top:9px;
      }

      .eventCommentForm{
        gap:6px;
      }

      .eventCommentForm textarea{
        min-height:64px;
        padding:9px 10px;
        border-radius:10px;
        font-size:8px;
        resize:none;
      }

      .eventCommentsList{
        max-height:330px;
        margin-top:8px;
        overflow:auto;
        padding-right:3px;
      }

      .eventComment{
        gap:8px;
        padding:8px 0;
      }

      .eventComment img{
        width:34px;
        height:34px;
        border-radius:10px;
      }

      .eventCommentTop a{font-size:7.5px}
      .eventCommentTop small{font-size:5.5px}
      .eventComment p{
        margin-top:3px;
        font-size:7.5px;
        line-height:1.45;
      }

      .eventExploreCard{
        gap:12px;
        margin-top:9px;
        padding:14px;
        border-radius:17px;
      }

      .eventExploreCard p{
        margin-top:5px;
        font-size:7px;
        line-height:1.4;
      }

      .eventExploreCard>a{
        min-height:38px;
        padding:0 11px;
        border-radius:10px;
        font-size:7.5px;
      }

      @media(max-width:960px){
        .eventPage{padding-top:82px}
        .eventHero{min-height:470px}
        .eventHeroCopy{padding-top:64px}
        .eventMainGrid{grid-template-columns:1fr}
        .eventSidebar{
          display:grid;
          grid-template-columns:repeat(2,minmax(0,1fr));
        }
      }

      @media(max-width:700px){
        .eventPage{
          padding:70px 0 74px;
        }

        .eventHero{
          min-height:390px;
          padding:16px;
          border-radius:0 0 22px 22px;
        }

        .eventHeroCopy{
          padding-top:38px;
        }

        .eventEyebrow{
          padding:6px 8px;
          font-size:6px;
        }

        .eventHeroCopy h1{
          margin-top:10px;
          font-size:clamp(36px,11vw,52px);
          line-height:.94;
        }

        .eventHeroLocation{
          margin-top:8px;
          font-size:8px;
        }

        .eventHeroJoinLine{
          margin-top:7px;
        }

        .eventHeroStats{
          right:12px;
          bottom:12px;
          left:12px;
          grid-template-columns:repeat(2,minmax(0,1fr));
          gap:5px;
        }

        .eventHeroStats article{
          padding:7px 8px;
          border-radius:10px;
        }

        .eventContent{
          padding:0 8px;
          margin-top:7px;
        }

        .eventActionBar{
          position:sticky;
          z-index:20;
          bottom:6px;
          align-items:stretch;
          flex-direction:column;
          gap:7px;
          padding:8px;
          border-radius:13px;
          background:rgba(255,255,255,.94);
          backdrop-filter:blur(15px);
        }

        .eventActionLeft small{display:none}
        .eventActionButtons{
          width:100%;
          flex-wrap:nowrap;
          gap:5px;
        }

        .eventActionButtons button,
        .eventShareButton{
          flex:1;
          min-width:0;
          min-height:36px;
        }

        .eventLeaveButton{
          flex:0 0 auto !important;
        }

        .eventParticipantsPanel{
          margin-top:7px;
          padding:10px;
          border-radius:13px;
        }

        .eventParticipantsHeader{
          align-items:flex-start;
          flex-direction:row;
          gap:7px;
        }

        .eventParticipantsHeader h2{
          font-size:18px;
        }

        .eventParticipantsHeader p{display:none}

        .eventParticipantCount{
          padding:5px 7px;
        }

        .eventAvatarStack{margin-top:7px}

        .eventParticipantAvatar,
        .eventParticipantMore{
          width:34px;
          height:34px;
          border-radius:10px;
        }

        .eventParticipantNames{
          margin-top:5px;
          font-size:6px;
        }

        .eventHostParticipantList{
          grid-template-columns:1fr;
          max-height:190px;
        }

        .eventMainGrid{
          gap:7px;
          margin-top:7px;
        }

        .eventMainColumn{gap:7px}
        .eventSidebar{
          grid-template-columns:1fr 1fr;
          gap:7px;
        }

        .eventPanel{
          padding:10px;
          border-radius:13px;
        }

        .eventSectionHeader{
          margin-bottom:6px;
        }

        .eventSectionHeader h2{
          font-size:17px;
        }

        .eventDescription{
          font-size:8px;
          line-height:1.5;
        }

        .eventTimeline{
          grid-template-columns:1fr 1fr;
          gap:5px;
        }

        .eventTimelineLine{display:none}

        .eventTimeline article{
          padding:6px;
        }

        .eventHostCard>p{display:none}
        .eventHostProfile{
          margin-top:5px;
          padding:6px;
        }

        .eventHostProfile img{
          width:34px;
          height:34px;
        }

        .eventFacts{
          margin-top:5px;
          grid-template-columns:repeat(2,minmax(0,1fr));
        }

        .eventFacts article{
          padding:5px;
        }

        .eventCommentsSection{
          margin-top:7px;
        }

        .eventCommentForm textarea{
          min-height:56px;
        }

        .eventCommentsList{
          max-height:250px;
        }

        .eventExploreCard{
          align-items:center;
          flex-direction:row;
          margin-top:7px;
          padding:10px;
        }

        .eventExploreCard h2{
          font-size:17px;
        }

        .eventExploreCard p{display:none}
      }

      @media(max-width:480px){
        .eventHero{
          min-height:370px;
          padding:13px;
        }

        .eventHeroCopy{
          padding-top:32px;
        }

        .eventHeroCopy h1{
          font-size:38px;
        }

        .eventHeroStats{
          right:9px;
          bottom:9px;
          left:9px;
        }

        .eventContent{
          padding:0 6px;
        }

        .eventActionButtons{
          overflow-x:auto;
        }

        .eventActionButtons>*{
          flex:0 0 auto;
        }

        .eventJoinButton{
          min-width:120px !important;
        }

        .eventParticipantsPanel,
        .eventPanel{
          padding:9px;
        }

        .eventSidebar{
          grid-template-columns:1fr;
        }

        .eventTimeline{
          grid-template-columns:1fr 1fr;
        }

        .eventExploreCard>a{
          flex:0 0 auto;
        }
      }


      @media (max-width: 700px) {
        .eventJoinModalBackdrop { align-items:end; padding:12px; }
        .eventFinishModalBackdrop { align-items:end; padding:12px; }
        .eventFinishModal { padding:25px 16px 16px; border-radius:24px; }
        .eventFinishModal h2 { font-size:32px; }
        .eventFinishModalIntro { margin-bottom:16px; font-size:10px; }
        .eventFinishChoice { grid-template-columns:38px minmax(0,1fr) auto; min-height:72px; padding:10px; }
        .eventFinishChoiceIcon { width:38px; height:38px; }
        .eventJoinModal { padding:25px 18px 20px; border-radius:24px; }
        .eventHostParticipantList article { align-items:flex-start; flex-wrap:wrap; }
        .eventHostParticipantActions { align-items:stretch; width:100%; margin:6px 0 0 54px; }
        .eventParticipantActionRow { justify-content:flex-start; }
      }

      @media (prefers-reduced-motion: reduce) {
        *,
        *::before,
        *::after {
          animation: none !important;
          scroll-behavior: auto !important;
          transition: none !important;
        }
      }

      /* =========================================================
         EVENT DETAILS V2 — PREMIUM COMPACT
         Existing Supabase/actions/modals/routes are preserved.
         ========================================================= */

      .eventPage{
        padding-top:76px;
        padding-bottom:34px;
      }

      .eventHero,
      .eventContent{
        width:min(1420px,calc(100% - 28px));
      }

      .eventHero{
        min-height:430px;
        padding:26px;
        border-radius:28px;
      }

      .eventHeroCopy{
        max-width:850px;
      }

      .eventHeroCopy h1{
        font-size:clamp(42px,5.4vw,72px);
        line-height:.94;
        letter-spacing:-.065em;
      }

      .eventHeroLocation{
        margin-top:10px;
      }

      .eventActivityChips{
        margin-top:10px;
        gap:5px;
      }

      .eventHeroJoinLine{
        margin-top:13px;
      }

      .eventHeroStats{
        right:20px;
        bottom:18px;
        left:20px;
        gap:6px;
      }

      .eventHeroStats article{
        min-height:58px;
        padding:8px 10px;
        border-radius:12px;
      }

      .eventHeroStats article span{
        font-size:6px;
      }

      .eventHeroStats article strong{
        margin-top:3px;
        font-size:14px;
      }

      .eventContent{
        padding-top:10px;
      }

      .eventActionBar{
        position:sticky;
        top:72px;
        z-index:30;
        gap:10px;
        margin-bottom:8px;
        padding:10px 12px;
        border-radius:15px;
        backdrop-filter:blur(18px);
      }

      .eventActionLeft strong{
        font-size:12px;
      }

      .eventActionLeft small{
        margin-top:2px;
        font-size:7px;
      }

      .eventActionButtons{
        gap:5px;
      }

      .eventShareButton,
      .eventJoinButton,
      .eventLeaveButton,
      .eventFinishButton,
      .eventHostParticipantsButton{
        min-height:38px;
        padding:0 11px;
        border-radius:10px;
      }





      .eventParticipantCount{
        padding:8px 10px;
        border-radius:11px;
      }

      .eventAvatarStack{
        margin-top:10px;
      }

      .eventParticipantAvatar{
        width:38px;
        height:38px;
      }

      .eventHostParticipantList{
        margin-top:10px;
        gap:6px;
      }

      .eventHostParticipantList article{
        padding:8px;
        border-radius:11px;
      }

      .eventGalleryGrid{
        display:flex;
        gap:8px;
        overflow-x:auto;
        margin-top:9px;
        padding-bottom:5px;
        scroll-snap-type:x mandatory;
        scrollbar-width:none;
        -webkit-overflow-scrolling:touch;
      }

      .eventGalleryGrid::-webkit-scrollbar{
        display:none;
      }

      .eventGalleryGrid a,
      .eventGalleryGrid a.featured{
        flex:0 0 clamp(220px,24vw,310px);
        width:auto;
        height:180px;
        grid-column:auto;
        grid-row:auto;
        border-radius:13px;
        scroll-snap-align:start;
      }

      .eventMainGrid{
        gap:8px;
        margin-top:8px;
      }

      .eventMainColumn,
      .eventSidebar{
        gap:8px;
      }

      .eventDescription{
        font-size:11px;
        line-height:1.65;
      }

      .eventIncludedList{
        gap:6px;
        margin-top:8px;
      }

      .eventIncludedList article{
        min-height:38px;
        padding:8px 10px;
        border-radius:10px;
      }

      .eventTimeline{
        gap:7px;
        margin-top:8px;
      }

      .eventTimeline article{
        padding:9px;
        border-radius:11px;
      }

      .eventHostProfile{
        margin-top:8px;
        padding:8px;
        border-radius:11px;
      }

      .eventHostProfile img{
        width:42px;
        height:42px;
      }

      .eventFacts{
        gap:5px;
        margin-top:8px;
      }

      .eventFacts article{
        padding:8px;
        border-radius:10px;
      }

      .eventCommentsSection{
        margin-top:8px;
      }

      .eventCommentForm{
        gap:7px;
        margin-top:9px;
      }

      .eventCommentForm textarea{
        min-height:76px;
        padding:10px;
        border-radius:11px;
      }

      .eventCommentsList{
        gap:6px;
        margin-top:9px;
      }

      .eventComment{
        padding:8px;
        border-radius:11px;
      }

      .eventExploreCard{
        min-height:auto;
      }

      @media(max-width:760px){
        .eventPage{
          padding-top:64px;
          padding-bottom:74px;
        }

        .eventHero,
        .eventContent{
          width:100%;
        }

        .eventHero{
          min-height:410px;
          padding:14px;
          border-radius:0 0 24px 24px;
        }

        .eventHeroCopy{
          padding-bottom:88px;
        }

        .eventHeroCopy h1{
          font-size:36px;
        }

        .eventHeroLocation{
          font-size:9px;
        }

        .eventActivityChips span:nth-child(n+4){
          display:none;
        }

        .eventHeroStats{
          right:10px;
          bottom:10px;
          left:10px;
          gap:4px;
        }

        .eventHeroStats article{
          min-height:52px;
          padding:6px;
        }

        .eventHeroStats article strong{
          font-size:11px;
        }

        .eventContent{
          padding:6px;
        }

        .eventActionBar{
          top:62px;
          gap:7px;
          padding:8px;
          border-radius:13px;
        }

        .eventActionLeft{
          min-width:0;
        }

        .eventActionLeft small{
          display:none;
        }

        .eventActionButtons{
          flex-wrap:nowrap;
          overflow-x:auto;
          scrollbar-width:none;
        }

        .eventActionButtons::-webkit-scrollbar{
          display:none;
        }

        .eventActionButtons > *{
          flex:0 0 auto;
        }

        .eventParticipantsPanel,
        .eventPanel,
        .eventExploreCard{
          padding:10px;
          border-radius:13px;
        }

        .eventParticipantsHeader h2,
        .eventSectionHeader h2,
        .eventExploreCard h2{
          font-size:18px;
        }

        .eventGalleryGrid{
          margin-right:-10px;
          padding-right:18px;
        }

        .eventGalleryGrid a,
        .eventGalleryGrid a.featured{
          flex-basis:78vw;
          max-width:310px;
          height:185px;
        }

        .eventMainGrid{
          grid-template-columns:1fr;
        }

        .eventSidebar{
          position:static;
        }

        .eventIncludedList{
          grid-template-columns:1fr;
        }

        .eventTimeline{
          grid-template-columns:1fr;
        }

        .eventTimelineLine{
          display:none;
        }
      }

      @media(max-width:420px){
        .eventHero{
          min-height:390px;
        }

        .eventHeroCopy h1{
          font-size:32px;
        }

        .eventHeroStats article span{
          font-size:5px;
        }

        .eventHeroStats article strong{
          font-size:10px;
        }

        .eventGalleryGrid a,
        .eventGalleryGrid a.featured{
          flex-basis:82vw;
        }
      }


      /* =========================================================
         EVENT DETAILS V3 — GALLERY + CONFIRMATION UX
         ========================================================= */

      .eventGalleryPanel{
        position:relative;
        overflow:hidden;
      }

      .eventGalleryHeader{
        align-items:center;
        gap:12px;
      }

      .eventGalleryHeaderActions{
        display:flex;
        align-items:center;
        gap:10px;
        flex:0 0 auto;
      }

      .eventGalleryHeaderActions>small{
        margin:0;
        white-space:nowrap;
        font-size:11px;
        color:#748077;
        font-weight:800;
      }

      .eventGalleryArrows{
        display:flex;
        align-items:center;
        gap:6px;
      }

      .eventGalleryArrows button{
        display:inline-grid;
        place-items:center;
        width:38px;
        height:38px;
        padding:0;
        border:1px solid rgba(25,54,35,.12);
        border-radius:11px;
        background:#fff;
        color:#173d27;
        cursor:pointer;
        box-shadow:0 8px 18px rgba(20,48,31,.08);
        transition:transform .18s ease, box-shadow .18s ease, background .18s ease;
      }

      .eventGalleryArrows button:hover{
        transform:translateY(-1px);
        background:#f5faf6;
        box-shadow:0 10px 22px rgba(20,48,31,.12);
      }

      .eventGalleryGrid{
        overscroll-behavior-x:contain;
        scroll-padding-inline:2px;
      }

      .eventGalleryGrid .eventGalleryItem,
      .eventGalleryGrid .eventGalleryItem.featured{
        position:relative;
        flex:0 0 clamp(230px,24vw,320px);
        width:auto;
        height:188px;
        padding:0;
        border:0;
        border-radius:14px;
        overflow:hidden;
        background:#e9efe9;
        cursor:zoom-in;
        scroll-snap-align:start;
        box-shadow:0 8px 22px rgba(18,48,29,.08);
      }

      .eventGalleryGrid .eventGalleryItem img{
        display:block;
        width:100%;
        height:100%;
        object-fit:cover;
        transition:transform .28s ease;
      }

      .eventGalleryGrid .eventGalleryItem::after{
        content:none !important;
        display:none !important;
      }

      .eventGalleryGrid .eventGalleryItem:hover img{
        transform:scale(1.025);
      }

      .eventGalleryZoom{
        display:none !important;
      }

      .eventGalleryCoverBadge{
        position:absolute;
        top:9px;
        left:9px;
        z-index:2;
        display:inline-flex;
        align-items:center;
        min-height:27px;
        padding:0 8px;
        border-radius:8px;
        background:rgba(16,53,29,.86);
        color:#fff;
        font-size:9px;
        font-weight:900;
        letter-spacing:.02em;
        backdrop-filter:blur(8px);
      }

      .eventGallerySwipeHint{
        display:block;
        margin-top:6px;
        font-size:10px;
        color:#7b867f;
        font-weight:700;
      }

      .eventLightboxBackdrop{
        position:fixed;
        inset:0;
        z-index:10050;
        display:grid;
        place-items:center;
        padding:18px;
        background:rgba(5,12,8,.88);
        backdrop-filter:blur(14px);
      }

      .eventLightbox{
        position:relative;
        width:min(1180px,96vw);
        max-height:94vh;
        display:flex;
        flex-direction:column;
        gap:10px;
        padding:12px;
        border:1px solid rgba(255,255,255,.12);
        border-radius:20px;
        background:rgba(17,25,20,.98);
        box-shadow:0 28px 80px rgba(0,0,0,.42);
        overflow:hidden;
      }

      .eventLightboxTopbar{
        display:flex;
        align-items:center;
        justify-content:space-between;
        min-height:38px;
        gap:10px;
        padding:0 2px;
      }

      .eventLightboxCounter{
        display:inline-flex;
        align-items:center;
        min-height:30px;
        padding:0 10px;
        border-radius:9px;
        background:rgba(255,255,255,.08);
        color:#fff;
        font-size:12px;
        font-weight:900;
        letter-spacing:.02em;
      }

      .eventLightboxClose{
        display:inline-grid;
        place-items:center;
        width:38px;
        height:38px;
        padding:0;
        border:1px solid rgba(255,255,255,.12);
        border-radius:10px;
        background:rgba(255,255,255,.08);
        color:#fff;
        cursor:pointer;
      }

      .eventLightboxStage{
        position:relative;
        min-height:0;
        display:grid;
        place-items:center;
        flex:1 1 auto;
        border-radius:14px;
        overflow:hidden;
        background:#08100b;
      }

      .eventLightboxStage>img{
        display:block;
        width:100%;
        height:min(68vh,760px);
        object-fit:contain;
        user-select:none;
      }

      .eventLightboxNav{
        position:absolute;
        top:50%;
        z-index:3;
        display:grid;
        place-items:center;
        width:48px;
        height:48px;
        padding:0;
        border:1px solid rgba(255,255,255,.18);
        border-radius:50%;
        background:rgba(12,24,16,.74);
        color:#fff;
        cursor:pointer;
        transform:translateY(-50%);
        backdrop-filter:blur(10px);
        box-shadow:0 10px 25px rgba(0,0,0,.22);
      }

      .eventLightboxNav.previous{left:14px}
      .eventLightboxNav.next{right:14px}

      .eventLightboxNav:hover{
        background:rgba(255,255,255,.16);
      }

      .eventLightboxThumbs{
        display:flex;
        gap:7px;
        overflow-x:auto;
        padding:1px 1px 3px;
        scrollbar-width:none;
      }

      .eventLightboxThumbs::-webkit-scrollbar{display:none}

      .eventLightboxThumbs button{
        flex:0 0 72px;
        width:72px;
        height:50px;
        padding:0;
        border:2px solid transparent;
        border-radius:9px;
        overflow:hidden;
        background:#111;
        opacity:.62;
        cursor:pointer;
      }

      .eventLightboxThumbs button.active{
        border-color:#fff;
        opacity:1;
      }

      .eventLightboxThumbs img{
        display:block;
        width:100%;
        height:100%;
        object-fit:cover;
      }

      .eventLightboxHint{
        display:block;
        text-align:center;
        color:rgba(255,255,255,.62);
        font-size:10px;
        line-height:1.35;
      }

      /* Readability pass without making the page bulky. */
      .eventActionLabel,
      .eventSectionLabel,
      .eventPanelKicker,
      .eventSectionHeader>div>span{
        font-size:10px;
      }

      .eventActionLeft strong{
        font-size:13px;
        line-height:1.35;
      }

      .eventActionLeft small,

      .eventShareButton,
      .eventJoinButton,
      .eventLeaveButton,
      .eventFinishButton,
      .eventHostParticipantsButton,
      .eventConfirmParticipantButton{
        font-size:11px;
        white-space:nowrap;
      }

      .eventDescription{
        font-size:13px;
        line-height:1.65;
      }

      .eventHostProfile strong{
        font-size:12px;
      }

      .eventHostProfile span{
        font-size:10px;
      }

      .eventFacts article span{
        font-size:9px;
      }

      .eventFacts article strong{
        font-size:11px;
        line-height:1.35;
        overflow-wrap:anywhere;
      }

      .eventCommentTop a{
        font-size:11px;
      }

      .eventCommentTop small{
        font-size:9px;
      }

      .eventComment p{
        font-size:11px;
        line-height:1.5;
      }

      @media(max-width:760px){
        .eventGalleryHeader{
          align-items:flex-start;
        }

        .eventGalleryHeaderActions{
          gap:6px;
        }

        .eventGalleryHeaderActions>small{
          display:none;
        }

        .eventGalleryArrows button{
          width:34px;
          height:34px;
        }

        .eventGalleryGrid .eventGalleryItem,
        .eventGalleryGrid .eventGalleryItem.featured{
          flex-basis:80vw;
          max-width:320px;
          height:190px;
        }
        .eventGalleryZoom{ display:none !important; }

        .eventGallerySwipeHint{
          font-size:10px;
        }

        .eventLightboxBackdrop{
          padding:0;
          align-items:stretch;
        }

        .eventLightbox{
          width:100%;
          max-height:100dvh;
          min-height:100dvh;
          border:0;
          border-radius:0;
          padding:10px;
        }

        .eventLightboxStage>img{
          height:min(72dvh,720px);
        }

        .eventLightboxNav{
          width:42px;
          height:42px;
        }

        .eventLightboxNav.previous{left:7px}
        .eventLightboxNav.next{right:7px}

        .eventLightboxThumbs button{
          flex-basis:62px;
          width:62px;
          height:44px;
        }

        .eventActionLeft strong{
          font-size:12px;
        }

        .eventParticipantsHeader p{
          display:none;
        }

        .eventDescription{
          font-size:12px;
        }

        .eventCommentForm textarea{
          font-size:12px;
        }

        .eventCommentTop a,
        .eventComment p{
          font-size:11px;
        }
      }

      @media(max-width:420px){
        .eventGalleryGrid .eventGalleryItem,
        .eventGalleryGrid .eventGalleryItem.featured{
          flex-basis:84vw;
        }

        .eventGalleryArrows{
          gap:4px;
        }

        .eventGalleryArrows button{
          width:32px;
          height:32px;
        }

        .eventLightbox{
          padding:8px;
        }

        .eventLightboxStage>img{
          height:70dvh;
        }
      }


      /* =========================================================
         EVENT DETAILS V4 — FINAL BOOKING FLOW
         ========================================================= */

      .eventRegistrationBadge{
        display:inline-flex;
        align-items:center;
        gap:9px;
        min-height:42px;
        padding:6px 11px;
        border:1px solid rgba(25,54,35,.12);
        border-radius:12px;
        background:#f5f8f5;
        color:#244332;
        flex:0 0 auto;
      }

      .eventRegistrationBadge.confirmed{
        border-color:rgba(34,122,67,.22);
        background:#edf8f0;
        color:#176332;
      }

      .eventRegistrationBadge.pending{
        border-color:rgba(171,117,22,.22);
        background:#fff8e9;
        color:#7c5714;
      }

      .eventRegistrationBadge>span{
        display:flex;
        flex-direction:column;
        gap:1px;
        min-width:0;
      }

      .eventRegistrationBadge small{
        font-size:8px;
        line-height:1.1;
        font-weight:900;
        letter-spacing:.06em;
        text-transform:uppercase;
        opacity:.66;
      }

      .eventRegistrationBadge strong{
        font-size:11px;
        line-height:1.2;
        white-space:nowrap;
      }

      .eventMyRegistrationPanel{
        display:grid;
        grid-template-columns:44px minmax(0,1fr);
        align-items:center;
        gap:12px;
        margin-bottom:10px;
        padding:13px 15px;
        border:1px solid rgba(25,54,35,.12);
        border-radius:15px;
        background:#f7f9f7;
        box-shadow:0 8px 22px rgba(20,48,31,.05);
      }

      .eventMyRegistrationPanel.confirmed{
        border-color:rgba(34,122,67,.2);
        background:linear-gradient(135deg,#f1faf3,#f8fbf8);
      }

      .eventMyRegistrationPanel.pending{
        border-color:rgba(171,117,22,.2);
        background:linear-gradient(135deg,#fff9ec,#fffdf8);
      }

      .eventMyRegistrationPanel.rejected{
        border-color:rgba(170,57,57,.18);
        background:linear-gradient(135deg,#fff4f3,#fffafa);
      }

      .eventMyRegistrationIcon{
        display:grid;
        place-items:center;
        width:42px;
        height:42px;
        border-radius:12px;
        background:#fff;
        box-shadow:0 6px 16px rgba(20,48,31,.08);
      }

      .eventMyRegistrationPanel.confirmed .eventMyRegistrationIcon{color:#1f7b3d}
      .eventMyRegistrationPanel.pending .eventMyRegistrationIcon{color:#9a6814}
      .eventMyRegistrationPanel.rejected .eventMyRegistrationIcon{color:#a43d3d}

      .eventMyRegistrationPanel>div{
        display:flex;
        flex-direction:column;
        gap:3px;
        min-width:0;
      }

      .eventMyRegistrationPanel strong{
        font-size:13px;
        line-height:1.3;
        color:#173d27;
      }

      .eventMyRegistrationPanel small{
        font-size:10px;
        line-height:1.45;
        color:#66736a;
      }

      .eventHostRegistrationSummary{
        display:flex;
        flex-wrap:wrap;
        gap:6px;
        margin:9px 0 10px;
      }

      .eventHostRegistrationSummary>span{
        display:inline-flex;
        align-items:center;
        gap:5px;
        min-height:30px;
        padding:0 9px;
        border:1px solid rgba(25,54,35,.1);
        border-radius:9px;
        background:#f6f8f6;
        color:#617066;
        font-size:9px;
        font-weight:850;
        white-space:nowrap;
      }

      .eventHostRegistrationSummary>span strong{
        color:#173d27;
        font-size:11px;
      }

      .eventHostRegistrationSummary>span.confirmed{
        background:#eef8f0;
        color:#34724a;
      }

      .eventHostRegistrationSummary>span.pending{
        background:#fff8e9;
        color:#85611c;
      }

      .eventHostRegistrationSummary>span.rejected{
        background:#fff2f1;
        color:#98443f;
      }

      .eventRegistrationStatus.rejected{
        background:#fff0ef;
        color:#a33f39;
        border-color:rgba(163,63,57,.16);
      }

      .eventRejectParticipantButton{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        gap:5px;
        min-height:31px;
        padding:0 9px;
        border:1px solid rgba(166,55,49,.16);
        border-radius:9px;
        background:#fff4f3;
        color:#a13e38;
        font:inherit;
        font-size:9px;
        font-weight:900;
        cursor:pointer;
        white-space:nowrap;
        transition:transform .16s ease, background .16s ease;
      }

      .eventRejectParticipantButton:hover:not(:disabled){
        transform:translateY(-1px);
        background:#ffeceb;
      }

      .eventRejectParticipantButton:disabled{
        opacity:.55;
        cursor:not-allowed;
      }

      .eventParticipantActionRow{
        flex-wrap:wrap;
      }

      .eventHostParticipantList article{
        align-items:center;
      }

      @media(max-width:760px){
        .eventRegistrationBadge{
          min-height:39px;
          padding:5px 9px;
        }

        .eventRegistrationBadge strong{
          font-size:10px;
        }

        .eventMyRegistrationPanel{
          grid-template-columns:39px minmax(0,1fr);
          padding:11px 12px;
          gap:10px;
        }

        .eventMyRegistrationIcon{
          width:38px;
          height:38px;
          border-radius:10px;
        }

        .eventMyRegistrationPanel strong{
          font-size:12px;
        }

        .eventMyRegistrationPanel small{
          font-size:9px;
        }

        .eventHostRegistrationSummary{
          overflow-x:auto;
          flex-wrap:nowrap;
          scrollbar-width:none;
          padding-bottom:2px;
        }

        .eventHostRegistrationSummary::-webkit-scrollbar{
          display:none;
        }

        .eventHostRegistrationSummary>span{
          flex:0 0 auto;
        }

        .eventParticipantActionRow{
          gap:5px;
        }

        .eventConfirmParticipantButton,
        .eventRejectParticipantButton{
          min-height:30px;
          font-size:9px;
        }
      }

      @media(max-width:420px){
        .eventActionButtons{
          align-items:stretch;
        }

        .eventRegistrationBadge{
          width:100%;
          justify-content:flex-start;
        }

        .eventLeaveButton{
          width:100%;
        }

        .eventHostParticipantActions{
          width:100%;
        }

        .eventParticipantActionRow{
          width:100%;
        }
      }


      /* =========================================================
         EVENT GROUP CHAT — V1
         Access = host OR active event_interested registration.
         ========================================================= */













































      @media (max-width: 700px) {
        .eventChatBackdrop {
          padding: 0;
          place-items: stretch;
        }

        .eventChatModal {
          width: 100%;
          height: 100svh;
          min-height: 100svh;
          border: 0;
          border-radius: 0;
        }

        .eventChatHeader {
          padding: 15px 14px 13px;
        }

        .eventChatHeader h2 {
          font-size: 22px;
        }

        .eventChatMessages {
          padding: 14px 10px;
        }

        .eventChatBubble {
          max-width: 84%;
        }

        .eventChatComposer {
          padding:
            9px 9px
            calc(9px + env(safe-area-inset-bottom));
        }

        .eventChatComposer button {
          min-width: 48px;
          width: 48px;
        }

        .eventChatComposer button span {
          display: none;
        }

        .eventChatButton {
          min-height: 42px;
        }
      }


      /* EventDetails V7 fixes */


      @media (max-width: 700px) {
        .eventChatBackdrop {
          position: fixed !important;
          inset: 0 !important;
          z-index: 5000 !important;
          width: 100vw !important;
          height: 100dvh !important;
          min-height: 100dvh !important;
          padding: 0 !important;
          background: #f7f9f5 !important;
          backdrop-filter: none !important;
        }

        .eventChatModal {
          position: fixed !important;
          inset: 0 !important;
          z-index: 5001 !important;
          width: 100vw !important;
          max-width: none !important;
          height: 100dvh !important;
          min-height: 100dvh !important;
          max-height: 100dvh !important;
          margin: 0 !important;
          border: 0 !important;
          border-radius: 0 !important;
        }
      }

      .eventGalleryCoverBadge img {
        display: block !important;
        opacity: 1 !important;
        visibility: visible !important;
        filter: none !important;
      }

      .eventGalleryGrid img {
        display: block !important;
        opacity: 1 !important;
        visibility: visible !important;
        filter: none !important;
      }

      .eventGalleryZoom img {
        display: block !important;
        opacity: 1 !important;
        visibility: visible !important;
        filter: none !important;
      }


      /* FINAL GALLERY VISIBILITY FIX */
      .eventGalleryGrid .eventGalleryItem{
        background:#e9efe9 !important;
      }

      .eventGalleryGrid .eventGalleryItem::after,
      .eventGalleryZoom{
        display:none !important;
        content:none !important;
      }

      .eventGalleryGrid .eventGalleryItem > img{
        position:relative !important;
        z-index:1 !important;
        display:block !important;
        width:100% !important;
        height:100% !important;
        object-fit:cover !important;
        opacity:1 !important;
        visibility:visible !important;
        filter:none !important;
      }

      .eventGalleryCoverBadge{
        z-index:2 !important;
      }

      /* NEW DIRECT-CONTACT FLOW */
      a.eventFinishChoice {
        text-decoration: none;
      }

      .eventHostCard .eventJoinButton {
        width: 100%;
        margin-top: 14px;
      }


      .eventContent {
        position: relative;
      }

      .eventPanel {
        border-color: rgba(211, 223, 207, .94);
        box-shadow: 0 16px 44px rgba(30, 57, 39, .055);
      }

      .eventPanel:hover {
        border-color: rgba(184, 205, 176, .96);
      }

      .eventHostCard {
        position: sticky;
        top: 104px;
        overflow: hidden;
      }

      .eventHostCard::before {
        position: absolute;
        inset: 0 0 auto;
        height: 4px;
        background: linear-gradient(90deg, #7ea666, #b6d69e);
        content: "";
      }

      .eventActionBar {
        box-shadow: 0 20px 52px rgba(25, 55, 36, .08);
      }

      .eventJoinButton {
        min-height: 54px;
        box-shadow: 0 12px 28px rgba(23, 59, 39, .16);
      }

      .eventJoinButton:hover:not(:disabled) {
        transform: translateY(-2px);
        box-shadow: 0 18px 34px rgba(23, 59, 39, .21);
      }

      .eventDescription {
        max-width: 780px;
        font-size: 13px;
        line-height: 1.85;
      }

      @media (max-width: 900px) {
        .eventDecisionStrip {
          width: calc(100% - 24px);
          margin-top: -26px;
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .eventDecisionStrip article:nth-child(2) { border-right: 0; }
        .eventDecisionStrip article:nth-child(-n+2) { border-bottom: 1px solid #e3eae0; }

        .eventHostCard {
          position: relative;
          top: auto;
        }
      }

      @media (max-width: 560px) {
        .eventDecisionStrip {
          margin-bottom: 18px;
          border-radius: 19px;
        }

        .eventDecisionStrip article {
          gap: 9px;
          padding: 13px 12px;
        }

        .eventDecisionIcon {
          width: 36px;
          height: 36px;
          border-radius: 11px;
        }

        .eventDecisionStrip strong {
          font-size: 9px;
        }
      }


      /* =========================================================
         EVENT DETAILS — PREMIUM POLISH
         Visual-only layer. Existing JSX / logic remains unchanged.
         ========================================================= */

      .eventPage {
        background:
          radial-gradient(circle at 8% 3%, rgba(177, 211, 139, .16), transparent 25%),
          radial-gradient(circle at 92% 27%, rgba(64, 106, 75, .08), transparent 22%),
          #edf1e9;
      }

      .eventHero {
        border: 1px solid rgba(255,255,255,.10);
        box-shadow:
          0 34px 90px rgba(22, 48, 32, .18),
          0 1px 0 rgba(255,255,255,.08) inset;
      }

      .eventHero::before {
        background:
          linear-gradient(90deg, rgba(5,18,11,.38) 0%, rgba(5,18,11,.08) 62%, rgba(5,18,11,.04) 100%),
          linear-gradient(180deg, rgba(5,18,11,.02) 30%, rgba(5,18,11,.66) 100%);
      }

      .eventHeroCopy h1 {
        max-width: 980px;
        text-wrap: balance;
        text-shadow: 0 3px 28px rgba(0,0,0,.18);
      }

      .eventActivityChips span {
        background: rgba(19, 37, 26, .34);
        border-color: rgba(255,255,255,.25);
        box-shadow: 0 6px 18px rgba(0,0,0,.08);
      }

      .eventHeroStats {
        border-color: rgba(255,255,255,.14);
        background: rgba(12,31,20,.44);
        box-shadow: 0 18px 44px rgba(0,0,0,.12);
        backdrop-filter: blur(18px);
      }

      .eventDecisionStrip {
        box-shadow: 0 22px 54px rgba(22,54,35,.11);
      }

      .eventDecisionStrip article {
        min-height: 78px;
      }

      .eventActionBar {
        border-color: rgba(197, 213, 191, .92);
        background:
          linear-gradient(135deg, rgba(250,253,247,.98), rgba(241,247,237,.98));
        box-shadow: 0 16px 38px rgba(25,55,36,.065);
      }

      .eventActionLeft strong {
        color: #20372a;
      }

      .eventJoinButton {
        border: 1px solid rgba(255,255,255,.08);
        background: linear-gradient(135deg, #294f35, #173b27);
        box-shadow: 0 12px 28px rgba(23,59,39,.18);
      }

      .eventJoinButton:hover:not(:disabled) {
        transform: translateY(-2px);
        box-shadow: 0 18px 36px rgba(23,59,39,.23);
      }

      .eventPanel {
        border-color: rgba(207, 219, 202, .88);
        background: rgba(251,253,249,.90);
        box-shadow: 0 12px 34px rgba(29,55,38,.045);
      }

      .eventGalleryPanel {
        overflow: hidden;
      }

      .eventGalleryItem {
        box-shadow: 0 10px 26px rgba(25,49,33,.08);
      }

      .eventGalleryItem img {
        transition: transform .45s cubic-bezier(.2,.7,.2,1);
      }

      .eventGalleryItem:hover img {
        transform: scale(1.025);
      }

      .eventSectionHeader h2 {
        color: #203229;
        letter-spacing: -.035em;
      }

      .eventDescription {
        max-width: 820px;
        color: #596b60;
        font-size: 13px;
        line-height: 1.9;
      }

      .eventIncludedList article {
        background: rgba(247,250,244,.82);
        transition: border-color .2s ease, transform .2s ease, background .2s ease;
      }

      .eventIncludedList article:hover {
        transform: translateX(2px);
        border-color: #c7d9bf;
        background: #fbfdf9;
      }

      .eventHostCard {
        overflow: hidden;
        border-color: rgba(190,208,183,.92);
        box-shadow: 0 18px 44px rgba(24,53,34,.075);
      }

      .eventHostCard::before {
        height: 3px;
        background: linear-gradient(90deg, #7ca360, #b5d596);
      }

      .eventHostProfile {
        border-radius: 16px;
        transition: background .2s ease, transform .2s ease;
      }

      .eventHostProfile:hover {
        background: #f2f7ee;
        transform: translateY(-1px);
      }

      .eventFactsCard {
        background:
          linear-gradient(145deg, rgba(250,252,248,.96), rgba(244,248,241,.96));
      }

      .eventCommentsSection {
        margin-top: 2px;
      }

      .eventCommentForm textarea {
        background: #f7faf5;
        transition: border-color .2s ease, box-shadow .2s ease, background .2s ease;
      }

      .eventCommentForm textarea:focus {
        outline: none;
        border-color: #9dbb8c;
        background: #fff;
        box-shadow: 0 0 0 4px rgba(126,166,102,.10);
      }

      .eventExploreCard {
        box-shadow: 0 24px 60px rgba(19,48,30,.13);
      }

      @media (max-width: 900px) {
        .eventHero {
          box-shadow: 0 24px 58px rgba(22,48,32,.16);
        }

        .eventHeroCopy h1 {
          text-wrap: pretty;
        }

        .eventPanel {
          box-shadow: 0 9px 26px rgba(29,55,38,.04);
        }
      }

      @media (max-width: 560px) {
        .eventPage {
          padding-left: 12px;
          padding-right: 12px;
        }

        .eventHero {
          border-radius: 27px;
        }

        .eventDecisionStrip {
          border-radius: 21px;
        }

        .eventActionBar,
        .eventPanel {
          border-radius: 20px;
        }

        .eventDescription {
          font-size: 12px;
          line-height: 1.82;
        }
      }


      .eventDescriptionWrap {
        position: relative;
        max-height: 8.3em;
        overflow: hidden;
        transition: max-height .35s ease;
      }

      .eventDescriptionWrap.expanded {
        max-height: 2000px;
      }

      .eventDescriptionWrap .eventDescription {
        margin-bottom: 0;
      }

      .eventDescriptionFade {
        position: absolute;
        right: 0;
        bottom: 0;
        left: 0;
        height: 54px;
        background: linear-gradient(
          180deg,
          rgba(251, 253, 249, 0),
          rgba(251, 253, 249, .97) 78%
        );
        pointer-events: none;
      }

      .eventDescriptionToggle {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-height: 38px;
        margin-top: 12px;
        padding: 0;
        border: 0;
        background: transparent;
        color: #4f733f;
        font-size: 10px;
        font-weight: 900;
        cursor: pointer;
        transition: color .18s ease, transform .18s ease;
      }

      .eventDescriptionToggle:hover {
        color: #2f5b36;
        transform: translateX(2px);
      }

      .eventDescriptionWrap.expanded + .eventDescriptionToggle:hover {
        transform: translateX(-2px);
      }

      @media (max-width: 560px) {
        .eventDescriptionWrap {
          max-height: 7.6em;
        }

        .eventDescriptionFade {
          height: 48px;
        }

        .eventDescriptionToggle {
          margin-top: 10px;
          font-size: 9px;
        }
      }


      /* Compact included-experience card */
      .eventIncludedList {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .eventIncludedList article {
        flex: 0 1 auto;
        width: auto;
        min-height: 38px;
        padding: 8px 11px;
        gap: 7px;
        border-radius: 12px;
      }

      .eventIncludedList article > span {
        width: 22px;
        height: 22px;
        min-width: 22px;
        font-size: 10px;
      }

      .eventIncludedList article strong {
        font-size: 9px;
        white-space: nowrap;
      }

      .eventTimelineAgreement {
        width: 100%;
      }

      @media (max-width: 560px) {
        .eventIncludedList {
          gap: 7px;
        }

        .eventIncludedList article {
          min-height: 36px;
          padding: 7px 10px;
        }

        .eventIncludedList article strong {
          font-size: 8.5px;
        }
      }

    
body .eventPage{background:#f8faf8!important;font-family:Manrope,Arial,sans-serif!important;padding-top:96px!important;color:#153d3c!important}
body .eventPage .eventHero{border-radius:24px!important;overflow:hidden!important;min-height:460px!important}
body .eventPage .eventHeroCopy h1{font-family:Georgia,serif!important;font-size:clamp(36px,6vw,76px)!important;line-height:1.08!important;letter-spacing:-.045em!important;color:white!important;overflow-wrap:anywhere}
body .eventPage .eventPanel,body .eventPage .eventDecisionStrip,body .eventPage .eventActionBar{background:white!important;border:1px solid #dce5e1!important;border-radius:20px!important;box-shadow:0 8px 28px #153d3c0a!important}
body .eventPage .eventMainGrid{gap:24px!important}
body .eventPage .eventPanel h2,body .eventPage .eventDecisionStrip h2,body .eventPage .eventActionBar h2{font-family:Georgia,serif!important;font-size:clamp(23px,3vw,36px)!important;color:#153d3c!important;letter-spacing:-.025em!important}
body .eventPage .eventJoinButton{background:#153d3c!important;color:white!important;border-radius:12px!important;min-height:44px!important}
body .eventPage :is(.eventDescription,.description,.infoBlock p){font-size:15px!important;line-height:1.75!important;overflow-wrap:anywhere}
body .eventPage :is(.eventSectionLabel,.eventPanelKicker,.eyebrow,.smallLabel){color:#087e82!important}
@media(max-width:760px){body .eventPage{padding-top:76px!important}body .eventPage .eventHero{min-height:300px!important;border-radius:16px!important}body .eventPage .eventHeroCopy h1{font-size:clamp(30px,8vw,46px)!important}body .eventPage .eventMainGrid{grid-template-columns:minmax(0,1fr)!important;gap:14px!important}body .eventPage .eventPanel,body .eventPage .eventDecisionStrip,body .eventPage .eventActionBar{border-radius:16px!important;min-width:0!important}body .eventPage :is(.eventDescription,.description,.infoBlock p){font-size:14px!important}}
`}</style>
  );
}
