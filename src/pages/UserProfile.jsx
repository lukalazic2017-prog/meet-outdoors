import { responsivePhoto } from "../utils/responsivePhoto";
import { useLanguage } from "../i18n";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  MapContainer,
  Marker,
  TileLayer,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { supabase } from "../supabaseClient";
import "./UserPassportCompact.css";

const SERBIA_CENTER = [44.0165, 21.0059];

const FALLBACK_AVATAR =
  "https://api.dicebear.com/8.x/initials/svg?seed=MeetOutdoors";

const FALLBACK_COVER =
  "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1800&auto=format&fit=crop";

function Icon({ name, size = 20, strokeWidth = 2 }) {
  const icons = {
    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
      </>
    ),
    edit: (
      <>
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
      </>
    ),
    mapPin: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 5 6v5c0 4.6 2.9 8.4 7 10 4.1-1.6 7-5.4 7-10V6l-7-3Z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
    sparkle: (
      <>
        <path d="m12 3 1.1 3.3L16 8l-2.9 1.7L12 13l-1.1-3.3L8 8l2.9-1.7L12 3Z" />
        <path d="m18 14 .7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14Z" />
      </>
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
    trophy: (
      <>
        <path d="M8 4h8v5a4 4 0 0 1-8 0Z" />
        <path d="M8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4" />
        <path d="M12 13v4M8 21h8M9 17h6" />
      </>
    ),
    camera: (
      <>
        <path d="M14.5 4 16 6h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3l1.5-2Z" />
        <circle cx="12" cy="12" r="3.5" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),
    route: (
      <>
        <circle cx="6" cy="18" r="2" />
        <circle cx="18" cy="6" r="2" />
        <path d="M8 18h2a4 4 0 0 0 4-4v-4a4 4 0 0 1 4-4" />
      </>
    ),
    verified: (
      <>
        <path d="M12 3l2.2 1.7 2.8-.2.9 2.7 2.3 1.6-1 2.6.7 2.7-2.4 1.4-.6 2.8-2.8-.1L12 20l-2.1-1.8-2.8.1-.6-2.8-2.4-1.4.7-2.7-1-2.6 2.3-1.6.9-2.7 2.8.2Z" />
        <path d="m8.5 12 2.2 2.2 4.8-5" />
      </>
    ),
    layers: (
      <>
        <path d="m12 3 8 4-8 4-8-4 8-4Z" />
        <path d="m4 12 8 4 8-4M4 17l8 4 8-4" />
      </>
    ),
    grid: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1.5" />
        <rect x="14" y="4" width="6" height="6" rx="1.5" />
        <rect x="4" y="14" width="6" height="6" rx="1.5" />
        <rect x="14" y="14" width="6" height="6" rx="1.5" />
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

function formatNumber(value) {
  return new Intl.NumberFormat("sr-Latn-RS").format(
    Number(value || 0)
  );
}

function getLevel(visitedCount) {
  const count = Number(visitedCount || 0);

  if (count >= 150) {
    return {
      name: "Legend",
      next: null,
      min: 150,
      max: 150,
    };
  }

  if (count >= 71) {
    return {
      name: "Nomad",
      next: "Legend",
      min: 71,
      max: 150,
    };
  }

  if (count >= 31) {
    return {
      name: "Pathfinder",
      next: "Nomad",
      min: 31,
      max: 71,
    };
  }

  if (count >= 11) {
    return {
      name: "Adventurer",
      next: "Pathfinder",
      min: 11,
      max: 31,
    };
  }

  return {
    name: "Explorer",
    next: "Adventurer",
    min: 0,
    max: 11,
  };
}

function makePassportMarker(place) {
  const marker = document.createElement("div");
  marker.className = "moPassMarker";
  const image = document.createElement("img");
  image.src = place?.cover_url || FALLBACK_COVER;
  image.alt = "";
  marker.appendChild(image);
  return L.divIcon({className:"moPassMarkerShell",html:marker,iconSize:[38,44],iconAnchor:[19,40]});
}

function FitPassportMap({ places }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    if (places.length > 1) map.fitBounds(places.map(p => [Number(p.latitude), Number(p.longitude)]), {padding:[32,32],maxZoom:11});
    else if (places.length === 1) map.setView([Number(places[0].latitude),Number(places[0].longitude)],10);
  }, [map, places]);
  return null;
}

const activityNames = {
  hiking:["Planinarenje","Hiking","Wandern"], camping:["Kampovanje","Camping","Camping"],
  rafting:["Rafting","Rafting","Rafting"], cycling:["Biciklizam","Cycling","Radfahren"],
  fishing:["Ribolov","Fishing","Angeln"], tennis:["Tenis","Tennis","Tennis"],
  basketball:["Košarka","Basketball","Basketball"], running:["Trčanje","Running","Laufen"],
  quad:["Kvadovi","Quad","Quad"], paragliding:["Paraglajding","Paragliding","Gleitschirmfliegen"],
  skiing:["Skijanje","Skiing","Skifahren"], "boat rides":["Vožnja čamcem","Boat rides","Bootsfahrten"],
  archery:["Streličarstvo","Archery","Bogenschießen"], climbing:["Penjanje","Climbing","Klettern"],
  kayaking:["Kajak","Kayaking","Kajakfahren"], swimming:["Plivanje","Swimming","Schwimmen"],
  "horse riding":["Jahanje","Horse riding","Reiten"], snowboarding:["Snoubord","Snowboarding","Snowboarden"]
};
const levelNames = {Explorer:["Istraživač","Explorer","Entdecker"],Adventurer:["Avanturista","Adventurer","Abenteurer"],Pathfinder:["Tragač","Pathfinder","Pfadfinder"],Nomad:["Nomad","Nomad","Nomade"],Legend:["Legenda","Legend","Legende"]};

function LoadingState({ text }) {
  return <main className="moPassportV3 moPassState"><div className="moPassStateCard"><span className="moPassSpinner" role="status" aria-label={text}/><h1>{text}</h1></div></main>;
}

export default function UserProfile() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const li = language === "de" ? 2 : language === "en" ? 1 : 0;
  const tr = (sr,en,de) => [sr,en,de][li];
  const [tab,setTab] = useState("overview");
  useEffect(() => { setTab("overview"); }, [username]);

  const [profile, setProfile] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(null);

  const [checkins, setCheckins] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [savedPlaces, setSavedPlaces] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) {
        console.warn(
          "Greška pri proveri korisnika:",
          authError
        );
      }

      setCurrentUserId(user?.id || null);

      const {
        data: userProfile,
        error: profileError,
      } = await supabase
        .from("profiles")
        .select("id,full_name,city,country,activities,cover_url,avatar_url,username,bio")
        .eq("username", username)
        .eq("role", "user")
        .single();

      if (profileError) {
        throw profileError;
      }

      setProfile(userProfile);

      const [
        checkinsResult,
        photosResult,
        savesResult,
      ] = await Promise.all([
        supabase
          .from("place_checkins")
          .select(`
            id,
            place_id,
            visited_at,
            created_at,
            is_gps_verified,
            visibility,
            review_status,
            places:place_id!inner (
              id,
              name,
              latitude,
              longitude,
              locality,
              region,
              cover_url,
              is_active,
              place_categories:category_id (
                id,
                name,
                code
              )
            )
          `)
          .eq("user_id", userProfile.id)
          .eq("is_gps_verified", true)
          .eq("visibility", "public")
          .eq("review_status", "approved")
          .eq("places.is_active", true)
          .order("created_at", {
            ascending: false,
          })
          .limit(500),

        supabase
          .from("place_photos")
          .select(`
            id,
            place_id,
            checkin_id,
            image_url,
            caption,
            created_at,
            moderation_status,
            places:place_id!inner (
              id,
              name,
              cover_url,
              locality,
              region,
              is_active
            )
          `)
          .eq("user_id", userProfile.id)
          .eq("moderation_status", "approved")
          .eq("places.is_active", true)
          .order("created_at", {
            ascending: false,
          })
          .limit(100),

        supabase
          .from("place_saves")
          .select(`
            id,
            place_id,
            created_at,
            places:place_id!inner (
              id,
              name,
              cover_url,
              locality,
              region,
              latitude,
              longitude,
              is_active,
              place_categories:category_id (
                id,
                name,
                code
              )
            )
          `)
          .eq("user_id", userProfile.id)
          .eq("places.is_active", true)
          .order("created_at", {
            ascending: false,
          })
          .limit(100),
      ]);

      const validCheckins = checkinsResult.error
        ? []
        : checkinsResult.data || [];

      const validCheckinIds = new Set(
        validCheckins.map((item) => item.id)
      );

      if (!checkinsResult.error) {
        setCheckins(validCheckins);
      } else {
        console.warn(
          "User checkins:",
          checkinsResult.error
        );
        setCheckins([]);
      }

      if (!photosResult.error) {
        setPhotos(
          (photosResult.data || []).filter(
            (photo) =>
              !photo.checkin_id ||
              validCheckinIds.has(photo.checkin_id)
          )
        );
      } else {
        console.warn(
          "User photos:",
          photosResult.error
        );
        setPhotos([]);
      }

      if (!savesResult.error) {
        setSavedPlaces(savesResult.data || []);
      } else {
        console.warn(
          "User saves:",
          savesResult.error
        );
        setSavedPlaces([]);
      }
    } catch (err) {
      console.error(
        "Greška pri učitavanju profila:",
        err
      );

      setProfile(null);
      setCheckins([]);
      setPhotos([]);
      setSavedPlaces([]);

      setError(
        err.message ||
          "Korisnički profil trenutno nije moguće učitati."
      );
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const refreshProfile = () => {
      loadProfile();
    };

    const channel = supabase
      .channel(`user-profile-live-${username}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "places",
        },
        refreshProfile
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "place_checkins",
        },
        refreshProfile
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "place_photos",
        },
        refreshProfile
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "place_saves",
        },
        refreshProfile
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadProfile, username]);

  const isOwnProfile =
    !!currentUserId && currentUserId === profile?.id;

  const displayName =
    profile?.full_name ||
    "MeetOutdoors User";

  const location = [
    profile?.city,
    profile?.country,
  ]
    .filter(Boolean)
    .join(", ");

  const activities = useMemo(
    () =>
      Array.isArray(profile?.activities)
        ? profile.activities
        : [],
    [profile?.activities]
  );

  const visitedPlaces = useMemo(() => {
    const unique = new Map();

    checkins.forEach((checkin) => {
      const place = checkin.places;

      if (
        place?.id &&
        !unique.has(place.id)
      ) {
        unique.set(place.id, {
          ...place,
          latest_visit:
            checkin.visited_at ||
            checkin.created_at,
        });
      }
    });

    return Array.from(unique.values());
  }, [checkins]);



  const level = useMemo(
    () => getLevel(visitedPlaces.length),
    [visitedPlaces.length]
  );



  const mapPlaces = useMemo(
    () =>
      visitedPlaces.filter(
        (place) =>
          place.latitude != null && place.longitude != null &&
          Number.isFinite(
            Number(place.latitude)
          ) &&
          Number.isFinite(
            Number(place.longitude)
          )
      ),
    [visitedPlaces]
  );

  const mapCenter = useMemo(() => {
    if (mapPlaces.length === 0) {
      return SERBIA_CENTER;
    }

    return [
      Number(mapPlaces[0].latitude),
      Number(mapPlaces[0].longitude),
    ];
  }, [mapPlaces]);

  const recentCheckins = checkins;



  if (loading) return <LoadingState text={tr("Učitavanje profila…","Loading profile…","Profil wird geladen…")} />;
  if (!profile) return <main className="moPassportV3 moPassState"><div className="moPassStateCard"><Icon name="alert" size={28}/><h1>{tr("Profil nije dostupan","Profile unavailable","Profil nicht verfügbar")}</h1><p>{error || tr("Profil nije pronađen.","Profile not found.","Profil nicht gefunden.")}</p><button className="moPassPrimary" onClick={loadProfile}>{tr("Pokušaj ponovo","Try again","Erneut versuchen")}</button><Link to="/">{tr("Početna","Home","Startseite")}</Link></div></main>;

  const tabs = [
    ["overview","user",tr("Pregled","Overview","Übersicht")],
    ["map","mapPin",tr("Mapa","Map","Karte")],
    ["gallery","camera",tr("Fotografije","Photos","Fotos")],
    ["saved","heart",tr("Sačuvano","Saved","Gespeichert")],
    ["visits","route",tr("Posete","Visits","Besuche")]
  ];
  const stats = [
    ["map","mapPin",visitedPlaces.length,tr("Mesta","Places","Orte")],
    ["visits","verified",checkins.length,tr("GPS posete","GPS visits","GPS-Besuche")],
    ["gallery","camera",photos.length,tr("Fotografije","Photos","Fotos")],
    ["saved","heart",savedPlaces.length,tr("Sačuvano","Saved","Gespeichert")]
  ];
  const dateLabel = value => value ? new Intl.DateTimeFormat(language==="en"?"en-GB":language==="de"?"de-DE":"sr-Latn-RS",{day:"numeric",month:"short",year:"numeric"}).format(new Date(value)) : "";
  const empty = (icon, title, description) => <div className="moPassEmpty"><span className="moPassEmptyIcon"><Icon name={icon} size={24}/></span><strong>{title}</strong><p>{description}</p>{isOwnProfile && <Link to="/explore" className="moPassPrimary">{tr("Istraži mapu","Explore map","Karte entdecken")} <Icon name="arrowRight" size={16}/></Link>}</div>;
  const mapPanel = (full) => <section className="moPassPanel">
    <header className="moPassPanelHead"><div><h2>{tr("Mapa avantura","Adventure map","Abenteuerkarte")}</h2><p>{tr("Javne GPS potvrđene posete","Public GPS-verified visits","Öffentliche GPS-bestätigte Besuche")}</p></div>{!full && <button type="button" className="moPassTextButton" onClick={()=>setTab("map")}>{tr("Otvori","Open","Öffnen")} <Icon name="arrowRight" size={15}/></button>}</header>
    <div className={full?"moPassMap moPassMapFull":"moPassMap"}>
      <MapContainer center={mapCenter} zoom={mapPlaces.length?7:6} scrollWheelZoom={false} className="moPassLeaflet">
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <FitPassportMap places={mapPlaces}/>
        {mapPlaces.map(place => <Marker key={place.id} position={[Number(place.latitude),Number(place.longitude)]} icon={makePassportMarker(place)} eventHandlers={{click:()=>navigate("/explore/"+encodeURIComponent(place.id))}}/>)}
      </MapContainer>
    </div>
    {!mapPlaces.length && <div className="moPassMapNote"><Icon name="mapPin" size={17}/><span>{tr("Još nema javnih potvrđenih poseta.","No public verified visits yet.","Noch keine öffentlichen bestätigten Besuche.")}</span>{isOwnProfile && <Link to="/explore">{tr("Istraži","Explore","Entdecken")}</Link>}</div>}
  </section>;
  const visitRows = items => <div className="moPassVisits">{items.map(item=><Link key={item.id} to={"/explore/"+item.place_id} className="moPassVisit">
    <img {...responsivePhoto(item.places?.cover_url || FALLBACK_COVER,[160,320,480],"160px")} alt="" loading="lazy"/>
    <div><strong>{item.places?.name || tr("Mesto","Place","Ort")}</strong><small>{[item.places?.locality,item.places?.region].filter(Boolean).join(" · ")}</small><small>{dateLabel(item.visited_at||item.created_at)}</small></div><Icon name="arrowRight" size={17}/></Link>)}</div>;

  return <main className="moPassportV3">
    <div className="moPassShell">
      <header className="moPassHeader">
        <div className="moPassCover"><img src={profile.cover_url || FALLBACK_COVER} alt=""/><span className="moPassCoverLabel"><Icon name="compass" size={16}/> MEETOUTDOORS</span></div>
        <div className="moPassIdentity">
          <img className="moPassAvatar" src={profile.avatar_url || FALLBACK_AVATAR} alt={displayName}/>
          <div className="moPassName"><h1>{displayName}</h1><p>@{profile.username}</p>{location && <p className="moPassLocation"><Icon name="mapPin" size={14}/>{location}</p>}</div>
          <span className="moPassLevel"><Icon name="trophy" size={15}/>{levelNames[level.name]?.[li] || level.name}</span>
        </div>
        {isOwnProfile && <Link className="moPassEdit" to="/edit-profile"><Icon name="edit" size={17}/>{tr("Izmeni profil","Edit profile","Profil bearbeiten")}</Link>}
        <div className="moPassStats">{stats.map(([key,icon,value,label])=><button type="button" key={key} onClick={()=>setTab(key)}><Icon name={icon} size={18}/><strong>{formatNumber(value)}</strong><span>{label}</span></button>)}</div>
      </header>
      <nav className="moPassTabs" aria-label={tr("Sadržaj profila","Profile sections","Profilbereiche")}>
        {tabs.map(([key,icon,label])=><button key={key} type="button" aria-pressed={tab===key} className={tab===key?"active":""} onClick={()=>setTab(key)}><Icon name={icon} size={19}/><span>{label}</span></button>)}
      </nav>
      <div className="moPassBody" key={tab}>
      {tab==="overview" && <div className="moPassOverview">
        <section className="moPassPanel moPassAbout">
          <header className="moPassPanelHead"><h2>{tr("O meni","About","Über mich")}</h2></header>
          <p className="moPassBio">{profile.bio || tr("Biografija još nije dodata.","No bio yet.","Noch keine Biografie.")}</p>
          <h3>{tr("Omiljene aktivnosti","Favorite activities","Lieblingsaktivitäten")}</h3>
          {activities.length ? <div className="moPassChips">{activities.map(activity=><span key={activity}>{activityNames[String(activity).toLowerCase()]?.[li] || activity}</span>)}</div> : <p className="moPassMuted">{tr("Aktivnosti još nisu dodate.","No activities yet.","Noch keine Aktivitäten.")}</p>}
        </section>
        {mapPanel(false)}
        {recentCheckins.length>0 && <section className="moPassPanel moPassRecent"><header className="moPassPanelHead"><h2>{tr("Poslednje posete","Recent visits","Letzte Besuche")}</h2><button type="button" className="moPassTextButton" onClick={()=>setTab("visits")}>{tr("Sve","All","Alle")} <Icon name="arrowRight" size={15}/></button></header>{visitRows(recentCheckins.slice(0,3))}</section>}
      </div>}
      {tab==="map" && mapPanel(true)}
      {tab==="gallery" && <section className="moPassPanel"><header className="moPassPanelHead"><h2>{tr("Fotografije","Photos","Fotos")}</h2><span className="moPassCount">{photos.length}</span></header>
        {photos.length ? <div className="moPassGallery">{photos.map(photo=><Link key={photo.id} to={"/explore/"+photo.place_id} aria-label={photo.places?.name || tr("Fotografija mesta","Place photo","Ortsfoto")}><img decoding="async" {...responsivePhoto(photo.image_url)} alt={photo.caption || photo.places?.name || ""} loading="lazy"/><span>{photo.places?.name}</span></Link>)}</div> : empty("camera",tr("Još nema fotografija","No photos yet","Noch keine Fotos"),tr("Fotografije sa Explore mesta pojaviće se ovde.","Photos from Explore places will appear here.","Fotos von Explore-Orten erscheinen hier."))}
      </section>}
      {tab==="saved" && <section className="moPassPanel"><header className="moPassPanelHead"><h2>{tr("Sačuvana mesta","Saved places","Gespeicherte Orte")}</h2><span className="moPassCount">{savedPlaces.length}</span></header>
        {savedPlaces.length ? <div className="moPassSaved">{savedPlaces.map(item=><Link key={item.id} to={"/explore/"+item.place_id}><img {...responsivePhoto(item.places?.cover_url || FALLBACK_COVER,[160,320,480],"160px")} alt="" loading="lazy"/><div><strong>{item.places?.name}</strong><small>{[item.places?.locality,item.places?.region].filter(Boolean).join(" · ")}</small></div></Link>)}</div> : empty("heart",tr("Nema sačuvanih mesta","No saved places","Keine gespeicherten Orte"),tr("Sačuvana javno dostupna mesta biće prikazana ovde.","Publicly visible saved places will appear here.","Öffentlich sichtbare gespeicherte Orte erscheinen hier."))}
      </section>}
      {tab==="visits" && <section className="moPassPanel"><header className="moPassPanelHead"><div><h2>{tr("Posete","Visits","Besuche")}</h2><p>{tr("GPS potvrđene javne posete","GPS-verified public visits","GPS-bestätigte öffentliche Besuche")}</p></div><span className="moPassCount">{checkins.length}</span></header>{recentCheckins.length ? visitRows(recentCheckins) : empty("route",tr("Još nema poseta","No visits yet","Noch keine Besuche"),tr("Javne GPS potvrđene posete pojaviće se ovde.","Public GPS-verified visits will appear here.","Öffentliche GPS-bestätigte Besuche erscheinen hier."))}</section>}
      </div>
    </div>
  </main>;
}
