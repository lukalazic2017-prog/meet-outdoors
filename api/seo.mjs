import { readFile } from "node:fs/promises";

const SITE_URL = "https://www.meetoutdoors.app";
const SUPABASE_URL = "https://gvdhpruhnwzsnrjeekmd.supabase.co";

/*
  Kopiraj OVDE isti Supabase ANON key koji već koristiš u src/supabaseClient.js.
  Ovo NE menja Supabase podešavanja, bazu, auth niti RLS.
  Nemoj koristiti service_role key.
*/
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd2ZGhwcnVobnd6c25yamVla21kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ4MDM3MjQsImV4cCI6MjA4MDM3OTcyNH0.-YeJcjryZ85aECWfY6Qb8DOPa6k2PdqJe4H6ujbiRJ8";

function esc(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function jsonLd(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function plain(value = "", max = 180) {
  return String(value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function absoluteImage(value) {
  if (!value) return `${SITE_URL}/og-image.jpg`;
  if (/^https?:\/\//i.test(value)) return value;
  return `${SITE_URL}${value.startsWith("/") ? "" : "/"}${value}`;
}

async function supabaseRows(table, params) {
  if (
    !SUPABASE_ANON_KEY ||
    SUPABASE_ANON_KEY === "PASTE_EXISTING_SUPABASE_ANON_KEY_HERE"
  ) {
    throw new Error(
      "SEO renderer: ubaci postojeći Supabase anon key u api/seo.mjs."
    );
  }

  const search = new URLSearchParams(params);
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${table}?${search.toString()}`,
    {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      `Supabase ${table}: ${response.status} ${await response.text()}`
    );
  }

  return response.json();
}

function profileUrl(username) {
  return `${SITE_URL}/h/${encodeURIComponent(username)}`;
}

async function loadPlace(slug) {
  const rows = await supabaseRows("places", {
    select:
      "id,name,slug,short_description,description,country_code,country_name,region,municipality,locality,latitude,longitude,location_precision,difficulty,cover_url,is_active,moderation_status",
    slug: `eq.${slug}`,
    is_active: "eq.true",
    moderation_status: "eq.approved",
    limit: "1",
  });

  const p = rows[0];
  if (!p) return null;

  const canonical = `${SITE_URL}/mesta/${encodeURIComponent(p.slug)}`;
  const description =
    plain(p.short_description || p.description, 155) ||
    `Istraži ${p.name} na MeetOutdoors. Pogledaj lokaciju, pristup, fotografije i informacije za posetu.`;

  const address = {
    "@type": "PostalAddress",
    addressLocality: p.locality || p.municipality || undefined,
    addressRegion: p.region || undefined,
    addressCountry: p.country_code || p.country_name || "RS",
  };

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "TouristAttraction",
    name: p.name,
    description: p.short_description || p.description || undefined,
    image: p.cover_url || undefined,
    url: canonical,
    address,
    geo:
      p.location_precision === "exact" && p.latitude && p.longitude
        ? {
            "@type": "GeoCoordinates",
            latitude: Number(p.latitude),
            longitude: Number(p.longitude),
          }
        : undefined,
  };

  const location = [p.locality || p.municipality, p.region, p.country_name]
    .filter(Boolean)
    .join(", ");

  return {
    title: `${p.name}${p.region ? ` – ${p.region}` : ""} | MeetOutdoors`,
    description,
    canonical,
    image: absoluteImage(p.cover_url),
    type: "article",
    structuredData,
    body: `
      <article>
        <p class="seo-kicker">MeetOutdoors mesto</p>
        <h1>${esc(p.name)}</h1>
        ${location ? `<p>${esc(location)}</p>` : ""}
        ${p.difficulty ? `<p>Težina: ${esc(p.difficulty)}</p>` : ""}
        ${p.short_description || p.description ? `<p>${esc(plain(p.short_description || p.description, 650))}</p>` : ""}
        <p><a href="${esc(canonical)}">Pogledaj mesto na MeetOutdoors</a></p>
      </article>`,
  };
}

async function loadPackage(slug) {
  const rows = await supabaseRows("packages", {
    select:
      "id,host_id,title,slug,description,activity,city,country,location,location_text,price,currency,cover_url,image_url,duration,capacity,start_date,end_date,is_active",
    slug: `eq.${slug}`,
    is_active: "eq.true",
    limit: "1",
  });

  const p = rows[0];
  if (!p) return null;

  let host = null;
  if (p.host_id) {
    const hostRows = await supabaseRows("profiles", {
      select: "username,full_name,is_verified",
      id: `eq.${p.host_id}`,
      role: "eq.host",
      limit: "1",
    });
    host = hostRows[0] || null;
  }

  const canonical = `${SITE_URL}/paketi/${encodeURIComponent(p.slug)}`;
  const location = [p.location || p.location_text || p.city, p.country]
    .filter(Boolean)
    .join(", ");
  const description =
    plain(p.description, 155) ||
    `Rezerviši ${p.title} na MeetOutdoors. Pogledaj cenu, termin, lokaciju i detalje outdoor avanture.`;

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title,
    description: p.description || undefined,
    image: p.cover_url || p.image_url || undefined,
    category: p.activity || "Outdoor adventure",
    url: canonical,
    brand: { "@type": "Brand", name: "MeetOutdoors" },
    offers: {
      "@type": "Offer",
      url: canonical,
      price: Number(p.price || 0),
      priceCurrency: p.currency || "EUR",
      availability: "https://schema.org/InStock",
      seller: host
        ? {
            "@type": "Organization",
            name: host.full_name || host.username,
            url: host.username ? profileUrl(host.username) : undefined,
          }
        : undefined,
    },
  };

  return {
    title: `${p.title}${location ? ` – ${location}` : ""} | MeetOutdoors`,
    description,
    canonical,
    image: absoluteImage(p.cover_url || p.image_url),
    type: "product",
    structuredData,
    body: `
      <article>
        <p class="seo-kicker">MeetOutdoors paket</p>
        <h1>${esc(p.title)}</h1>
        ${location ? `<p>${esc(location)}</p>` : ""}
        <p><strong>${esc(p.currency || "EUR")} ${esc(p.price || 0)}</strong>${p.duration ? ` · ${esc(p.duration)}` : ""}</p>
        ${host ? `<p>Organizator: <a href="/h/${esc(host.username)}">${esc(host.full_name || host.username)}</a></p>` : ""}
        ${p.description ? `<p>${esc(plain(p.description, 750))}</p>` : ""}
        <p><a href="${esc(canonical)}">Pogledaj i rezerviši paket</a></p>
      </article>`,
  };
}

async function loadEvent(id) {
  const rows = await supabaseRows("events", {
    select:
      "id,host_id,title,description,location,country,cover_url,price,capacity,start_date,end_date,is_active",
    id: `eq.${id}`,
    is_active: "eq.true",
    limit: "1",
  });

  const e = rows[0];
  if (!e) return null;

  let host = null;
  if (e.host_id) {
    const hostRows = await supabaseRows("profiles", {
      select: "username,full_name",
      id: `eq.${e.host_id}`,
      role: "eq.host",
      limit: "1",
    });
    host = hostRows[0] || null;
  }

  const canonical = `${SITE_URL}/event/${encodeURIComponent(e.id)}`;
  const location = [e.location, e.country].filter(Boolean).join(", ");
  const description =
    plain(e.description, 155) ||
    `Pridruži se događaju ${e.title} na MeetOutdoors. Pogledaj datum, lokaciju, organizatora i detalje prijave.`;

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.title,
    description: e.description || undefined,
    image: e.cover_url ? [e.cover_url] : undefined,
    startDate: e.start_date || undefined,
    endDate: e.end_date || undefined,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: e.location || e.title,
      address: {
        "@type": "PostalAddress",
        addressLocality: e.location || undefined,
        addressCountry: e.country || "Serbia",
      },
    },
    organizer: host
      ? {
          "@type": "Organization",
          name: host.full_name || host.username,
          url: host.username ? profileUrl(host.username) : undefined,
        }
      : undefined,
    offers: {
      "@type": "Offer",
      url: canonical,
      price: Number(e.price || 0),
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
    },
    url: canonical,
  };

  return {
    title: `${e.title}${location ? ` – ${location}` : ""} | MeetOutdoors`,
    description,
    canonical,
    image: absoluteImage(e.cover_url),
    type: "article",
    structuredData,
    body: `
      <article>
        <p class="seo-kicker">MeetOutdoors događaj</p>
        <h1>${esc(e.title)}</h1>
        ${location ? `<p>${esc(location)}</p>` : ""}
        ${e.start_date ? `<p>Početak: ${esc(new Date(e.start_date).toLocaleString("sr-Latn-RS"))}</p>` : ""}
        ${e.description ? `<p>${esc(plain(e.description, 750))}</p>` : ""}
        <p><a href="${esc(canonical)}">Pogledaj događaj</a></p>
      </article>`,
  };
}

async function loadHost(username) {
  const rows = await supabaseRows("profiles", {
    select:
      "id,username,full_name,city,country,avatar_url,cover_url,bio,instagram_url,website_url,activities,is_verified,role",
    username: `eq.${username}`,
    role: "eq.host",
    limit: "1",
  });

  const h = rows[0];
  if (!h) return null;

  const displayName = h.full_name || h.username || "Outdoor Host";
  const canonical = profileUrl(h.username);
  const location = [h.city, h.country].filter(Boolean).join(", ");
  const description =
    plain(h.bio, 155) ||
    `${displayName} je outdoor domaćin na MeetOutdoors. Pogledaj događaje, ture, pakete, aktivnosti, lokacije i utiske učesnika.`;

  const sameAs = [h.instagram_url, h.website_url]
    .filter(Boolean)
    .map((value) =>
      /^https?:\/\//i.test(value) ? value : `https://${value}`
    );

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: canonical,
    mainEntity: {
      "@type": "Person",
      name: displayName,
      alternateName: h.username ? `@${h.username}` : undefined,
      description: h.bio || undefined,
      image: h.avatar_url || h.cover_url || undefined,
      url: canonical,
      homeLocation: location
        ? { "@type": "Place", name: location }
        : undefined,
      knowsAbout:
        Array.isArray(h.activities) && h.activities.length
          ? h.activities
          : undefined,
      sameAs: sameAs.length ? sameAs : undefined,
    },
  };

  return {
    title: `${displayName}${h.city ? ` – ${h.city}` : ""} | MeetOutdoors`,
    description,
    canonical,
    image: absoluteImage(h.cover_url || h.avatar_url),
    type: "profile",
    structuredData,
    body: `
      <article>
        <p class="seo-kicker">${h.is_verified ? "Verifikovani MeetOutdoors domaćin" : "MeetOutdoors domaćin"}</p>
        <h1>${esc(displayName)}</h1>
        ${location ? `<p>${esc(location)}</p>` : ""}
        ${Array.isArray(h.activities) && h.activities.length ? `<p>Aktivnosti: ${esc(h.activities.join(", "))}</p>` : ""}
        ${h.bio ? `<p>${esc(plain(h.bio, 750))}</p>` : ""}
        <p><a href="${esc(canonical)}">Pogledaj profil domaćina</a></p>
      </article>`,
  };
}

async function loadDestination(destination) {
  if (!destination.trim() || destination.length > 200) return null;
  const encoded = encodeURIComponent(destination);
  const canonical = `${SITE_URL}/events/destinacije/${encoded}`;
  const heading = `${destination} — ture, vodiči i domaćini`;
  const description = "Pogledaj lokalne ture, pronađi domaćina koji tamo organizuje aktivnosti ili objavi potražnju za svoj termin.";
  const today = new Date().toISOString().slice(0, 10);

  let tours = [];
  let hosts = [];
  let toursAvailable = true;
  let hostsAvailable = true;

  try {
    tours = await supabaseRows("events", {
      select: "id,title,location,start_date,host_id",
      location: `eq.${destination}`,
      is_active: "eq.true",
      or: `(end_date.gte.${today},and(end_date.is.null,or(start_date.is.null,start_date.gte.${today})))`,
      order: "start_date.asc.nullslast,id.asc",
      limit: "12",
    });
  } catch {
    toursAvailable = false;
  }

  try {
    const quotedDestination = JSON.stringify(destination);
    const organizerIds = [...new Set(tours.map((tour) => tour.host_id).filter(Boolean))];
    hosts = await supabaseRows("profiles", {
      select: "username,full_name",
      role: "eq.host",
      username: "not.is.null",
      ...(organizerIds.length
        ? { or: `(city.eq.${quotedDestination},id.in.(${organizerIds.join(",")}))` }
        : { city: `eq.${destination}` }),
      order: "username.asc",
      limit: "12",
    });
  } catch {
    hostsAvailable = false;
  }

  if (toursAvailable && hostsAvailable && !tours.length && !hosts.length) return null;

  return {
    title: `${heading} | MeetOutdoors`,
    description,
    canonical,
    image: `${SITE_URL}/og-banner.png`,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: heading,
      description,
      url: canonical,
    },
    body: `<main>
      <h1>${esc(heading)}</h1>
      <p>${description}</p>
      <h2>Lokalne ture</h2>
      ${tours.length
        ? `<ul>${tours.map((tour) => `<li><a href="/event/${encodeURIComponent(tour.id)}">${esc(tour.title)}</a> · ${esc(tour.location)} · ${esc(tour.start_date || "Termin po dogovoru")}</li>`).join("")}</ul>`
        : `<p>${toursAvailable ? "Trenutno nema objavljenih tura za ovu lokaciju." : "Ture trenutno nisu dostupne za prikaz."}</p>`}
      <h2>Domaćini</h2>
      ${hosts.length
        ? `<ul>${hosts.map((host) => `<li><a href="${profileUrl(host.username)}">${esc(host.full_name || host.username)}</a></li>`).join("")}</ul>`
        : `<p>${hostsAvailable && toursAvailable ? "Trenutno nema prikazanih domaćina za ovu lokaciju." : "Lista domaćina trenutno nije dostupna u celosti."}</p>`}
      <p><a href="/hosts?destination=${encoded}">Pronađi domaćina</a></p>
      <h2>Tražiš drugi termin ili turu za svoju grupu?</h2>
      <p>Navedi termin, broj ljudi i šta želite da radite. Domaćini mogu da ti pošalju ponudu.</p>
      <p><a href="/create-request?location=${encoded}">Objavi potražnju</a></p>
      <p><a href="/events">Sve avanture</a></p>
    </main>`,
  };
}

async function listDestinationNames() {
  const today = new Date().toISOString().slice(0, 10);
  const sources = [
    ["events", "location", {
      is_active: "eq.true",
      or: `(end_date.gte.${today},and(end_date.is.null,or(start_date.is.null,start_date.gte.${today})))`,
    }],
    ["profiles", "city", { role: "eq.host", username: "not.is.null" }],
  ];
  const lists = await Promise.all(sources.map(async ([table, field, filters]) => {
    const values = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const rows = await supabaseRows(table, {
        ...filters,
        select: field,
        [field]: "not.is.null",
        order: `${field}.asc,id.asc`,
        limit: String(pageSize),
        offset: String(offset),
      });
      values.push(...rows.map((row) => row[field]).filter((name) => name && name === name.trim()));
      if (rows.length < pageSize) return values;
    }
  }));
  return [...new Set(lists.flat())].sort((a, b) => a.localeCompare(b, "sr"));
}

async function loadDestinations() {
  const names = await listDestinationNames();
  const canonical = `${SITE_URL}/destinacije`;
  const description = "Pronađi avanture, vodiče i domaćine po destinacijama na MeetOutdoorsu.";
  return {
    title: "Destinacije | MeetOutdoors",
    canonical,
    description,
    image: `${SITE_URL}/og-banner.png`,
    structuredData: { "@context": "https://schema.org", "@type": "CollectionPage", url: canonical },
    body: `<main><h1>Destinacije</h1><p>${description}</p>
      <ul>${names.map((name) => `<li><a href="/events/destinacije/${encodeURIComponent(name)}">${esc(name)}</a></li>`).join("")}</ul>
      <p><a href="/events">Sve avanture</a></p></main>`,
  };
}

// Minimal public metadata for social link previews; all reads use the anonymous RLS role.
async function loadSharePreview(type, value) {
  if (!value || value.length > 200) return null;
  const kind = type.slice(6);
  const config = {
    host: {table:"profiles",path:"h",label:"Domaćin",select:"username,full_name,city,country,cover_url,avatar_url,bio"},
    event: {table:"events",path:"event",label:"Avantura",select:"id,title,description,location,country,cover_url"},
    accommodation: {table:"host_accommodations",path:"accommodation",label:"Smeštaj",select:"id,title,description,location,cover_url"},
    service: {table:"host_offers",path:"service",label:"Usluga",select:"id,title,description,location,cover_url"},
    rental: {table:"host_offers",path:"rental",label:"Iznajmljivanje",select:"id,title,description,location,cover_url"}
  }[kind];
  if (!config) return null;
  const filters = kind === "host" ? {username:"eq."+value,role:"eq.host"} : {id:"eq."+value,is_active:"eq.true"};
  if (kind === "service" || kind === "rental") filters.offer_type="eq."+kind;
  const [row] = await supabaseRows(config.table,{...filters,select:config.select,limit:"1"});
  if (!row) return null;
  const name = row.title || row.full_name || row.username || config.label;
  const location = [row.location || row.city,row.country].filter(Boolean).join(", ");
  const canonical = SITE_URL+"/"+config.path+"/"+encodeURIComponent(row.username || row.id);
  const description = plain([config.label,location,row.description || row.bio].filter(Boolean).join(" · "),155);
  return {
    title: name+" | MeetOutdoors", description, canonical,
    image: absoluteImage(row.cover_url || row.avatar_url || "/og-banner.png"),
    type: kind === "host" ? "profile" : "website",
    structuredData: {"@context":"https://schema.org","@type":"WebPage",name,url:canonical,description},
    body: "<main><h1>"+esc(name)+"</h1><p>"+esc(description)+"</p></main>"
  };
}

function loadAbout() {
  const canonical = SITE_URL + "/about";
  const title = "O nama i osnivaču Luki Laziću | MeetOutdoors";
  const description = "Luka Lazić je osnivač i CEO platforme MeetOutdoors, koja povezuje ljubitelje prirode i lokalne domaćine u Srbiji.";
  const founderId = canonical + "#mo-founder-name";
  const organizationId = SITE_URL + "/#organization";
  const founderImage = SITE_URL + "/founder-luka.webp";
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "AboutPage",
        "@id": canonical + "#webpage",
        name: title,
        url: canonical,
        inLanguage: "sr",
        description,
        mainEntity: { "@id": organizationId },
        about: [{ "@id": organizationId }, { "@id": founderId }]
      },
      {
        "@type": "Organization",
        "@id": organizationId,
        name: "MeetOutdoors",
        url: SITE_URL + "/",
        description: "Platforma za otkrivanje prirode, lokalnih domaćina i autentičnih outdoor iskustava.",
        founder: { "@id": founderId }
      },
      {
        "@type": "Person",
        "@id": founderId,
        name: "Luka Lazić",
        jobTitle: "Osnivač i CEO / Founder & CEO",
        image: founderImage,
        url: founderId,
        worksFor: { "@id": organizationId }
      }
    ]
  };
  return {
    title, description, canonical, image: SITE_URL + "/og-banner.png", type: "website", structuredData,
    body: `<main><h1>Priroda nas povezuje. Mi povezujemo ljude koji žele da je dožive.</h1>
      <p>MeetOutdoors je platforma za otkrivanje prirode, pronalaženje lokalnih domaćina i planiranje autentičnih outdoor iskustava — od prve ideje do rezervacije.</p>
      <h2>Naša priča</h2><p>MeetOutdoors je nastao iz potrebe da ljudima olakša pronalaženje pravih iskustava u prirodi.</p>
      <h2>Naša misija</h2><p>Da istraživanje prirode učinimo jednostavnijim i povežemo ljude sa onima koji najbolje poznaju svoj kraj.</p>
      <h2>Naša vizija</h2><p>Da iz Srbije izgradimo prepoznatljivu regionalnu outdoor zajednicu.</p>
      <section aria-labelledby="mo-founder-name"><h2 id="mo-founder-name">Luka Lazić</h2><p>Osnivač i CEO platforme MeetOutdoors.</p>
      <img src="${esc(founderImage)}" alt="Luka Lazić, osnivač MeetOutdoorsa" width="800" height="1000" loading="lazy" style="width:100%;max-width:320px;height:auto">
      <h3>Tehnologija koja nas vraća prirodi.</h3><p>MeetOutdoors je nastao iz ljubavi prema prirodi i želje da ljudima olakšamo put do autentičnih iskustava. Naš cilj je da tehnologija ne udaljava ljude od prirode, već da ih prirodi približava.</p></section>
      <p><a href="/events">Avanture</a> · <a href="/stays">Smeštaj</a> · <a href="/hosts">Domaćini</a> · <a href="/explore">Explore mapa</a> · <a href="/marketplace">Marketplace</a></p><p>Kontakt: <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a></p></main>`
  };
}

async function loadSeoData(type, value) {
  if (type === "about") return loadAbout();
  if (type && type.startsWith("share-")) return loadSharePreview(type, value);
  if (type === "destination" && value) return loadDestination(value);
  if (type === "destinations") return loadDestinations();
  if (type === "place") return loadPlace(value);
  if (type === "package") return loadPackage(value);
  if (type === "event") return loadEvent(value);
  if (type === "host") return loadHost(value);
  return null;
}

function replaceOrInsert(html, regex, replacement) {
  if (regex.test(html)) return html.replace(regex, () => replacement);
  return html.replace("</head>", () => `${replacement}\n</head>`);
}

function injectSeo(indexHtml, seo) {
  let html = indexHtml;

  html = replaceOrInsert(
    html,
    /<title>[\s\S]*?<\/title>/i,
    `<title>${esc(seo.title)}</title>`
  );

  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>\s*/gi, "");
  html = html.replace(/<meta[^>]+name=["']description["'][^>]*>\s*/gi, "");
  html = html.replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>\s*/gi, "");
  html = html.replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>\s*/gi, "");
  html = html.replace(
    /<script[^>]+id=["']meetoutdoors-server-structured-data["'][^>]*>[\s\S]*?<\/script>\s*/gi,
    ""
  );

  const head = `
    <meta name="description" content="${esc(seo.description)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="canonical" href="${esc(seo.canonical)}">
    <meta property="og:title" content="${esc(seo.title)}">
    <meta property="og:description" content="${esc(seo.description)}">
    <meta property="og:url" content="${esc(seo.canonical)}">
    <meta property="og:type" content="${esc(seo.type || "website")}">
    <meta property="og:site_name" content="MeetOutdoors">
    <meta property="og:image" content="${esc(seo.image)}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(seo.title)}">
    <meta name="twitter:description" content="${esc(seo.description)}">
    <meta name="twitter:image" content="${esc(seo.image)}">
    <script id="meetoutdoors-server-structured-data" type="application/ld+json">${jsonLd(seo.structuredData)}</script>`;

  html = html.replace("</head>", () => `${head}\n</head>`);

  const ssr = `
    <div id="meetoutdoors-seo-prerender" style="max-width:1100px;margin:0 auto;padding:120px 24px 48px;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#203229">
      ${seo.body}
    </div>`;

  if (/<div\s+id=["']root["']\s*>\s*<\/div>/i.test(html)) {
    html = html.replace(
      /<div\s+id=["']root["']\s*>\s*<\/div>/i,
      () => `<div id="root">${ssr}</div>`
    );
  }

  return html;
}

function getIndexHtml() {
  return readFile(new URL("../build/index.html", import.meta.url), "utf8");
}

export async function GET(request) {
  const url = new URL(request.url);
  const type = url.searchParams.get("type");

  if (type === "destination-sitemap") {
    try {
      const names = await listDestinationNames();
      const entries = names.map((name) =>
        `<url><loc>${esc(`${SITE_URL}/events/destinacije/${encodeURIComponent(name)}`)}</loc></url>`
      );
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`,
        { headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=0, s-maxage=300",
        } }
      );
    } catch {
      return new Response("Sitemap temporarily unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }
  }
  const value =
    url.searchParams.get("slug") ||
    url.searchParams.get("id") ||
    url.searchParams.get("username");

  try {
    const [indexHtml, seo] = await Promise.all([
      getIndexHtml(),
      loadSeoData(type, value),
    ]);

    if (!seo) {
      return new Response(indexHtml, {
        status: type?.startsWith("share-") ? 200 : 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=0, s-maxage=60",
        },
      });
    }

    const renderedHtml = injectSeo(indexHtml, seo);
    const responseHtml = type === "destinations"
      ? renderedHtml.replace(/<script[^>]*src=[^>]+><\/script>/gi, "")
      : renderedHtml;
    return new Response(responseHtml, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control":
          type?.startsWith("share-") ? "public, max-age=0, s-maxage=60" : "public, max-age=0, s-maxage=300, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("MeetOutdoors SEO renderer:", error);

    try {
      const indexHtml = await getIndexHtml();
      return new Response(indexHtml, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-MeetOutdoors-SEO": "fallback",
        },
      });
    } catch {
      return new Response("SEO renderer error", { status: 500 });
    }
  }
}
