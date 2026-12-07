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

export const literalMessages = {
  "Vaš profil još nije kompletiran": ["Your profile is not complete yet","Dein Profil ist noch nicht vollständig"],
  "Profil sa imenom i fotografijom može biti prikazan korisnicima, ali je potrebno popuniti sve obavezne podatke za korišćenje funkcija domaćina.": ["A profile with a name and photo may appear to users, but all required information must be completed to use host features.","Ein Profil mit Namen und Foto kann angezeigt werden, aber für die Gastgeberfunktionen müssen alle Pflichtangaben ausgefüllt sein."],
  "Nakon kompletiranja profila možete nastaviti sa korišćenjem platforme.": ["Once your profile is complete, you can continue using the platform.","Sobald dein Profil vollständig ist, kannst du die Plattform weiter nutzen."],
  "Dopuni profil domaćina": ["Complete your host profile","Vervollständige dein Gastgeberprofil"],
  "Dopuni obavezne podatke da bi tvoj profil bio kompletan i da bi mogao da koristiš sve funkcije za domaćine.": ["Complete the required information to finish your profile and use all host features.","Ergänze die Pflichtangaben, um dein Profil zu vervollständigen und alle Gastgeberfunktionen zu nutzen."],
  "Dopuni profil": ["Complete profile","Profil vervollständigen"],
  "Profil domaćina": ["Host profile","Gastgeberprofil"],
  "Početna": [
    "Home",
    "Startseite"
  ],
  "Prijavi se": [
    "Log in",
    "Anmelden"
  ],
  "Registruj se": [
    "Sign up",
    "Registrieren"
  ],
  "Registracija": [
    "Registration",
    "Registrierung"
  ],
  "Prijava": [
    "Log in",
    "Anmelden"
  ],
  "Odjavi se": [
    "Log out",
    "Abmelden"
  ],
  "Email": [
    "Email",
    "E-Mail"
  ],
  "Lozinka": [
    "Password",
    "Passwort"
  ],
  "Ime": [
    "First name",
    "Vorname"
  ],
  "Prezime": [
    "Last name",
    "Nachname"
  ],
  "Korisničko ime": [
    "Username",
    "Benutzername"
  ],
  "Telefon": [
    "Phone",
    "Telefon"
  ],
  "Grad": [
    "City",
    "Stadt"
  ],
  "Država": [
    "Country",
    "Land"
  ],
  "Sačuvaj": [
    "Save",
    "Speichern"
  ],
  "Otkaži": [
    "Cancel",
    "Abbrechen"
  ],
  "Odustani": [
    "Cancel",
    "Abbrechen"
  ],
  "Potvrdi": [
    "Confirm",
    "Bestätigen"
  ],
  "Zatvori": [
    "Close",
    "Schließen"
  ],
  "Nazad": [
    "Back",
    "Zurück"
  ],
  "Dalje": [
    "Next",
    "Weiter"
  ],
  "Obriši": [
    "Delete",
    "Löschen"
  ],
  "Izmeni": [
    "Edit",
    "Bearbeiten"
  ],
  "Uredi profil": [
    "Edit profile",
    "Profil bearbeiten"
  ],
  "Moj profil": [
    "My profile",
    "Mein Profil"
  ],
  "Moje rezervacije": [
    "My bookings",
    "Meine Buchungen"
  ],
  "Rezervacije": [
    "Bookings",
    "Buchungen"
  ],
  "Domaćini": [
    "Hosts",
    "Gastgeber"
  ],
  "Smeštaj": [
    "Accommodation",
    "Unterkünfte"
  ],
  "Aktivnosti": [
    "Activities",
    "Aktivitäten"
  ],
  "Avanture": [
    "Adventures",
    "Abenteuer"
  ],
  "Usluge": [
    "Services",
    "Dienstleistungen"
  ],
  "Oprema": [
    "Equipment",
    "Ausrüstung"
  ],
  "Potražnje": [
    "Requests",
    "Anfragen"
  ],
  "Moje ponude": [
    "My offers",
    "Meine Angebote"
  ],
  "Moje potražnje": [
    "My requests",
    "Meine Anfragen"
  ],
  "Obaveštenja": [
    "Notifications",
    "Benachrichtigungen"
  ],
  "Učitavanje…": [
    "Loading…",
    "Wird geladen…"
  ],
  "Pokušaj ponovo": [
    "Try again",
    "Erneut versuchen"
  ],
  "Osveži": [
    "Refresh",
    "Aktualisieren"
  ],
  "Pretraga": [
    "Search",
    "Suche"
  ],
  "Sve": [
    "All",
    "Alle"
  ],
  "Sve kategorije": [
    "All categories",
    "Alle Kategorien"
  ],
  "Opis": [
    "Description",
    "Beschreibung"
  ],
  "Cena": [
    "Price",
    "Preis"
  ],
  "Lokacija": [
    "Location",
    "Standort"
  ],
  "Datum": [
    "Date",
    "Datum"
  ],
  "Kapacitet": [
    "Capacity",
    "Kapazität"
  ],
  "Broj gostiju": [
    "Number of guests",
    "Anzahl der Gäste"
  ],
  "Količina": [
    "Quantity",
    "Menge"
  ],
  "Napomena": [
    "Note",
    "Anmerkung"
  ],
  "Kontakt": [
    "Contact",
    "Kontakt"
  ],
  "Kontakt domaćina": [
    "Host contact",
    "Gastgeberkontakt"
  ],
  "Kontakt zaključan": [
    "Contact locked",
    "Kontakt gesperrt"
  ],
  "Kontakt domaćina biće dostupan nakon odobrenja rezervacije.": [
    "Host contact will be available after booking approval.",
    "Der Gastgeberkontakt wird nach Genehmigung der Buchung verfügbar."
  ],
  "Plaćanje direktno domaćinu.": [
    "Pay the host directly.",
    "Direkt beim Gastgeber bezahlen."
  ],
  "Odobri": [
    "Approve",
    "Genehmigen"
  ],
  "Odbij": [
    "Reject",
    "Ablehnen"
  ],
  "Otkazivanje": [
    "Cancellation",
    "Stornierung"
  ],
  "Finansije": [
    "Finances",
    "Finanzen"
  ],
  "Finansijski pregled": [
    "Financial overview",
    "Finanzübersicht"
  ],
  "Moje fakture": [
    "My invoices",
    "Meine Rechnungen"
  ],
  "Svi statusi": [
    "All statuses",
    "Alle Status"
  ],
  "Sve valute": [
    "All currencies",
    "Alle Währungen"
  ],
  "Resetuj": [
    "Reset",
    "Zurücksetzen"
  ],
  "Rok uplate": [
    "Payment due",
    "Zahlungsfrist"
  ],
  "Generiši fakture": [
    "Generate invoices",
    "Rechnungen erstellen"
  ],
  "Izdaj fakturu": [
    "Issue invoice",
    "Rechnung ausstellen"
  ],
  "Evidentiraj uplatu": [
    "Record payment",
    "Zahlung erfassen"
  ],
  "Fakture i naplata provizije": [
    "Invoices and commission collection",
    "Rechnungen und Provisionseinzug"
  ],
  "Nema faktura za izabrani prikaz.": [
    "No invoices match this view.",
    "Keine Rechnungen für diese Ansicht."
  ],
  "Još nema finansijskih podataka.": [
    "No financial data yet.",
    "Noch keine Finanzdaten."
  ],
  "Učitavanje finansija…": [
    "Loading finances…",
    "Finanzdaten werden geladen…"
  ],
  "Ukupno": [
    "Total",
    "Gesamt"
  ],
  "Recenzije": [
    "Reviews",
    "Bewertungen"
  ],
  "Podešavanja": [
    "Settings",
    "Einstellungen"
  ],
  "Zaboravili ste lozinku?": [
    "Forgot your password?",
    "Passwort vergessen?"
  ],
  "Pošalji": [
    "Send",
    "Senden"
  ],
  "Dodaj": [
    "Add",
    "Hinzufügen"
  ],
  "Pogledaj ponudu": [
    "View offer",
    "Angebot ansehen"
  ],
  "Otvori ponudu": [
    "Open offer",
    "Angebot öffnen"
  ],
  "Najnovije prvo": [
    "Newest first",
    "Neueste zuerst"
  ],
  "Najstarije prvo": [
    "Oldest first",
    "Älteste zuerst"
  ],
  "Najviše gostiju": [
    "Most guests",
    "Meiste Gäste"
  ],
  "Najveća vrednost": [
    "Highest value",
    "Höchster Wert"
  ],
  "Odobrena vrednost": [
    "Approved value",
    "Genehmigter Wert"
  ],
  "Nema rezervacija za ovaj prikaz.": [
    "No bookings match this view.",
    "Keine Buchungen für diese Ansicht."
  ],
  "Nema zahteva koji čekaju odgovor.": [
    "No requests awaiting a response.",
    "Keine offenen Anfragen."
  ],
  "Prikaži sve rezervacije": [
    "Show all bookings",
    "Alle Buchungen anzeigen"
  ],
  "Nazad na dashboard": [
    "Back to dashboard",
    "Zurück zur Übersicht"
  ],
  "POSLOVANJE": [
    "BUSINESS",
    "GESCHÄFT"
  ],
  "OBRAČUNI": [
    "BILLING",
    "ABRECHNUNG"
  ],
  "FINANSIJSKA ADMINISTRACIJA": [
    "FINANCIAL ADMINISTRATION",
    "FINANZVERWALTUNG"
  ]
};
export function Localized({text}) { const {language}=useLanguage(); return language==="sr"?text:literalMessages[text]?.[language==="de"?1:0]??text; }
