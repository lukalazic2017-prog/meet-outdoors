import { Localized } from "../i18n";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../supabaseClient";
import "./AdventurePages.css";

const FALLBACK_IMAGE =
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1200&q=85";

function Icon({
  name,
  size = 20,
  strokeWidth = 2,
  fill = "none",
  className = "",
}) {
  const icons = {
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),

    mapPin: (
      <>
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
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
        <path d="M16 4.5a3 3 0 0 1 0 6" />
        <path d="M17 13a5 5 0 0 1 4 5v2" />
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

    filter: (
      <>
        <path d="M4 6h16" />
        <path d="M7 12h10" />
        <path d="M10 18h4" />
      </>
    ),

    close: (
      <>
        <path d="m6 6 12 12" />
        <path d="m18 6-12 12" />
      </>
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),

    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),

    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),

    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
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
      className={className}
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

function formatPrice(value,currency="EUR") {
  const number = Number(value);

  if (!Number.isFinite(number) || number <= 0) {
    return "Besplatno";
  }

  return new Intl.NumberFormat("sr-Latn-RS", {
    style: "currency",
    currency: currency || "EUR",
    maximumFractionDigits: 2,
  }).format(number);
}

function formatDate(value) {
  if (!value) return "Termin po dogovoru";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("sr-Latn-RS", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}


const ACTIVITY_LABELS = {
  hiking: "Planinarenje",
  trekking: "Trekking",
  camping: "Kampovanje",
  cycling: "Biciklizam",
  "mountain biking": "MTB",
  "trail running": "Trail running",
  climbing: "Penjanje",
  "via ferrata": "Via ferrata",
  caving: "Speleologija",
  canyoning: "Kanjoning",
  rafting: "Rafting",
  kayaking: "Kajak",
  canoeing: "Kanu",
  sup: "SUP",
  sailing: "Jedrenje",
  surfing: "Surfing",
  kitesurfing: "Kitesurfing",
  diving: "Ronjenje",
  paragliding: "Paraglajding",
  skydiving: "Padobranstvo",
  skiing: "Skijanje",
  snowboarding: "Snowboarding",
  snowshoeing: "Krpljanje",
  "horse riding": "Jahanje",
  fishing: "Ribolov",
  "off-road": "Off-road / 4x4",
  "nature trip": "Izlet u prirodi",
  other: "Ostalo",
};

function normalizeActivityValue(value) {
  return String(value || "").trim().toLowerCase();
}

function getAdventureActivities(item) {
  return [
    item.activity,
    item.activity_type,
    ...(Array.isArray(item.activities) ? item.activities : []),
  ]
    .filter(Boolean)
    .map(normalizeActivityValue);
}

function getAdventureDurationDays(item) {
  const explicitDays = Number(item.duration_days || item.days || 0);
  if (Number.isFinite(explicitDays) && explicitDays > 0) {
    return explicitDays;
  }

  if (item.start_date && item.end_date) {
    const start = new Date(item.start_date);
    const end = new Date(item.end_date);

    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      const diff = end.getTime() - start.getTime();

      if (diff >= 0) {
        return Math.max(1, Math.ceil(diff / 86400000));
      }
    }
  }

  const durationText = String(item.duration || "").toLowerCase();
  const match = durationText.match(/(\d+)/);

  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }

  return null;
}

function LoadingState() {
  return (
    <>

      <main className="eventsStatePage">
        <div className="eventsStateCard">
          <span className="eventsLoader" />
          <h1>Učitavanje avantura</h1>
          <p>Pronalazimo najnovije outdoor avanture.</p>
        </div>
      </main>
    </>
  );
}

function getAdventureDate(item) {
  const value =
    item.start_date ||
    item.event_date ||
    item.date ||
    null;

  if (!value) return "Termin po dogovoru";
  return formatDate(value);
}

function getAdventureDuration(item) {
  const days = getAdventureDurationDays(item);
  if (!days || days <= 1) return null;
  return `${days} dana`;
}

function AdventureCard({ item }) {
  const location =
    [item.location, item.country].filter(Boolean).join(", ") ||
    "Lokacija nije dodata";

  const capacity =
    item.capacity ||
    item.max_people ||
    item.max_participants ||
    null;

  const duration = getAdventureDuration(item);

  const href = `/event/${item.id}`;
  const activity = getAdventureActivities(item)[0];
  const typeLabel = ACTIVITY_LABELS[activity] || activity || "Avantura";
  const priceLabel = "Cena po osobi";

  return (
    <Link to={href} className="eventCard">
      <div className="eventImageWrapper">
        <img
          src={item.cover_url || FALLBACK_IMAGE}
          alt={item.title || "Outdoor avantura"}
          className="eventImage"
          loading="lazy"
          decoding="async"
        />

        <span className="eventTypeBadge">
          <Icon name="compass" size={14} />
          {typeLabel}
        </span>

        
      </div>

      <div className="eventCardBody">
        <span className="eventCardLocation"><Icon name="mapPin" size={15} />{location}</span>
        <h3>{item.title || "Avantura bez naziva"}</h3>

        <div className="eventMeta">
          <span>
            <Icon name="calendar" size={15} />
            {getAdventureDate(item)}
          </span>

          {duration && (
            <span>
              <Icon name="clock" size={15} />
              {duration}
            </span>
          )}

          {capacity && (
            <span>
              <Icon name="users" size={15} />
              Do {capacity} učesnika
            </span>
          )}
        </div>

        {item.description && (
          <p className="eventDescription">
            {item.description}
          </p>
        )}

        <div className="eventCardFooter">
          <div>
            <small>{priceLabel}</small>
            <strong>{formatPrice(item.price,item.currency)}</strong>
          </div>

          <span className="eventArrow">
            <span>Pogledaj</span>
            <Icon name="arrowRight" size={18} />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function Events() {
  const { destination } = useParams();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [termFilter, setTermFilter] = useState("all");
  const [durationFilter, setDurationFilter] = useState("all");
  const [priceFilter, setPriceFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    loadEvents();
  }, []);

  useEffect(() => {
    function syncPageSize() {
      const width = window.innerWidth;
      if (width <= 760) setPageSize(6);
      else setPageSize(9);
    }

    syncPageSize();
    window.addEventListener("resize", syncPageSize);
    return () => window.removeEventListener("resize", syncPageSize);
  }, []);

  async function loadEvents() {
    setLoading(true);
    setError("");

    try {
      const { data, error: eventsError } = await supabase
        .from("events")
        .select("*")
        .order("created_at", { ascending: false });

      if (eventsError) throw eventsError;

      setEvents(data || []);
    } catch (err) {
      console.error("Greška pri učitavanju avantura:", err);
      setEvents([]);
      setError(
        err.message || "Avanture trenutno nije moguće učitati."
      );
    } finally {
      setLoading(false);
    }
  }

  const adventures = useMemo(
    () =>
      events
        .filter((event) => !destination || (
          event.is_active === true &&
          event.location?.trim() === destination &&
          (!(event.end_date || event.start_date) ||
            Date.parse(event.end_date || event.start_date) >= Date.parse(new Date().toISOString().slice(0, 10)))
        ))
        .map((item) => ({
          ...item,
          source_key: `event-${item.id}`,
        }))
        .sort((a, b) => {
          const aTime = new Date(a.created_at || a.start_date || 0).getTime();
          const bTime = new Date(b.created_at || b.start_date || 0).getTime();
          return bTime - aTime;
        }),
    [events, destination]
  );

  const locations = useMemo(() => {
    const uniqueLocations = new Set();

    adventures.forEach((event) => {
      const location = [event.location, event.country]
        .filter(Boolean)
        .join(", ");

      if (location) {
        uniqueLocations.add(location);
      }
    });

    return Array.from(uniqueLocations).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [adventures]);

  const activityOptions = useMemo(() => {
    const values = new Set();

    adventures.forEach((item) => {
      getAdventureActivities(item).forEach((activity) => {
        if (activity) values.add(activity);
      });
    });

    return Array.from(values)
      .map((value) => ({
        value,
        label: ACTIVITY_LABELS[value] || value,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "sr"));
  }, [adventures]);

  const filteredEvents = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return adventures.filter((event) => {
      const title = event.title?.toLowerCase() || "";
      const description = event.description?.toLowerCase() || "";
      const activities = getAdventureActivities(event);
      const activityText = activities.join(" ");
      const location = [event.location, event.country]
        .filter(Boolean)
        .join(", ");
      const normalizedLocation = location.toLowerCase();
      const price = Number(event.price || 0);
      const durationDays = getAdventureDurationDays(event);
      const hasFixedDate = Boolean(event.start_date);

      const matchesSearch =
        !normalizedSearch ||
        title.includes(normalizedSearch) ||
        description.includes(normalizedSearch) ||
        activityText.includes(normalizedSearch) ||
        normalizedLocation.includes(normalizedSearch);

      const matchesActivity =
        !activityFilter || activities.includes(activityFilter);

      const matchesLocation =
        !locationFilter || location === locationFilter;

      const matchesTerm =
        termFilter === "all" ||
        (termFilter === "fixed" && hasFixedDate) ||
        (termFilter === "agreement" && !hasFixedDate);

      const matchesDuration =
        durationFilter === "all" ||
        (durationFilter === "day" && durationDays === 1) ||
        (durationFilter === "2to3" &&
          durationDays !== null &&
          durationDays >= 2 &&
          durationDays <= 3) ||
        (durationFilter === "4plus" &&
          durationDays !== null &&
          durationDays >= 4);

      const matchesPrice =
        priceFilter === "all" ||
        (priceFilter === "free" && price <= 0) ||
        (priceFilter === "rsd" && (event.currency || "EUR") === "RSD") ||
        ((event.currency || "EUR") === "EUR" && (
          (priceFilter === "under50" && price > 0 && price < 50) ||
          (priceFilter === "50to100" && price >= 50 && price <= 100) ||
          (priceFilter === "over100" && price > 100)));

      return (
        matchesSearch &&
        matchesActivity &&
        matchesLocation &&
        matchesTerm &&
        matchesDuration &&
        matchesPrice
      );
    });
  }, [
    adventures,
    search,
    activityFilter,
    locationFilter,
    termFilter,
    durationFilter,
    priceFilter,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, activityFilter, locationFilter, termFilter, durationFilter, priceFilter]);

  const pageCount = useMemo(
    () => Math.max(1, Math.ceil(filteredEvents.length / pageSize)),
    [filteredEvents.length, pageSize]
  );

  const paginatedEvents = useMemo(() => {
    const safePage = Math.min(page, pageCount);
    const startIndex = (safePage - 1) * pageSize;
    return filteredEvents.slice(startIndex, startIndex + pageSize);
  }, [filteredEvents, page, pageCount, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function clearFilters() {
    setSearch("");
    setActivityFilter("");
    setLocationFilter("");
    setTermFilter("all");
    setDurationFilter("all");
    setPriceFilter("all");
  }

  const hasFilters =
    search.trim() ||
    activityFilter ||
    locationFilter ||
    termFilter !== "all" ||
    durationFilter !== "all" ||
    priceFilter !== "all";

  if (loading) {
    return <LoadingState />;
  }

  return (
    <>

      <main className="eventsPage">
        <section className="eventsHero">
          <div className="eventsHeroOverlay" />

          

          <div className="eventsHeroContent">
            <span className="heroKicker">
              <span />
              Avanture na otvorenom
            </span>

            {destination ? (
              <h1>{destination}: avanture u prirodi.</h1>
            ) : (
              <h1>Pronađi svoju <em>sledeću avanturu.</em></h1>
            )}

            <p>
              {destination
                ? "Pogledaj lokalne ture, pronađi domaćina ili objavi potražnju za svoj termin."
                : "Od izleta za jedan dan do nezaboravnih putovanja. Istraži iskustva lokalnih domaćina."}
            </p>
          </div>

          <div className="heroStats">
            <span><strong>{adventures.length}</strong> avantura</span>
            <span><strong>{locations.length}</strong> lokacija</span>
          </div>
        </section>

        <section className="eventsContent">
          <nav className="destinationLinks" aria-label="Destinacije i planiranje ture">
            {destination ? (
              <>
                <Link to="/events">Sve avanture</Link>
                <Link to={`/hosts?destination=${encodeURIComponent(destination)}`}>Pronađi domaćina</Link>
                <Link to={`/create-request?location=${encodeURIComponent(destination)}`}>Objavi potražnju</Link>
              </>
            ) : (
              <a href="/destinacije">Pregledaj destinacije</a>
            )}
          </nav>
          <div className={`filterPanel ${mobileFiltersOpen ? "mobileOpen" : ""}`}>
            <div className="searchField">
              <Icon name="search" size={19} />

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Pretraži avanture"
                placeholder="Aktivnost, mesto ili naziv avanture…"
              />

              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Obriši pretragu"
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>

            <button
              type="button"
              className="mobileFilterToggle"
              onClick={() => setMobileFiltersOpen((current) => !current)}
              aria-expanded={mobileFiltersOpen}
            >
              <Icon name="filter" size={16} />
              <span>{mobileFiltersOpen ? "Sakrij filtere" : "Filteri"}</span>
              {hasFilters && <strong>•</strong>}
            </button>

            <div className="filterField">
              <Icon name="compass" size={17} />

              <select
                aria-label="Aktivnost"
                value={activityFilter}
                onChange={(event) =>
                  setActivityFilter(event.target.value)
                }
              >
                <option value="">Sve aktivnosti</option>

                {activityOptions.map((activity) => (
                  <option key={activity.value} value={activity.value}>
                    {activity.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="filterField">
              <Icon name="mapPin" size={17} />

              <select
                aria-label="Lokacija"
                value={locationFilter}
                onChange={(event) =>
                  setLocationFilter(event.target.value)
                }
              >
                <option value="">Sve lokacije</option>

                {locations.map((location) => (
                  <option key={location} value={location}>
                    {location}
                  </option>
                ))}
              </select>
            </div>

            <div className="filterField">
              <Icon name="calendar" size={17} />

              <select
                aria-label="Termin"
                value={termFilter}
                onChange={(event) =>
                  setTermFilter(event.target.value)
                }
              >
                <option value="all">Svi termini</option>
                <option value="fixed">Određen datum</option>
                <option value="agreement">Termin po dogovoru</option>
              </select>
            </div>

            <div className="filterField">
              <Icon name="clock" size={17} />

              <select
                aria-label="Trajanje"
                value={durationFilter}
                onChange={(event) =>
                  setDurationFilter(event.target.value)
                }
              >
                <option value="all">Sva trajanja</option>
                <option value="day">1 dan</option>
                <option value="2to3">2–3 dana</option>
                <option value="4plus">4+ dana</option>
              </select>
            </div>

            <div className="filterField">
              <Icon name="filter" size={17} />

              <select
                aria-label="Cena"
                value={priceFilter}
                onChange={(event) =>
                  setPriceFilter(event.target.value)
                }
              >
                <option value="all">Sve cene</option>
                <option value="free">Besplatno</option>
                <option value="under50">Do 50 €</option>
                <option value="50to100">50 € – 100 €</option>
                <option value="over100">Preko 100 €</option>
                <option value="rsd">Cene u RSD</option>
              </select>
            </div>

            {hasFilters && (
              <button
                type="button"
                className="clearFilters"
                onClick={clearFilters}
              >
                <Icon name="close" size={15} />
                Obriši filtere
              </button>
            )}
          </div>

          {activityOptions.length > 0 && (
            <div className="adventureCategories" aria-label="Brzi izbor aktivnosti">
              <button type="button" aria-pressed={!activityFilter} onClick={() => setActivityFilter("")}>Sve avanture</button>
              {activityOptions.map(({value, label}) => (
                <button key={value} type="button" aria-pressed={activityFilter === value}
                  onClick={() => setActivityFilter(activityFilter === value ? "" : value)}>{label}</button>
              ))}
            </div>
          )}

          {error && (
            <div className="eventsError" role="alert">
              <span>
                <Icon name="alert" size={18} />
              </span>

              <p>{error}</p>

              <button type="button" onClick={loadEvents}>
                <Localized text="Pokušaj ponovo" />
              </button>
            </div>
          )}

          <div className="eventsSectionHeader">
            <div>
              <span className="sectionKicker">
                Katalog iskustava
              </span>

              <h2>
                {hasFilters
                  ? "Rezultati pretrage"
                  : "Najnovije avanture"}
              </h2>

              <p>
                {filteredEvents.length} od {adventures.length} avantura
              </p>
            </div>

            <Link className="eventsRequestLink" to={destination ? `/create-request?location=${encodeURIComponent(destination)}` : "/create-request"}>
              <Icon name="plus" size={17} /> Objavi potražnju
            </Link>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="emptyEvents">
              <span>
                <Icon name="search" size={28} />
              </span>

              <h3>
                {events.length === 0
                  ? "Još nema objavljenih avantura."
                  : "Nema avantura za izabrane filtere."}
              </h3>

              <p>
                {events.length === 0
                  ? "Čim domaćini objave nove avanture, pojaviće se ovde."
                  : "Promeni pretragu, lokaciju ili cenovni rang i pokušaj ponovo."}
              </p>

              {hasFilters ? (
                <button type="button" onClick={clearFilters}>
                  Obriši filtere
                  <Icon name="arrowRight" size={16} />
                </button>
              ) : (
                <Link to="/">
                  Nazad na početnu
                  <Icon name="arrowRight" size={16} />
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="eventsGrid">
                {paginatedEvents.map((item) => (
                  <AdventureCard key={item.source_key} item={item} />
                ))}
              </div>

              {pageCount > 1 && (
                <nav className="eventsPagination" aria-label="Stranice avantura">
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={page === 1}
                  >
                    Prethodna
                  </button>
                  <span>Strana {page} od {pageCount}</span>
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
                    disabled={page === pageCount}
                  >
                    Sledeća
                  </button>
                </nav>
              )}
            </>
          )}

          <section className="eventsCta">
            <div>
              <span className="sectionKicker">
                Organizuješ avanture?
              </span>

              <h2>Podeli svoje iskustvo sa zajednicom.</h2>

              <p>
                Kreiraj avanturu, pronađi učesnike i izgradi svoj
                MeetOutdoors profil.
              </p>
            </div>

            <Link to="/create-event">
              <Icon name="plus" size={17} />
              Kreiraj avanturu
            </Link>
          </section>
        </section>
      </main>
    </>
  );
}
