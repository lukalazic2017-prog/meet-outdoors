import { responsivePhoto } from "../utils/responsivePhoto";
import HostCompletionBadge from "../components/HostCompletionBadge";
import { fetchCompleteHostIds, isCurrentAdventure } from "../utils/hostCompletion";
import "./HostDirectory.css";
import OfferCatalog from "./OfferCatalog";
import { Localized } from "../i18n";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {readPublicSnapshot,writePublicSnapshot,invalidatePublicSnapshot,PUBLIC_CACHE_FRESH_MS} from "../utils/publicSnapshotCache";
import { Link, useLocation } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { hasPublicHostCard, hostCardAvatar, hostCardCover } from "../utils/publicHostCards";


function offerLabel(type) {
  const labels = {
    adventure: "Avanture",
    accommodation: "Smeštaj",
    service: "Usluge",
    rental: "Iznajmljivanje",
  };

  return labels[type] || type;
}

function getHostOfferTypes(host) {
  const types = [];

  if (Number(host?.adventures_count || 0) > 0) types.push("adventure");
  if (Number(host?.accommodations_count || 0) > 0) types.push("accommodation");
  if (Number(host?.services_count || 0) > 0) types.push("service");
  if (Number(host?.rentals_count || 0) > 0) types.push("rental");

  return types;
}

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

    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
      </>
    ),

    arrowRight: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),

    verified: (
      <>
        <path d="m12 3 2 1.4 2.4-.2.8 2.2 2 1.4-.8 2.3.8 2.3-2 1.4-.8 2.2-2.4-.2-2 1.4-2-1.4-2.4.2-.8-2.2-2-1.4.8-2.3-.8-2.3 2-1.4.8-2.2 2.4.2L12 3Z" />
        <path d="m9.5 12 1.7 1.7 3.5-3.7" />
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

    star: (
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
    ),

    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5" />
        <path d="M12 16h.01" />
      </>
    ),

    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),

    check: <path d="m5 12 4 4L19 6" />,

    activity: (
      <>
        <path d="M4 18 10 8l3 5 2-3 5 8" />
        <path d="M3 20h18" />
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

function LoadingState() {
  return (
    <>

      <main className="hostsStatePage">
        <div className="hostsStateCard">
          <span className="hostsLoader" />

          <h1>Učitavanje domaćina</h1>

          <p>Pronalazimo outdoor domaćine i njihove ponude.</p>
        </div>
      </main>
    </>
  );
}

function HostCard({ host }) {
  const activities = Array.isArray(host.activities) ? host.activities : [];
  const location = [host.city, host.country].filter(Boolean).join(", ") || "Lokacija nije navedena";
  const name = host.full_name || host.username || "Outdoor domaćin";
  const path = `/h/${host.username}`;
  const types = getHostOfferTypes(host);
  const counts = {adventure:host.adventures_count,accommodation:host.accommodations_count,service:host.services_count,rental:host.rentals_count};
  return <article className="directoryCard">
    <Link to={path} className="directoryCover" aria-label={`Pogledaj profil ${name}`}>
      <img loading="lazy" decoding="async" {...responsivePhoto(hostCardCover(host))} alt="" />
      <span className="directoryCoverShade" />
      <span className={host.is_verified ? "directoryBadge hostIdentityChecked" : "directoryBadge"}><Icon name={host.is_verified ? "shield" : "compass"} size={14}/>{host.is_verified ? "Verifikovan domaćin" : "MeetOutdoors domaćin"}</span>
      <span className="directoryCoverArrow"><Icon name="arrowRight" size={20}/></span>
    </Link>
    <div className="directoryBody">
      <div className="directoryIdentity">
        <Link to={path} className="directoryAvatar" aria-label={`Profil ${name}`}><img loading="lazy" decoding="async" {...responsivePhoto(hostCardAvatar(host),[96,160,240],"80px")} alt="" /></Link>
        <div><h3><Link to={path}>{name}</Link></h3><span className="directoryLocation"><Icon name="mapPin" size={14}/>{location}</span></div>
      </div>
      {host.profile_complete && <HostCompletionBadge/>}
      <p className="directoryBio">{host.bio || "Upoznaj domaćina i istraži njegov profil."}</p>
      <div className="directoryActivities">{activities.slice(0,3).map(a=><span key={a}>{a}</span>)}{activities.length>3&&<span>+{activities.length-3}</span>}</div>
      <div className="directoryOfferStats">{types.length ? types.map(type=><span key={type}><strong>{counts[type]}</strong> {offerLabel(type)}</span>):<span>Još nema aktivnih ponuda</span>}</div>
      <Link to={path} className="directoryView">Pogledaj profil <Icon name="arrowRight" size={17}/></Link>
    </div>
  </article>;
}

export default function Hosts() {
  const { search } = useLocation();
  const kind = new URLSearchParams(search).get("offer");
  return kind === "rental" || kind === "service" ? <OfferCatalog key={kind} kind={kind} /> : <HostDirectory />;
}

function HostDirectory() {
  const location = useLocation();
  const destination = new URLSearchParams(location.search).get("destination");
  const [hosts, setHosts] = useState(()=>readPublicSnapshot("hosts")?.data || []);
  const [loading, setLoading] = useState(()=>!readPublicSnapshot("hosts"));
  const request=useRef(0);
  const mounted=useRef(false);
  const invalidateRequest=useCallback(()=>{++request.current;},[]);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [activityFilter, setActivityFilter] = useState("");
  const [offerFilter, setOfferFilter] = useState(
    () => new URLSearchParams(window.location.search).get("offer") || ""
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);


  useEffect(() => {
    const queryOffer = new URLSearchParams(location.search).get("offer") || "";
    setOfferFilter(queryOffer);
    setPage(1);

    if (queryOffer) {
      setMobileFiltersOpen(true);
    }
  }, [location.search]);

  useEffect(() => {
    function syncPageSize() {
      const width = window.innerWidth;

      if (width <= 760) {
        setPageSize(6);
      } else {
        setPageSize(9);
      }
    }

    syncPageSize();
    window.addEventListener("resize", syncPageSize);

    return () => {
      window.removeEventListener("resize", syncPageSize);
    };
  }, []);

  const loadHosts=useCallback(async function loadHosts() {
    const seq=++request.current;
    const active=()=>mounted.current&&seq===request.current;
    if(!readPublicSnapshot("hosts"))setLoading(true);
    setError("");

    try {
      const [
        hostsResult,
        eventsResult,
        accommodationsResult,
        offersResult,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("id,username,full_name,avatar_url,cover_url,city,country,bio,activities,role,created_at,is_verified")
          .eq("role", "host")
          .eq("account_status", "active")
          .not("full_name", "is", null)
          .or("avatar_url.not.is.null,cover_url.not.is.null")
          .order("created_at", { ascending: false }),

        supabase
          .from("events")
          .select("id, host_id, is_active, location, status, booking_mode, start_date, end_date")
          .eq("is_active", true)
          .eq("status", "active"),

        supabase
          .from("host_accommodations")
          .select("id, host_id, is_active, location")
          .eq("is_active", true),

        supabase
          .from("host_offers")
          .select("id, host_id, offer_type, is_active, location")
          .eq("is_active", true),
      ]);

      if (hostsResult.error) throw hostsResult.error;

      if (eventsResult.error) throw eventsResult.error;
      if (accommodationsResult.error) throw accommodationsResult.error;
      if (offersResult.error) throw offersResult.error;
      const events = (eventsResult.data || []).filter(event => isCurrentAdventure(event));
      const accommodations = accommodationsResult.data || [];
      const offers = offersResult.data || [];

      const enrichedHosts = (hostsResult.data || []).filter(hasPublicHostCard).map((host) => {
        const hostEvents = events.filter((item) => item.host_id === host.id);
        const hostAccommodations = accommodations.filter(
          (item) => item.host_id === host.id
        );
        const hostOffers = offers.filter((item) => item.host_id === host.id);

        const services = hostOffers.filter(
          (item) => item.offer_type === "service"
        );

        const rentals = hostOffers.filter(
          (item) => String(item.offer_type || "").toLowerCase() === "rental"
        );

        return {
          ...host,
          destinationLocations: [...hostEvents,...hostAccommodations,...hostOffers].map(item => item.location).filter(Boolean),
          adventures_count: hostEvents.length,
          accommodations_count: hostAccommodations.length,
          services_count: services.length,
          rentals_count: rentals.length,
          total_active_offers:
            hostEvents.length +
            hostAccommodations.length +
            services.length +
            rentals.length,
        };
      });

      if(!active())return;
      let completeHostIds = new Set();
      let badgesOk=true;
      try { completeHostIds = await fetchCompleteHostIds(supabase,enrichedHosts.map(host=>host.id)); }
      catch (badgeError) { badgesOk=false; console.warn("Host completion badges:",badgeError); }
      if(!active())return;
      const rows=enrichedHosts.map(host=>({...host,profile_complete:completeHostIds.has(host.id)}));
      if(badgesOk)writePublicSnapshot("hosts",rows);else invalidatePublicSnapshot("hosts");
      setHosts(rows);
    } catch (err) {
      if(!active())return;
      invalidatePublicSnapshot("hosts");
      console.error("Greška pri učitavanju domaćina:", err);
      setHosts([]);
      setError(
        err.message ||
          "Domaćine trenutno nije moguće učitati."
      );
    } finally {
      if(active())setLoading(false);
    }
  }, []);

  useEffect(()=>{
    mounted.current=true;
    let timer;
    const snapshot=readPublicSnapshot("hosts");
    if(snapshot?.fresh)timer=setTimeout(loadHosts,PUBLIC_CACHE_FRESH_MS);
    else void loadHosts();
    function onFocus(){
      if(document.visibilityState==="visible"&&!readPublicSnapshot("hosts")?.fresh){
        clearTimeout(timer);
        void loadHosts();
      }
    }
    window.addEventListener("focus",onFocus);
    return()=>{mounted.current=false;invalidateRequest();clearTimeout(timer);window.removeEventListener("focus",onFocus);};
  },[loadHosts,invalidateRequest]);

  const locations = useMemo(() => {
    const uniqueLocations = new Set();

    hosts.forEach((host) => {
      const location = [host.city, host.country]
        .filter(Boolean)
        .join(", ");

      if (location) {
        uniqueLocations.add(location);
      }
    });

    return Array.from(uniqueLocations).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [hosts]);

  const activities = useMemo(() => {
    const uniqueActivities = new Set();

    hosts.forEach((host) => {
      if (Array.isArray(host.activities)) {
        host.activities.forEach((activity) => {
          if (activity) {
            uniqueActivities.add(activity);
          }
        });
      }
    });

    return Array.from(uniqueActivities).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [hosts]);

  const filteredHosts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return hosts.filter((host) => {
      const displayName =
        host.full_name?.toLowerCase() || "";

      const username =
        host.username?.toLowerCase() || "";

      const bio =
        host.bio?.toLowerCase() || "";

      const location = [host.city, host.country]
        .filter(Boolean)
        .join(", ");

      const normalizedLocation = location.toLowerCase();

      const hostActivities = Array.isArray(host.activities)
        ? host.activities
        : [];

      const matchesDestination =
        !destination ||
        host.city?.trim() === destination ||
        host.destinationLocations?.some((name) =>
          name?.trim() === destination
        );

      const matchesSearch =
        !normalizedSearch ||
        displayName.includes(normalizedSearch) ||
        username.includes(normalizedSearch) ||
        bio.includes(normalizedSearch) ||
        normalizedLocation.includes(normalizedSearch) ||
        hostActivities.some((activity) =>
          activity.toLowerCase().includes(normalizedSearch)
        );

      const matchesLocation =
        !locationFilter || location === locationFilter;

      const matchesActivity =
        !activityFilter ||
        hostActivities.includes(activityFilter);

      const matchesOffer =
        !offerFilter ||
        getHostOfferTypes(host).includes(offerFilter);

      return (
        matchesDestination &&
        matchesSearch &&
        matchesLocation &&
        matchesActivity &&
        matchesOffer
      );
    });
  }, [
    hosts,
    search,
    locationFilter,
    destination,
    activityFilter,
    offerFilter,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, locationFilter, activityFilter, offerFilter, destination]);

  const pageCount = useMemo(
    () => Math.max(1, Math.ceil(filteredHosts.length / pageSize)),
    [filteredHosts.length, pageSize]
  );

  const paginatedHosts = useMemo(() => {
    const safePage = Math.min(page, pageCount);
    const startIndex = (safePage - 1) * pageSize;

    return filteredHosts.slice(startIndex, startIndex + pageSize);
  }, [filteredHosts, page, pageCount, pageSize]);

  useEffect(() => {
    if (page > pageCount) {
      setPage(pageCount);
    }
  }, [page, pageCount]);


  const activeOffersCount = useMemo(
    () =>
      hosts.reduce(
        (total, host) => total + Number(host.total_active_offers || 0),
        0
      ),
    [hosts]
  );

  const hasFilters =
    search.trim() ||
    locationFilter ||
    activityFilter ||
    offerFilter;

  function clearFilters() {
    setSearch("");
    setLocationFilter("");
    setActivityFilter("");
    setOfferFilter("");
  }

  if (loading) {
    return <LoadingState />;
  }

  return (
    <>

      <main className="hostsPage">
        <section className="hostsHero">
          <div className="hostsHeroOverlay" />

          <div className="hostsHeroContent">
            <span className="heroKicker">
              <span />
              MeetOutdoors domaćini
            </span>

            {destination ? (
              <h1>{destination} — domaćini</h1>
            ) : (
              <h1>Upoznaj ljude<br />iza avanture.</h1>
            )}

            <p>
              Istraži lokalne vodiče, smeštaj, opremu i usluge. Upoznaj ljude koji najbolje poznaju svoj kraj.
            </p>
          </div>

          <div className="heroStats">
            <article>
              <strong>{hosts.length}</strong>
              <span>aktivnih domaćina</span>
            </article>

            <article>
              <strong>{activeOffersCount}</strong>
              <span>aktivnih ponuda</span>
            </article>
          </div>
        </section>

        <section className="hostsContent">
          <nav className="directoryQuick" aria-label="Vrste ponuda domaćina">
            {[["","Svi domaćini"],["adventure","Avanture"],["accommodation","Smeštaj"],["service","Usluge"],["rental","Iznajmljivanje"]].map(([value,label])=><button type="button" className={offerFilter===value?"selected":""} aria-pressed={offerFilter===value} key={value} onClick={()=>setOfferFilter(value)}>{label}</button>)}
          </nav>
          <div className={`hostsFilters ${mobileFiltersOpen ? "mobileOpen" : ""}`}>
            <div className="searchField">
              <Icon name="search" size={19} />

              <input
                type="search"
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Pretraži domaćine, lokacije ili aktivnosti" aria-label="Pretraga domaćina"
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
              <Icon name="mapPin" size={17} />

              <select
                aria-label="Lokacija" value={locationFilter}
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
              <Icon name="activity" size={17} />

              <select
                aria-label="Aktivnost" value={activityFilter}
                onChange={(event) =>
                  setActivityFilter(event.target.value)
                }
              >
                <option value="">Sve aktivnosti</option>

                {activities.map((activity) => (
                  <option key={activity} value={activity}>
                    {activity}
                  </option>
                ))}
              </select>
            </div>

            <div className="filterField">
              <Icon name="filter" size={17} />

              <select
                aria-label="Vrsta ponude" value={offerFilter}
                onChange={(event) =>
                  setOfferFilter(event.target.value)
                }
              >
                <option value="">Sve ponude</option>
                <option value="adventure"><Localized text="Avanture" /></option>
                <option value="accommodation"><Localized text="Smeštaj" /></option>
                <option value="service"><Localized text="Usluge" /></option>
                <option value="rental">Iznajmljivanje</option>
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

          {error && (
            <div className="hostsError" role="alert">
              <span>
                <Icon name="alert" size={18} />
              </span>

              <p>{error}</p>

              <button type="button" onClick={loadHosts}>
                <Localized text="Pokušaj ponovo" />
              </button>
            </div>
          )}

          <div className="hostsSectionHeader">
            <div>
              <span className="sectionKicker">
                Outdoor domaćini
              </span>

              <h2>
                {hasFilters
                  ? "Rezultati pretrage"
                  : "Pronađi svog domaćina"}
              </h2>

              <p>
                Prikazano {filteredHosts.length} od {hosts.length} domaćina ·{" "}
                {filteredHosts.reduce(
                  (total, host) =>
                    total + Number(host.total_active_offers || 0),
                  0
                )} aktivnih ponuda.
              </p>
            </div>

            <span className="hostResultCount">
              <Icon name="users" size={17} />
              {filteredHosts.length}
            </span>
          </div>

          {error ? null : filteredHosts.length === 0 ? (
            <div className="emptyHosts">
              <span>
                <Icon
                  name={hosts.length === 0 ? "users" : "search"}
                  size={29}
                />
              </span>

              <h3>
                {hosts.length === 0
                  ? "Još nema registrovanih domaćina."
                  : "Nema domaćina za izabrane filtere."}
              </h3>

              <p>
                {hosts.length === 0
                  ? "Postani prvi organizator i predstavi svoje outdoor avanture MeetOutdoors zajednici."
                  : "Promeni pretragu, lokaciju ili aktivnost i pokušaj ponovo."}
              </p>

              {hasFilters ? (
                <button type="button" onClick={clearFilters}>
                  Obriši filtere
                  <Icon name="arrowRight" size={16} />
                </button>
              ) : (
                <Link to="/signup">
                  <Icon name="plus" size={16} />
                  Postani domaćin
                </Link>
              )}
            </div>
          ) : (
            <>
              <section className="hostsGrid">
                {paginatedHosts.map((host) => (
                  <HostCard key={host.id} host={host} />
                ))}
              </section>

              {pageCount > 1 && (
                <nav className="hostsPagination" aria-label="Stranice domaćina">
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
                    disabled={page === 1}
                  >
                    Prethodna
                  </button>

                  <span>
                    Strana {page} od {pageCount}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) => Math.min(pageCount, current + 1))
                    }
                    disabled={page === pageCount}
                  >
                    Sledeća
                  </button>
                </nav>
              )}
            </>
          )}

          <section className="hostsTrustSection">
            <div className="trustIntro">
              <span className="sectionKicker">
                Sigurnije istraživanje
              </span>

              <h2>
                Izaberi domaćina kome možeš da veruješ.
              </h2>

              <p>
                Pregledaj profil, aktivnosti, ponude i javne informacije domaćina pre nego što ga kontaktiraš direktno.
              </p>
            </div>

            <div className="trustCards">

              <article>
                <span>
                  <Icon name="activity" size={21} />
                </span>

                <div>
                  <strong>Relevantno iskustvo</strong>

                  <small>
                    Pregledaj aktivnosti i ponude koje domaćin trenutno ima.
                  </small>
                </div>
              </article>

              <article>
                <span>
                  <Icon name="shield" size={21} />
                </span>

                <div>
                  <strong>Transparentni profili</strong>

                  <small>
                    Kontakt, lokacija i javne informacije na jednom
                    mestu.
                  </small>
                </div>
              </article>
            </div>
          </section>

          <section className="hostsCta">
            <div>
              <span className="sectionKicker">
                Organizuješ outdoor iskustva?
              </span>

              <h2>
                Predstavi svoje outdoor ponude novoj zajednici.
              </h2>

              <p>
                Kreiraj host profil, objavi svoje outdoor ponude i omogući ljudima da te pronađu i kontaktiraju direktno.
              </p>
            </div>

            <Link to="/signup">
              <Icon name="plus" size={17} />
              Postani domaćin
            </Link>
          </section>
        </section>
      </main>
    </>
  );
}
