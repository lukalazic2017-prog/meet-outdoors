import "./HostCreation.css";
import { adventureBookingPayload } from "../utils/hostCreation";
import { Localized } from "../i18n";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../context/AuthContext";

const FALLBACK_COVER =
  "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1800&q=85";

const ACTIVITIES = [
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
];

const INCLUDED_PRESETS = [
  "Ručak",
  "Prevoz",
  "Vodič",
  "Oprema",
  "Noćenje",
  "Fotografisanje",
  "Osiguranje",
  "Piće / osveženje",
  "Ulaznice",
  "Kupanje",
];

function Icon({
  name,
  size = 20,
  strokeWidth = 2,
  fill = "none",
}) {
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

    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
      </>
    ),

    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),

    mapPin: (
      <>
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),

    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18" />
        <path d="M12 3a15 15 0 0 1 0 18" />
        <path d="M12 3a15 15 0 0 0 0 18" />
      </>
    ),

    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </>
    ),

    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="m21 15-5-5L5 21" />
      </>
    ),

    upload: (
      <>
        <path d="M12 16V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M5 20h14" />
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

    euro: (
      <>
        <path d="M18 7.5a6 6 0 1 0 0 9" />
        <path d="M5 10h9M5 14h8" />
      </>
    ),

    check: <path d="m5 12 4 4L19 6" />,

    close: (
      <>
        <path d="m6 6 12 12" />
        <path d="m18 6-12 12" />
      </>
    ),

    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
      </>
    ),

    shield: (
      <>
        <path d="M12 3 5 6v5c0 4.6 2.9 8.4 7 10 4.1-1.6 7-5.4 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5" />
        <path d="M12 8h.01" />
      </>
    ),

    trash: (
      <>
        <path d="M3 6h18" />
        <path d="M8 6V4h8v2" />
        <path d="m19 6-1 15H6L5 6" />
      </>
    ),

    mountain: (
      <>
        <path d="m3 20 7-12 4 7 2-3 5 8" />
        <path d="m8.8 10 2.2 2 1.4-1.4" />
      </>
    ),

    sparkle: (
      <>
        <path d="m12 3 1.1 3.3L16 8l-2.9 1.7L12 13l-1.1-3.3L8 8l2.9-1.7L12 3Z" />
        <path d="m18 14 .7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14Z" />
      </>
    ),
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
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

function formatDate(value) {
  if (!value) return "Datum nije izabran";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Datum nije izabran";
  }

  return new Intl.DateTimeFormat("sr-Latn-RS", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}



function FormField({
  label,
  icon,
  type = "text",
  value,
  onChange,
  placeholder,
  required = false,
  min,
  max,
  step,
  hint,
}) {
  return (
    <label className="createEventField">
      <span className="createEventLabel">
        {label}
        {required && <strong>*</strong>}
      </span>

      <span className="createEventInputWrapper">
        <span className="createEventInputIcon">
          <Icon name={icon} size={17} />
        </span>

        <input
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          min={min}
          max={max}
          step={step}
        />
      </span>

      {hint && <small className="createEventHint">{hint}</small>}
    </label>
  );
}

function LoadingState() {
  return (
    <>

      <main className="createEventStatePage">
        <div className="createEventStateCard">
          <span className="createEventLoader" />
          <h1>Pripremamo avanturu</h1>
          <p>Učitavamo tvoj host profil i podešavanja.</p>
        </div>
      </main>
    </>
  );
}

export default function CreateEvent() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, profile, loading, isHost } = useAuth();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const isAgentPrefill = searchParams.get("source") === "agent";

  const [title, setTitle] = useState(() => searchParams.get("title") || "");
  const [activities, setActivities] = useState(() => {
    const prefill = searchParams.get("activity");
    return prefill ? [prefill] : profile?.host_specialties?.includes("mountaineering_club") ? ["Hiking"] : [];
  });
  const [includedItems, setIncludedItems] = useState([]);
  const [customIncludedItem, setCustomIncludedItem] = useState("");
  const [description, setDescription] = useState(() => searchParams.get("description") || "");
  const [location, setLocation] = useState(() => searchParams.get("location") || profile?.city || "");
  const [country, setCountry] = useState(() => searchParams.get("country") || profile?.country || "");
  const [currency,setCurrency] = useState("EUR");
  const [bookingMode,setBookingMode] = useState("on_request");
  const [duration,setDuration] = useState("");
  const [price, setPrice] = useState(() => searchParams.get("price") || "");
  const [minParticipants, setMinParticipants] = useState(
    () => searchParams.get("min_participants") || ""
  );
  const [capacity, setCapacity] = useState(() => searchParams.get("capacity") || "");
  const [startDate, setStartDate] = useState(() => searchParams.get("start") || "");
  const [endDate, setEndDate] = useState(() => searchParams.get("end") || "");
  const [photoFiles, setPhotoFiles] = useState([]);
  const [coverIndex, setCoverIndex] = useState(0);

  const photoPreviews = useMemo(
    () => photoFiles.map((file) => URL.createObjectURL(file)),
    [photoFiles]
  );

  const coverPreview = photoPreviews[coverIndex] || FALLBACK_COVER;

  useEffect(() => {
    return () => {
      photoPreviews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [photoPreviews]);

  function toggleActivity(value) {
    setActivities((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    );
    if (error) setError("");
  }

  function toggleIncludedItem(item) {
    setIncludedItems((current) =>
      current.includes(item)
        ? current.filter((value) => value !== item)
        : [...current, item]
    );
    if (error) setError("");
  }

  function addCustomIncludedItem() {
    const clean = customIncludedItem.trim();
    if (!clean) return;

    if (!includedItems.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      setIncludedItems((current) => [...current, clean]);
    }

    setCustomIncludedItem("");
    if (error) setError("");
  }

  function removeIncludedItem(item) {
    setIncludedItems((current) => current.filter((value) => value !== item));
  }

  function handlePhotoSelection(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";

    if (!selected.length) return;

    const invalid = selected.find((file) => !file.type.startsWith("image/"));
    if (invalid) {
      setError("Možeš dodati samo fotografije.");
      return;
    }

    const tooLarge = selected.find((file) => file.size > 8 * 1024 * 1024);
    if (tooLarge) {
      setError("Svaka fotografija može imati najviše 8 MB.");
      return;
    }

    setPhotoFiles((current) => {
      const remaining = Math.max(8 - current.length, 0);
      if (remaining === 0) {
        setError("Možeš dodati najviše 8 fotografija.");
        return current;
      }

      if (selected.length > remaining) {
        setError(`Dodato je prvih ${remaining} fotografija. Maksimum je 8.`);
      }

      return [...current, ...selected.slice(0, remaining)];
    });
  }

  function removePhoto(index) {
    setPhotoFiles((current) => current.filter((_, itemIndex) => itemIndex !== index));
    setCoverIndex((currentCover) => {
      if (index < currentCover) return Math.max(currentCover - 1, 0);
      if (index === currentCover) return 0;
      return currentCover;
    });
  }

  const bookingInput = {bookingMode, startDate, endDate, duration, currency, price, minParticipants, capacity};
  let bookingReady = false;
  try { adventureBookingPayload(bookingInput); bookingReady = true; } catch {}
  const completion = Math.round([activities.length, title.trim(), bookingReady].filter(Boolean).length / 3 * 100);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (loading || saving) return;

    if (!user || !profile) {
      setError("Moraš biti ulogovan kao domaćin.");
      return;
    }

    if (!isHost) {
      setError("Samo domaćin može da kreira avanturu.");
      return;
    }

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const cleanLocation = location.trim();
    const cleanCountry = country.trim();

    if (!activities.length) {
      setError("Izaberi najmanje jednu aktivnost avanture.");
      return;
    }

    if (!cleanTitle) {
      setError("Naziv avanture je obavezan.");
      return;
    }

    let bookingPayload;
    try { bookingPayload = adventureBookingPayload(bookingInput); }
    catch (err) { setError(err.message); return; }

    try {
      setSaving(true);

      const uploadedPaths = [];
      const uploadedUrls = [];

      try {
        for (let index = 0; index < photoFiles.length; index += 1) {
          const file = photoFiles[index];
          const safeName = (file.name || `photo-${index}.jpg`)
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9.-]/g, "");

          const fileName = `${profile.id}/${Date.now()}-${index}-${Math.random()
            .toString(36)
            .slice(2)}-${safeName}`;

          const { error: uploadError } = await supabase.storage
            .from("event-covers")
            .upload(fileName, file, {
              cacheControl: "3600",
              upsert: false,
              contentType: file.type || undefined,
            });

          if (uploadError) throw uploadError;

          const { data: publicUrlData } = supabase.storage
            .from("event-covers")
            .getPublicUrl(fileName);

          if (!publicUrlData?.publicUrl) {
            throw new Error("Nije moguće dobiti URL fotografije.");
          }

          uploadedPaths.push(fileName);
          uploadedUrls.push(publicUrlData.publicUrl);
        }

        const cover_url =
          uploadedUrls.length > 0
            ? uploadedUrls[Math.min(coverIndex, uploadedUrls.length - 1)]
            : null;

        const { data, error: insertError } = await supabase
          .from("events")
          .insert({
            host_id: profile.id,
            activities,
            title: cleanTitle,
            description: cleanDescription,
            location: cleanLocation,
            country: cleanCountry,
            cover_url,
            gallery_urls: uploadedUrls.filter(
              (_, index) => index !== Math.min(coverIndex, Math.max(uploadedUrls.length - 1, 0))
            ).slice(0, 7),
            included_items: includedItems,
            ...bookingPayload,
            is_active: true,
          })
          .select("id")
          .single();

        if (insertError) throw insertError;

        navigate(`/booking-settings/adventure/${data.id}`);
      } catch (submitError) {
        if (uploadedPaths.length) {
          const { error: cleanupError } = await supabase.storage
            .from("event-covers")
            .remove(uploadedPaths);

          if (cleanupError) {
            console.error("Cleanup fotografija nije uspeo:", cleanupError);
          }
        }

        throw submitError;
      }
    } catch (err) {
      console.error("Greška pri kreiranju avanture:", err);

      setError(
        err.message || "Greška pri kreiranju avanture."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    if (!saving) navigate("/dashboard");
  }

  if (loading) {
    return <LoadingState />;
  }

  if (!user || !profile || !isHost) {
    return <main className="createEventStatePage"><div className="createEventStateCard"><h1>Kreiranje avanture</h1><p>Za objavljivanje avanture potreban je nalog domaćina.</p><button className="publishEventButton" onClick={()=>navigate(user ? "/dashboard" : "/login")}>{user ? "Moj profil" : "Prijavi se"}</button></div></main>;
  }

  const displayLocation =
    [location.trim(), country.trim()]
      .filter(Boolean)
      .join(", ") || "Lokacija nije dodata";

  return (
    <>

      <main className="createEventPage">
        <div className="createEventShell">
          <aside className="eventPreviewPanel">
            <div className="eventPreviewImage">
              <img src={coverPreview} alt="" />

              <div className="eventPreviewOverlay" />

              <button
                type="button"
                className="previewBackButton"
                onClick={handleCancel}
              >
                <Icon name="arrowLeft" size={17} />
                Dashboard
              </button>

              <span className="previewBadge">
                <Icon name="calendar" size={15} />
                Nova avantura
              </span>

              <div className="previewImageBottom">
                <span>
                  <Icon name="clock" size={14} />
                  {bookingMode === "fixed" ? formatDate(startDate) : "Termin po dogovoru"}
                </span>

                <span>
                  <Icon name="users" size={14} />
                  {minParticipants && capacity
                    ? `${minParticipants}–${capacity} osoba`
                    : capacity
                    ? `Do ${capacity} osoba`
                    : "Broj osoba nije dodat"}
                </span>
              </div>
            </div>

            <div className="eventPreviewBody">
              <span className="previewKicker">
                Pregled avanture
              </span>

              <h2>{title.trim() || "Naziv tvoje avanture"}</h2>

              <div className="previewLocation">
                <Icon name="mapPin" size={15} />
                {displayLocation}
              </div>

              <p className="previewDescription">
                {description.trim() ||
                  "Opis avanture će se prikazati ovde. Dodaj informacije o planu, mestu okupljanja, trajanju i opremi koju učesnici treba da ponesu."}
              </p>

              <div className="previewDetails">
                <article>
                  <span>
                    <Icon name="calendar" size={17} />
                  </span>

                  <div>
                    <small>{bookingMode === "fixed" ? "Početak" : "Dostupno od"}</small>
                    <strong>{startDate ? formatDate(startDate) : "Nije određeno"}</strong>
                  </div>
                </article>

                <article>
                  <span>
                    <Icon name="clock" size={17} />
                  </span>

                  <div>
                    <small>{bookingMode === "fixed" ? "Završetak" : "Trajanje"}</small>
                    <strong>{bookingMode === "fixed" ? formatDate(endDate) : (duration ? duration + " min" : "Nije određeno")}</strong>
                  </div>
                </article>

                <article>
                  <span>
                    <Icon name="euro" size={17} />
                  </span>

                  <div>
                    <small><Localized text="Cena" /></small>
                    <strong>{price === "" ? "Nije određena" : Number(price).toLocaleString("sr-RS") + " " + currency + " / osobi"}</strong>
                  </div>
                </article>

                <article>
                  <span>
                    <Icon name="users" size={17} />
                  </span>

                  <div>
                    <small>Minimum</small>
                    <strong>
                      {minParticipants
                        ? `${minParticipants} osoba`
                        : "Nije navedeno"}
                    </strong>
                  </div>
                </article>

                <article>
                  <span>
                    <Icon name="users" size={17} />
                  </span>

                  <div>
                    <small>Maksimum</small>
                    <strong>
                      {capacity
                        ? `${capacity} osoba`
                        : "Nije navedeno"}
                    </strong>
                  </div>
                </article>
              </div>

              <div className="previewHost">
                <span>
                  <Icon name="shield" size={18} />
                </span>

                <div>
                  <small>Organizator</small>
                  <strong>
                    {profile?.full_name ||
                      profile?.username ||
                      "MeetOutdoors domaćin"}
                  </strong>
                </div>
              </div>

              <div className="previewNotice">
                <Icon name="info" size={17} />

                <p>
                  Ovo je približan pregled kartice avanture.
                  Objavljena stranica može sadržati dodatne
                  informacije.
                </p>
              </div>
            </div>
          </aside>

          <section className="createEventContent">
            <header className="createEventHeader">
              <div>
                <button
                  type="button"
                  className="mobileBackButton"
                  onClick={handleCancel}
                >
                  <Icon name="arrowLeft" size={17} />
                </button>

                <span className="createEventBrand">
                  <span>
                    <Icon name="compass" size={21} />
                  </span>

                  MeetOutdoors
                </span>

                <span className="createEventKicker">
                  Studio domaćina
                </span>

                <h1>Kreiraj avanturu.</h1>

                <p>
                  Od ideje do iskustva u prirodi. Dodaj detalje, odredi način rezervacije i proveri kako ponuda izgleda pre objave.
                </p>
              </div>

              <span className="draftBadge">
                <Icon name={isAgentPrefill ? "sparkle" : "edit"} size={16} />
                {isAgentPrefill ? "Agent nacrt" : "Novi nacrt"}
              </span>
            </header>

            {isAgentPrefill && (
              <section className="eventAgentBanner" aria-label="MeetOutdoors Agent predlog">
                <span className="eventAgentIcon"><Icon name="sparkle" size={19} /></span>
                <div>
                  <small>MeetOutdoors Intelligence</small>
                  <strong>Agent je pripremio nacrt iz realne potražnje.</strong>
                  <p>Predloženi naslov, lokacija, broj osoba i cena služe kao polazna tačka. Ti imaš potpunu kontrolu pre objave.</p>
                </div>
                <span className="eventAgentBadge"><Icon name="check" size={14} /> Predlog, ne automatika</span>
              </section>
            )}

            <section className="eventCompletion">
              <div className="eventCompletionTop"><span>Obavezni podaci</span><strong>{completion}%</strong></div>
              <div className="eventCompletionTrack"><span style={{ width: `${completion}%` }} /></div>
              <p>{completion === 100 ? "Obavezni podaci su popunjeni. Proveri pregled pre objave." : "Izaberi aktivnosti, unesi naziv i popuni termin, cenu i kapacitet."}</p>
            </section>

            <nav className="creationJump" aria-label="Koraci kreiranja">{[["basics","01 Osnovno"],["included","02 Uključeno"],["location","03 Lokacija"],["schedule","04 Termin"],["price","05 Cena"],["photos","06 Fotografije"]].map(([id,label])=><a key={id} href={"#create-"+id}>{label}</a>)}</nav>
            <form
              onSubmit={handleSubmit}
              className="createEventForm"
            >
              <section className="eventFormSection" id="create-basics">
                <div className="eventFormHeading">
                  <span>
                    <Icon name="sparkle" size={20} />
                  </span>

                  <div>
                    <small>Osnovne informacije</small>
                    <h2>Predstavi avanturu</h2>
                    <p>
                      Naziv i opis treba jasno da objasne šta učesnici mogu da očekuju od avanture.
                    </p>
                  </div>
                </div>

                <div className="eventActivityPicker">
                  <div className="eventActivityPickerTop">
                    <span>Aktivnosti *</span>
                    <small>Izaberi jednu ili više aktivnosti</small>
                  </div>

                  <div className="eventActivityGrid">
                    {ACTIVITIES.map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={activities.includes(value) ? "active" : ""}
                        aria-pressed={activities.includes(value)}
                        onClick={() => toggleActivity(value)}
                      >
                        <span className="eventActivityDot" />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <FormField
                  label="Naziv avanture"
                  icon="mountain"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Na primer: Planinarenje uz zalazak sunca"
                  required
                  hint="Koristi jasan naziv koji opisuje aktivnost."
                />

                <label className="createEventField eventDescriptionField">
                  <span className="createEventLabel">
                    Opis avanture
                  </span>

                  <span className="createEventTextareaWrapper">
                    <span>
                      <Icon name="edit" size={17} />
                    </span>

                    <textarea
                      rows="7"
                      maxLength="2000"
                      value={description}
                      onChange={(event) =>
                        setDescription(event.target.value)
                      }
                      placeholder="Opiši avanturu, tok iskustva, mesto okupljanja, pravila i opremu koju učesnici treba da ponesu..."
                    />
                  </span>

                  <span className="descriptionCount">
                    {description.length}/2000
                  </span>
                </label>
              </section>

              <details className="eventFormSection" id="create-included"><summary style={{cursor:"pointer",fontWeight:700}}>Šta je uključeno u ponudu (opciono)</summary>
                <div className="eventFormHeading">
                  <span>
                    <Icon name="check" size={20} />
                  </span>

                  <div>
                    <small>Šta je uključeno? · opciono</small>
                    <h2>Istakni šta je uključeno u ponudu</h2>
                    <p>
                      Izaberi gotove stavke ili dodaj svoju, na primer „Kupanje na vodopadu“.
                    </p>
                  </div>
                </div>

                <div className="eventIncludedPresetGrid">
                  {INCLUDED_PRESETS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={includedItems.includes(item) ? "active" : ""}
                      aria-pressed={includedItems.includes(item)}
                      onClick={() => toggleIncludedItem(item)}
                    >
                      <span>✓</span>
                      {item}
                    </button>
                  ))}
                </div>

                <div className="eventIncludedCustomRow">
                  <input
                    type="text"
                    value={customIncludedItem}
                    maxLength={80}
                    onChange={(event) => setCustomIncludedItem(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addCustomIncludedItem();
                      }
                    }}
                    placeholder="Dodaj svoju stavku, npr. Kupanje na vodopadu"
                  />
                  <button type="button" onClick={addCustomIncludedItem}>
                    <Localized text="Dodaj" />
                  </button>
                </div>

                {includedItems.length > 0 && (
                  <div className="eventIncludedSelected">
                    {includedItems.map((item) => (
                      <span key={item}>
                        ✓ {item}
                        <button
                          type="button"
                          onClick={() => removeIncludedItem(item)}
                          aria-label={`Ukloni ${item}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </details>

              <section className="eventFormSection" id="create-location">
                <div className="eventFormHeading">
                  <span>
                    <Icon name="mapPin" size={20} />
                  </span>

                  <div>
                    <small><Localized text="Lokacija" /></small>
                    <h2>Gde se avantura održava?</h2>
                    <p>
                      Dodaj mesto okupljanja ili naziv područja
                      u kome se avantura održava.
                    </p>
                  </div>
                </div>

                <div className="eventFieldsGrid">
                  <FormField
                    label="Lokacija"
                    icon="mapPin"
                    value={location}
                    onChange={(event) =>
                      setLocation(event.target.value)
                    }
                    placeholder="Na primer: Niš, Čair"
                  />

                  <FormField
                    label="Država"
                    icon="globe"
                    value={country}
                    onChange={(event) =>
                      setCountry(event.target.value)
                    }
                    placeholder="Na primer: Srbija"
                  />
                </div>
              </section>

              <section className="eventFormSection" id="create-schedule">
                <div className="eventFormHeading">
                  <span>
                    <Icon name="calendar" size={20} />
                  </span>

                  <div>
                    <small>Termin i trajanje</small>
                    <h2>Kada se avantura održava?</h2>
                    <p>Izaberi kako učesnici rezervišu. Vreme se unosi u vremenskoj zoni tvog uređaja.</p>
                  </div>
                </div>
                <div className="creationChoice" role="group" aria-label="Vrsta rezervacije">
                  {[["on_request","Termin po dogovoru","Gosti biraju termin uz potvrdu domaćina."],["fixed","Fiksni termin","Svi učesnici dolaze u unapred određeno vreme."]].map(([value,label,help])=>
                    <button type="button" key={value} aria-pressed={bookingMode === value} onClick={()=>setBookingMode(value)}><strong>{label}</strong><small>{help}</small></button>)}
                </div>
                {bookingMode === "on_request" && <FormField label="Trajanje (minuti)" icon="clock" type="number" min="1" max="2147483647" step="1" value={duration} onChange={e=>setDuration(e.target.value)} required hint="Na primer, 120 za dva sata." />}
                <p className="creationHelp">{bookingMode === "fixed" ? "Unesi budući početak i završetak avanture." : "Opciono ograniči period dostupnosti. Prazna polja ne ograničavaju termin."}</p>
                <div className="eventFieldsGrid">
                  <FormField label={bookingMode === "fixed" ? "Početak avanture" : "Dostupno od (opciono)"} icon="calendar" type="datetime-local" value={startDate} onChange={e=>setStartDate(e.target.value)} required={bookingMode === "fixed"}/>
                  <FormField label={bookingMode === "fixed" ? "Završetak avanture" : "Dostupno do (opciono)"} icon="clock" type="datetime-local" value={endDate} onChange={e=>setEndDate(e.target.value)} min={startDate || undefined} required={bookingMode === "fixed"}/>
                </div>
              </section>

              <section className="eventFormSection" id="create-price">
                <div className="eventFormHeading">
                  <span>
                    <Icon name="users" size={20} />
                  </span>

                  <div>
                    <small>Uslovi ponude</small>
                    <h2>Cena i broj osoba</h2>
                    <p>
                      Unesi minimalan broj osoba potreban za realizaciju i
                      maksimalan broj osoba koje domaćin može da primi.
                    </p>
                  </div>
                </div>

                <div className="eventFieldsGrid">
                  <label className="createEventField"><span className="createEventLabel">Valuta *</span><select value={currency} onChange={e=>setCurrency(e.target.value)}><option value="EUR">EUR – evro</option><option value="RSD">RSD – dinar</option></select></label>
                  <FormField
                    label="Cena po osobi"
                    icon="euro"
                    type="number"
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(event) =>
                      setPrice(event.target.value)
                    }
                    placeholder="0"
                    required
                    hint={`Cena se čuva u ${currency}. Unesi 0 za besplatnu avanturu.`}
                  />

                  <FormField
                    label="Minimalan broj osoba"
                    icon="users"
                    type="number"
                    min="1"
                    max={capacity || undefined}
                    step="1"
                    value={minParticipants}
                    onChange={(event) => {
                      setMinParticipants(event.target.value);
                      if (error) setError("");
                    }}
                    placeholder="6"
                    hint="Najmanji broj osoba potreban da bi se avantura realizovala."
                    required
                  />

                  <FormField
                    label="Maksimalan broj osoba"
                    icon="users"
                    type="number"
                    min={minParticipants || "1"}
                    step="1"
                    value={capacity}
                    onChange={(event) => {
                      setCapacity(event.target.value);
                      if (error) setError("");
                    }}
                    placeholder="15"
                    hint="Najveći broj osoba koje možeš da primiš."
                    required
                  />
                </div>
              </section>

              <section className="eventFormSection" id="create-photos">
                <div className="eventFormHeading">
                  <span>
                    <Icon name="image" size={20} />
                  </span>

                  <div>
                    <small>Galerija avanture · opciono</small>
                    <h2>Dodaj do 8 fotografija</h2>
                    <p>
                      Na telefonu možeš izabrati više fotografija direktno iz galerije.
                      Označi jednu kao naslovnu.
                    </p>
                  </div>
                </div>

                <label className={photoFiles.length ? "eventUpload selected" : "eventUpload"}>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoSelection}
                  />

                  <span className="eventUploadIcon">
                    <Icon name={photoFiles.length ? "check" : "upload"} size={22} />
                  </span>

                  <span className="eventUploadCopy">
                    <strong>
                      {photoFiles.length
                        ? `${photoFiles.length} / 8 fotografija`
                        : "Izaberi fotografije"}
                    </strong>
                    <small>
                      JPG, PNG ili WEBP · do 8 MB po fotografiji · maksimalno 8.
                    </small>
                  </span>

                  <span className="eventUploadAction">
                    {photoFiles.length ? "Dodaj još" : "Izaberi"}
                  </span>
                </label>

                {photoFiles.length > 0 && (
                  <div className="eventPhotoGrid">
                    {photoPreviews.map((preview, index) => (
                      <article
                        key={`${photoFiles[index]?.name}-${index}`}
                        className={coverIndex === index ? "eventPhotoItem cover" : "eventPhotoItem"}
                      >
                        <img src={preview} alt={`Fotografija ${index + 1}`} />
                        {coverIndex === index && (
                          <span className="eventPhotoCoverBadge">Naslovna</span>
                        )}
                        <div className="eventPhotoActions">
                          {coverIndex !== index && (
                            <button type="button" onClick={() => setCoverIndex(index)}>
                              Postavi naslovnu
                            </button>
                          )}
                          <button
                            type="button"
                            className="danger"
                            onClick={() => removePhoto(index)}
                            aria-label={`Ukloni fotografiju ${index + 1}`}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              {error && (
                <div
                  className="createEventError"
                  role="alert"
                >
                  <span>
                    <Icon name="alert" size={18} />
                  </span>

                  <p>{error}</p>

                  <button
                    type="button"
                    onClick={() => setError("")}
                    aria-label="Zatvori poruku"
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
              )}

              <div className="createEventActions">
                <button
                  type="button"
                  className="cancelEventButton"
                  onClick={handleCancel}
                  disabled={saving}
                >
                  <Localized text="Otkaži" />
                </button>

                <button
                  type="submit"
                  className="publishEventButton"
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <span className="publishLoader" />
                      Kreiranje avanture...
                    </>
                  ) : (
                    <>
                      Objavi avanturu
                      <Icon name="arrowRight" size={17} />
                    </>
                  )}
                </button>
              </div>

              <div className="eventSecurityNotice">
                <Icon name="shield" size={17} />

                <p>
                  Ponuda će odmah biti vidljiva korisnicima nakon objavljivanja.
                  Rezervacije prate vrstu termina i kapacitet koje si naveo.
                </p>
              </div>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}

