import { readFile } from "node:fs/promises";

import { SITE_URL, ROUTE_META, INDEX_PATHS } from "../src/seo/routeMetadata.mjs";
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
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function absoluteImage(value) {
  if (!value) return `${SITE_URL}/og-banner.png`;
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
      signal: AbortSignal.timeout(6000),
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(
      `Supabase ${table}: ${response.status}`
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

async function loadDestination(destination) {
  if (!destination.trim() || destination.length > 200) return null;
  const encoded = encodeURIComponent(destination);
  const canonical = `${SITE_URL}/events/destinacije/${encoded}`;
  const heading = `${destination} — ture, vodiči i domaćini`;
  const description = "Pogledaj lokalne ture, pronađi domaćina koji tamo organizuje aktivnosti ili objavi potražnju za svoj termin.";
  let tours = [];
  let hosts = [];
  let toursAvailable = true;
  let hostsAvailable = true;

  try {
    tours = await supabaseRows("events", {
      select: CATALOGUES.events.select,
      location: `eq.${destination}`,
      is_active: "eq.true",
      status: "eq.active",
      order: "start_date.asc.nullslast,id.asc",
      limit: "60",
    });
    tours=tours.filter(currentEvent).slice(0,12);
  } catch {
    toursAvailable = false;
  }

  try {
    const quotedDestination = JSON.stringify(destination);
    const organizerIds = [...new Set(tours.map((tour) => tour.host_id).filter(Boolean))];
    hosts = await supabaseRows("profiles", {
      select: CATALOGUES.hosts.select,
      ...HOST_FILTERS,
      ...(organizerIds.length
        ? { or: `(city.eq.${quotedDestination},id.in.(${organizerIds.join(",")}))` }
        : { city: `eq.${destination}` }),
      order: "username.asc",
      limit: "12",
    });
  } catch {
    hostsAvailable = false;
  }

  if (!toursAvailable || !hostsAvailable) throw new Error("Destination data unavailable");
  hosts = hosts.filter(publicHost);
  if (!tours.length && !hosts.length) return null;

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
  const sources = [
    ["events", "location", {
      is_active: "eq.true",
      status: "eq.active",
      or: `(end_date.gte.${today},and(end_date.is.null,or(start_date.is.null,start_date.gte.${today})))`,
    }],
    ["profiles", "city", HOST_FILTERS],
  ];
  const lists = await Promise.all(sources.map(async ([table, field, filters]) => {
    const values = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const rows = await supabaseRows(table, {
        ...filters,
        select: table==="profiles" ? CATALOGUES.hosts.select : CATALOGUES.events.select,
        [field]: "not.is.null",
        order: `${field}.asc,id.asc`,
        limit: String(pageSize),
        offset: String(offset),
      });
      values.push(...rows.filter(row=>table==="profiles"?publicHost(row):currentEvent(row)).map((row) => row[field]).filter((name) => name && name === name.trim() && name.length<=200));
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

// Only the public anonymous role is used; never include private contact fields.
const HOST_FILTERS = {role:"eq.host",account_status:"eq.active",onboarding_required:"not.is.true",username:"not.is.null"};
const EVENT_FILTERS = {is_active:"eq.true",status:"eq.active"};
const CATALOGUES = {
  events:{table:"events",path:"event",label:"Avanture",select:"id,title,location,host_id,booking_mode,start_date,end_date",filters:EVENT_FILTERS},
  stays:{table:"host_accommodations",path:"accommodation",label:"Smeštaj",select:"id,title,location,host_id",filters:{is_active:"eq.true"}},
  hosts:{table:"profiles",path:"h",label:"Domaćini",select:"id,username,full_name,city,avatar_url,cover_url",filters:HOST_FILTERS},
  offers:{table:"host_offers",path:"",label:"Usluge i iznajmljivanje",select:"id,title,location,host_id,offer_type",filters:{is_active:"eq.true",offer_type:"in.(service,rental)"}},
  places:{table:"places",path:"mesta",label:"Mesta",select:"id,slug,name,locality,region",filters:{is_active:"eq.true",moderation_status:"eq.approved"}},
};
function publicHost(row) {
  const name = row.full_name?.trim();
  return Boolean(row.username?.trim() && name && !["novi domaćin","novi korisnik","outdoor host","host"].includes(name.toLowerCase()) && (row.avatar_url?.trim() || row.cover_url?.trim()));
}
function currentEvent(row) {
  const end = row.booking_mode === "on_request" ? row.end_date : row.end_date || row.start_date;
  return !end || Date.parse(end) > Date.now();
}
function entryPath(config,row) {
  const path = config.path || row.offer_type;
  const key = row.username || row.slug || row.id;
  return "/" + path + "/" + encodeURIComponent(key);
}
function itemList(config,rows) {
  return rows.length ? "<ul>"+rows.map(row=>"<li><a href=\""+esc(entryPath(config,row))+"\">"+esc(row.title || row.full_name || row.name || row.username)+"</a>"+((row.location || row.city || row.locality || row.region) ? " · "+esc(row.location || row.city || row.locality || row.region) : "")+"</li>").join("")+"</ul>" : "<p>Trenutno nema objavljenih ponuda za prikaz.</p>";
}
async function catalogueRows(key, extra={}, all=false) {
  const config=CATALOGUES[key];
  const rows=[];
  const size=all?500:60;
  for(let offset=0; ; offset+=size) {
    const page=await supabaseRows(config.table,{...config.filters,...extra,select:config.select,order:"id.asc",limit:String(size),offset:String(offset)});
    rows.push(...page);
    if(!all || page.length<size) break;
    if(rows.length>=50000) throw new Error("Sitemap URL limit reached");
  }
  return rows.filter(row=>key==="hosts" ? publicHost(row) : key==="events" ? currentEvent(row) : true);
}
function navigation() {
  return '<nav aria-label="Istraži MeetOutdoors"><p><a href="/events">Avanture i ture</a> · <a href="/stays">Smeštaj</a> · <a href="/hosts">Domaćini i lokalni vodiči</a> · <a href="/destinacije">Destinacije</a> · <a href="/explore">Explore mapa</a> · <a href="/marketplace">Potražnje</a> · <a href="/about">O nama</a></p></nav>';
}
async function loadCatalogue(section) {
  const path=section==="home"?"/":"/"+section;
  const meta=ROUTE_META[path];
  if(!meta) return null;
  const key=section==="explore"?"places":section;
  const config=CATALOGUES[key];
  const rows=config ? (await catalogueRows(key)).slice(0,24) : [];
  const canonical=SITE_URL+path;
  return {
    title:meta.title+" | MeetOutdoors",description:meta.description,canonical,image:SITE_URL+"/og-banner.png",
    structuredData:{"@context":"https://schema.org","@type":config?"CollectionPage":"WebPage",name:meta.title,description:meta.description,url:canonical,
      ...(section==="home"?{mainEntity:{"@type":"Organization",name:"MeetOutdoors",url:canonical,"@id":canonical+"#organization"}}:{}),
      ...(config&&rows.length?{mainEntity:{"@type":"ItemList",itemListElement:rows.map((row,index)=>({"@type":"ListItem",position:index+1,url:SITE_URL+entryPath(config,row)}))}}:{})},
    body:"<main><h1>"+esc(meta.title)+"</h1><p>"+esc(meta.description)+"</p>"+(config?"<h2>"+esc(config.label)+"</h2>"+itemList(config,rows):"")+navigation()+"</main>"
  };
}
async function listPublicUrls() {
  const groups=await Promise.all(Object.keys(CATALOGUES).map(async key=>{
    const config=CATALOGUES[key];
    return (await catalogueRows(key,{},true)).map(row=>SITE_URL+entryPath(config,row));
  }));
  const urls=[...new Set([...INDEX_PATHS.map(path=>SITE_URL+path),...groups.flat()])];
  if(urls.length>50000) throw new Error("Sitemap URL limit reached");
  return urls;
}
async function loadSharePreview(type, value) {
  if (!value || value.length > 200) return null;
  const kind=type.slice(6);
  if(kind!=="host"&&!/^\d+$/.test(value)) return null;
  const configs={
    host:{table:"profiles",path:"h",label:"Domaćin",select:"id,username,full_name,city,country,cover_url,avatar_url,bio,activities",filters:HOST_FILTERS},
    event:{table:"events",path:"event",label:"Avantura",select:"id,host_id,title,description,location,country,cover_url,booking_mode,start_date,end_date",filters:EVENT_FILTERS},
    accommodation:{table:"host_accommodations",path:"accommodation",label:"Smeštaj",select:"id,host_id,title,description,location,cover_url,type,max_guests,price_per_night,price_on_request,currency",filters:{is_active:"eq.true"}},
    service:{table:"host_offers",path:"service",label:"Usluga",select:"id,host_id,title,description,location,cover_url,category,price_from,price_on_request,currency",filters:{is_active:"eq.true",offer_type:"eq.service"}},
    rental:{table:"host_offers",path:"rental",label:"Iznajmljivanje",select:"id,host_id,title,description,location,cover_url,category,price_from,price_on_request,currency",filters:{is_active:"eq.true",offer_type:"eq.rental"}}
  };
  const config=configs[kind];
  if(!config) return null;
  const filters=kind==="host"?{...config.filters,username:"eq."+value}:{...config.filters,id:"eq."+value};
  const [row]=await supabaseRows(config.table,{...filters,select:config.select,limit:"1"});
  if(!row) return null;
  const name=row.title || row.full_name || row.username;
  const location=[row.location || row.city,row.country].filter(Boolean).join(", ");
  const canonical=SITE_URL+entryPath(config,row);
  const description=plain(row.description || row.bio,155) || plain([name,config.label,location,"Pogledaj detalje na MeetOutdoorsu."].filter(Boolean).join(" · "),155);
  let related="";
  if(kind==="host"){
    const keys=["events","stays","offers"];
    const lists=await Promise.all(keys.map(key=>catalogueRows(key,{host_id:"eq."+row.id})));
    related=keys.map((key,i)=>lists[i].length?"<h2>"+esc(CATALOGUES[key].label)+"</h2>"+itemList(CATALOGUES[key],lists[i]):"").join("");
  } else if(row.host_id){
    const [host]=await supabaseRows("profiles",{...HOST_FILTERS,id:"eq."+row.host_id,select:CATALOGUES.hosts.select,limit:"1"});
    if(host&&publicHost(host)) related='<p>Domaćin: <a href="'+esc(entryPath(CATALOGUES.hosts,host))+'">'+esc(host.full_name)+'</a></p>';
  }
  const price=row.price_per_night??row.price_from;
  const priceText=row.price_on_request?"Cena na upit":price!=null&&row.currency?String(price)+" "+row.currency+(kind==="accommodation"?" / noć":""):"";
  return {
    title:name+((kind==="event"&&row.location)||(kind==="host"&&row.city)?" – "+(row.location||row.city):"")+" | MeetOutdoors",
    description,canonical,image:absoluteImage(row.cover_url||row.avatar_url||"/og-banner.png"),
    type:kind==="host"?"profile":kind==="event"?"article":"website",
    noindex:(kind==="event"&&!currentEvent(row))||(kind==="host"&&!publicHost(row)),
    structuredData:{"@context":"https://schema.org","@type":"WebPage",name,url:canonical,description},
    body:"<main><p>"+esc(config.label)+"</p><h1>"+esc(name)+"</h1>"+(location?"<p>"+esc(location)+"</p>":"")+
      "<p>"+esc(plain(row.description||row.bio||description,4000))+"</p>"+
      (row.type||row.category?"<p>"+esc(row.type||row.category)+"</p>":"")+
      (row.max_guests?"<p>Do "+esc(row.max_guests)+" gostiju</p>":"")+
      (priceText?"<p>"+esc(priceText)+"</p>":"")+
      (kind==="event"&&row.booking_mode==="fixed"&&row.start_date?"<p>Termin: "+esc(row.start_date)+"</p>":"")+
      (kind==="host"&&Array.isArray(row.activities)&&row.activities.length?"<p>Aktivnosti: "+esc(row.activities.join(", "))+"</p>":"")+
      related+navigation()+"</main>"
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
  if (type === "place" && value && value.length<=200) return loadPlace(value);
  if (type === "catalogue" && value) return loadCatalogue(value);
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
  html = html.replace(/<meta[^>]+name=["'](?:description|robots)["'][^>]*>\s*/gi, "");
  html = html.replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>\s*/gi, "");
  html = html.replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>\s*/gi, "");
  html = html.replace(
    /<script[^>]+id=["']meetoutdoors-server-structured-data["'][^>]*>[\s\S]*?<\/script>\s*/gi,
    ""
  );

  const head = `
    <meta name="description" content="${esc(seo.description)}">
    <meta name="robots" content="${seo.noindex ? "noindex, follow" : "index, follow, max-image-preview:large"}">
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

  if (type === "destination-sitemap" || type === "sitemap") {
    try {
      const urls = type === "sitemap" ? await listPublicUrls() : (await listDestinationNames()).map(name=>SITE_URL+"/events/destinacije/"+encodeURIComponent(name));
      if(urls.length>50000) throw new Error("Sitemap URL limit reached");
      const entries = urls.map(url=>`<url><loc>${esc(url)}</loc></url>`);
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
    url.searchParams.get("username") || url.searchParams.get("section");

  try {
    const [indexHtml, seo] = await Promise.all([
      getIndexHtml(),
      loadSeoData(type, value),
    ]);

    if (!seo) {
      return new Response(injectSeo(indexHtml,{title:"Stranica nije pronađena | MeetOutdoors",description:"Ova javna stranica nije dostupna.",canonical:SITE_URL+"/",image:SITE_URL+"/og-banner.png",structuredData:null,noindex:true,body:"<main><h1>Stranica nije pronađena</h1>"+navigation()+"</main>"}), {
        status: 404,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, follow",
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
        ...(seo.noindex ? {"X-Robots-Tag":"noindex, follow"} : {}),
        "Cache-Control":
          "public, max-age=0, s-maxage=60",
      },
    });
  } catch (error) {
    console.error("MeetOutdoors SEO renderer:", error);

    try {
      const indexHtml = await getIndexHtml();
      return new Response(indexHtml, {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Retry-After": "120",
          "X-MeetOutdoors-SEO": "fallback",
        },
      });
    } catch {
      return new Response("SEO renderer error", { status: 500 });
    }
  }
}
