import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { SITE_URL, ROUTE_META } from "./routeMetadata.mjs";

const SITE_NAME = "MeetOutdoors";
const DEFAULT_IMAGE = `${SITE_URL}/og-banner.png`;

function setMeta(selector, attributes) {
  let element = document.head.querySelector(selector);

  if (!element) {
    element = document.createElement("meta");
    document.head.appendChild(element);
  }

  Object.entries(attributes).forEach(([key, value]) => {
    element.setAttribute(key, value);
  });
}

function setCanonical(url) {
  let canonical = document.head.querySelector('link[rel="canonical"]');

  if (!canonical) {
    canonical = document.createElement("link");
    canonical.setAttribute("rel", "canonical");
    document.head.appendChild(canonical);
  }

  canonical.setAttribute("href", url);
}

function applySeo({
  title,
  description,
  canonicalPath = window.location.pathname,
  image = DEFAULT_IMAGE,
  type = "website",
  noindex = false,
  structuredData = null,
}) {
    const fullTitle = title
      ? title.endsWith(` | ${SITE_NAME}`) ? title : `${title} | ${SITE_NAME}`
      : "MeetOutdoors | Outdoor avanture, mesta i događaji";

    const canonicalUrl = new URL(canonicalPath, SITE_URL).href;
    const canonicalUnchanged = document.head.querySelector('link[rel="canonical"]')?.href === canonicalUrl;
    const serverScript = document.getElementById("meetoutdoors-server-structured-data");
    if (serverScript && (!canonicalUnchanged || structuredData || noindex)) serverScript.remove();
    let imageUrl=DEFAULT_IMAGE;
    try { const candidate=new URL(image || DEFAULT_IMAGE,SITE_URL); if(["http:","https:"].includes(candidate.protocol)) imageUrl=candidate.href; } catch { /* use default image */ }
    const metaDescription =
      description?.replace(/\s+/g," ").trim().slice(0, 160) ||
      "Pronađi outdoor mesta, događaje, ture i domaćine. Istraži prirodu uz MeetOutdoors.";

    document.title = fullTitle;

    setMeta('meta[name="description"]', {
      name: "description",
      content: metaDescription,
    });

    setMeta('meta[name="robots"]', {
      name: "robots",
      content: noindex
        ? "noindex, follow"
        : "index, follow, max-image-preview:large",
    });

    setMeta('meta[property="og:title"]', {
      property: "og:title",
      content: fullTitle,
    });

    setMeta('meta[property="og:description"]', {
      property: "og:description",
      content: metaDescription,
    });

    setMeta('meta[property="og:url"]', {
      property: "og:url",
      content: canonicalUrl,
    });

    setMeta('meta[property="og:type"]', {
      property: "og:type",
      content: type,
    });

    setMeta('meta[property="og:site_name"]', {
      property: "og:site_name",
      content: SITE_NAME,
    });

    setMeta('meta[property="og:image"]', {
      property: "og:image",
      content: imageUrl,
    });

    setMeta('meta[name="twitter:card"]', {
      name: "twitter:card",
      content: "summary_large_image",
    });

    setMeta('meta[name="twitter:title"]', {
      name: "twitter:title",
      content: fullTitle,
    });

    setMeta('meta[name="twitter:description"]', {
      name: "twitter:description",
      content: metaDescription,
    });

    setMeta('meta[name="twitter:image"]', {
      name: "twitter:image",
      content: imageUrl,
    });

    setCanonical(canonicalUrl);

    const scriptId = "meetoutdoors-structured-data";
    const existingScript = document.getElementById(scriptId);

    if (existingScript) {
      existingScript.remove();
    }

    if (structuredData) {
      const script = document.createElement("script");

      script.id = scriptId;
      script.type = "application/ld+json";
      script.textContent = JSON.stringify(structuredData);

      document.head.appendChild(script);
    }

}

// Keep SPA navigation and server-rendered canonical URLs in sync.
export function RouteSeo() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const path = pathname.replace(/\/+$/, "") || "/";
    const canonical = new URL(path, SITE_URL).href;
    const server = document.getElementById("meetoutdoors-server-structured-data");
    if (server && document.head.querySelector('link[rel="canonical"]')?.href === canonical) return;
    const meta = ROUTE_META[path];
    if (meta) {
      applySeo({...meta,canonicalPath:path});
      return;
    }
    const destination = path.match(/^\/events\/destinacije\/([^/]+)$/);
    if (destination) {
      let name=destination[1];
      try { name=decodeURIComponent(name); } catch { /* keep encoded value */ }
      applySeo({title:name+" — ture, vodiči i domaćini",description:"Pogledaj lokalne ture, pronađi domaćina koji tamo organizuje aktivnosti ili objavi potražnju za svoj termin.",canonicalPath:path});
      return;
    }
    const detail = /^\/(h|event|accommodation|service|rental|mesta|explore)\/[^/]+$/.test(path) && path!=="/explore/add";
    // A detail component replaces generic metadata once its public data loads.
    applySeo({title:detail?"Outdoor ponuda":"MeetOutdoors",canonicalPath:path,noindex:!detail});
  }, [pathname]);
  return null;
}

export default function SeoHead({title,description,canonicalPath,image,type,noindex,structuredData}) {
  useEffect(()=>{applySeo({title,description,canonicalPath,image,type,noindex,structuredData});},[title,description,canonicalPath,image,type,noindex,structuredData]);
  return null;
}
