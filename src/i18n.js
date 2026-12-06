import { useSyncExternalStore } from "react";

const languages = ["sr", "en", "de"];
const storageKey = "meetoutdoors-language";
function initialLanguage() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (languages.includes(saved)) return saved;
  } catch {}
  const browser = navigator.language?.split("-")[0];
  return languages.includes(browser) ? browser : "sr";
}
let language = initialLanguage();
const listeners = new Set();
document.documentElement.lang = language === "sr" ? "sr-Latn" : language;
export function setLanguage(next) {
  if (!languages.includes(next)) return;
  language = next;
  try { localStorage.setItem(storageKey, next); } catch {}
  document.documentElement.lang = next === "sr" ? "sr-Latn" : next;
  listeners.forEach(listener => listener());
}
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const messages = {
  sr: { language:"Jezik", notifications:"Obaveštenja", home:"Početna", login:"Prijavi se", logout:"Odjavi se", bookings:"Moje rezervacije", hosts:"Domaćini", stays:"Smeštaj", activities:"Aktivnosti", marketplace:"Potražnje", loading:"Učitavanje…", retry:"Pokušaj ponovo" },
  en: { language:"Language", notifications:"Notifications", home:"Home", login:"Log in", logout:"Log out", bookings:"My bookings", hosts:"Hosts", stays:"Accommodation", activities:"Activities", marketplace:"Requests", loading:"Loading…", retry:"Try again" },
  de: { language:"Sprache", notifications:"Benachrichtigungen", home:"Startseite", login:"Anmelden", logout:"Abmelden", bookings:"Meine Buchungen", hosts:"Gastgeber", stays:"Unterkünfte", activities:"Aktivitäten", marketplace:"Anfragen", loading:"Wird geladen…", retry:"Erneut versuchen" }
};
export function useLanguage() {
  const locale = useSyncExternalStore(subscribe, () => language);
  return { language:locale, setLanguage, t:key => messages[locale][key] ?? messages.sr[key] ?? key };
}
