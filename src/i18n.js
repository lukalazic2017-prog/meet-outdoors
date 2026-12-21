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
  "Kontaktiraj domaćina": ["Contact the host","Gastgeber kontaktieren"],
  "Svi smeštaji": ["All stays","Alle Unterkünfte"],
  "Sve ponude": ["All offers","Alle Angebote"],
  "Dostupnost rezervacije": ["Booking availability","Buchungsverfügbarkeit"],
  "Dogovor direktno sa domaćinom": ["Arrange directly with the host","Direkt mit dem Gastgeber vereinbaren"],
  "Online rezervacije nisu uključene za ovu ponudu.": ["Online booking is not enabled for this listing.","Online-Buchungen sind für dieses Angebot nicht aktiviert."],
  "Online rezervacije trenutno nije moguće učitati.": ["Online booking could not be loaded.","Online-Buchungen konnten nicht geladen werden."],
  "Provera dostupnosti…": ["Checking availability…","Verfügbarkeit wird geprüft…"],
  "Dogovorite detalje direktno sa domaćinom.": ["Arrange the details directly with the host.","Klären Sie die Details direkt mit dem Gastgeber."],
  "Učitavamo kontakte…": ["Loading contacts…","Kontakte werden geladen…"],
  "Kontakt trenutno nije moguće učitati.": ["Contact details could not be loaded.","Kontaktdaten konnten nicht geladen werden."],
  "Domaćin još nije dodao javne kontakt podatke.": ["The host has not added public contact details yet.","Der Gastgeber hat noch keine öffentlichen Kontaktdaten hinterlegt."],
  "Rezervacije nastale tokom promotivnog perioda ostaju bez provizije i ne troše tri redovne besplatne rezervacije. Izvan promocije prve tri realizovane rezervacije po domaćinu su bez provizije, zbirno za sve kategorije, a svaka naredna nosi proviziju od 10%. O aktiviranju provizije domaćini će biti unapred obavešteni. Korisnik plaća direktno domaćinu. Provizija se obračunava mesečno po valuti, uz rok plaćanja izdatog obračuna od 15 dana. Otkazane, odbijene i nerealizovane rezervacije ne ulaze u obračun.": ["Bookings created during the promotional period remain commission-free and do not use the three regular free bookings. Outside the promotion, each host's first three completed bookings across all categories are commission-free, followed by a 10% commission. Hosts will be notified in advance of activation. Guests pay hosts directly. Commission is calculated monthly by currency, with payment due 15 days after a statement is issued. Cancelled, rejected and uncompleted bookings are excluded.","Während des Aktionszeitraums erstellte Buchungen bleiben provisionsfrei und verbrauchen nicht die drei regulären kostenlosen Buchungen. Außerhalb der Aktion sind die ersten drei abgeschlossenen Buchungen je Gastgeber über alle Kategorien provisionsfrei; danach beträgt die Provision 10 %. Gastgeber werden vorab über die Aktivierung informiert. Gäste zahlen direkt an den Gastgeber. Die Provision wird monatlich je Währung abgerechnet, mit 15 Tagen Zahlungsfrist nach Ausstellung. Stornierte, abgelehnte und nicht abgeschlossene Buchungen werden nicht berechnet."],
  "Streličarstvo": ["Archery", "Bogenschießen"],
  "Instruktor streličarstva": ["Archery instructor", "Bogenschießtrainer"],
  "Streličarska oprema": ["Archery equipment", "Bogenschießausrüstung"],
  "Adresa za test (opciono, prazno: mejl administratorskog naloga)": ["Test recipient (optional, blank: administrator account email)", "Testempfänger (optional, leer: E-Mail des Administratorkontos)"],
  "Pošalji testni obračun": ["Send test statement", "Testabrechnung senden"],
  "Slanje obračuna mejlom": ["Invoice email delivery", "Abrechnungen per E-Mail"],
  "Pri izdavanju obračun se evidentira za dostavu na potvrđenu mejl adresu domaćina. Mejl sadrži obračun i uputstva, a PDF je dostupan u poslovnom panelu.": ["Issued statements are queued for the host's verified email. The email includes the statement and instructions; the PDF is available in the dashboard.", "Ausgestellte Abrechnungen werden für die bestätigte E-Mail-Adresse eingeplant. Die E-Mail enthält Abrechnung und Hinweise; das PDF ist in der Übersicht verfügbar."],
  "Mejl servis je konfigurisan": ["Email service configured", "E-Mail-Dienst konfiguriert"],
  "Status mejl servisa nije dostupan": ["Email service status unavailable", "E-Mail-Dienststatus nicht verfügbar"],
  "Mejl servis nije podešen": ["Email service not configured", "E-Mail-Dienst nicht konfiguriert"],
  "U Supabase Edge Function Secrets treba podesiti RESEND_API_KEY i INVOICE_EMAIL_FROM (verifikovani pošiljalac). Fakture ostaju evidentirane i bez slanja.": ["Configure RESEND_API_KEY and INVOICE_EMAIL_FROM (verified sender) in Supabase Edge Function Secrets. Invoices remain recorded even without email delivery.", "RESEND_API_KEY und INVOICE_EMAIL_FROM (verifizierter Absender) in Supabase Edge Function Secrets konfigurieren. Rechnungen bleiben auch ohne E-Mail-Versand erfasst."],
  "Pošalji testni obračun na moj mejl": ["Send test statement to my email", "Testabrechnung an meine E-Mail senden"],
  "Pošalji neposlate obračune": ["Send unsent statements", "Nicht versandte Abrechnungen senden"],
  "Prihvaćeno za slanje ne znači potvrđenu isporuku u prijemno sanduče. Zakazani poslovi ostaju isključeni.": ["Accepted for sending does not confirm inbox delivery. Scheduled jobs remain disabled.", "Die Annahme zum Versand bestätigt keine Zustellung im Posteingang. Geplante Aufgaben bleiben deaktiviert."],
  "Mejl obračuna": ["Statement email", "Abrechnungs-E-Mail"],
  "Čeka slanje": ["Awaiting delivery", "Versand ausstehend"],
  "Potrebna potvrđena mejl adresa": ["Verified email required", "Bestätigte E-Mail-Adresse erforderlich"],
  "Slanje u toku": ["Sending in progress", "Versand läuft"],
  "Mejl prihvaćen za slanje": ["Email accepted for sending", "E-Mail zum Versand angenommen"],
  "Slanje nije uspelo": ["Sending failed", "Versand fehlgeschlagen"],
  "Potrebna ručna provera": ["Manual review required", "Manuelle Prüfung erforderlich"],
  "Slanje otkazano": ["Sending cancelled", "Versand abgebrochen"],
  "Obračun nije dostupan": ["Statement unavailable", "Abrechnung nicht verfügbar"],
  "Proverite prethodno slanje kod mejl servisa pre novog pokušaja.": ["Check the prior attempt with the email provider before retrying.", "Vor einem neuen Versuch den vorherigen Versand beim E-Mail-Dienst prüfen."],
  "Pošalji / ponovi slanje": ["Send / retry", "Senden / erneut versuchen"],
  "Obračun se šalje na potvrđenu mejl adresu vašeg naloga.": ["Statements are sent to your account's verified email address.", "Abrechnungen werden an die bestätigte E-Mail-Adresse deines Kontos gesendet."],

  "Podešavanja rezervacije": ["Booking settings", "Buchungseinstellungen"],
  "Ova podešavanja određuju dostupnost i obračun cene. Ponuda sa cenom na upit nije dostupna za direktnu rezervaciju.": ["These settings determine availability and pricing. Price-on-request offers cannot be booked directly.", "Diese Einstellungen bestimmen Verfügbarkeit und Preis. Angebote mit Preis auf Anfrage sind nicht direkt buchbar."],
  "Valuta": ["Currency", "Währung"],
  "Broj raspoloživih jedinica": ["Available units", "Verfügbare Einheiten"],
  "Vremenska zona ponude": ["Offer time zone", "Zeitzone des Angebots"],
  "Vreme dolaska": ["Check-in time", "Anreisezeit"],
  "Vreme odlaska": ["Check-out time", "Abreisezeit"],
  "Minimalno noćenja": ["Minimum nights", "Mindestnächte"],
  "Maksimalno noćenja (opciono)": ["Maximum nights (optional)", "Höchstnächte (optional)"],
  "Valuta (prazno: valuta smeštaja)": ["Currency (blank: accommodation currency)", "Währung (leer: Unterkunftswährung)"],
  "Broj istovetnih jedinica": ["Number of identical units", "Anzahl identischer Einheiten"],
  "Vreme dolaska (opciono)": ["Check-in time (optional)", "Anreisezeit (optional)"],
  "Vreme odlaska (opciono)": ["Check-out time (optional)", "Abreisezeit (optional)"],
  "Minimalno noćenja (opciono)": ["Minimum nights (optional)", "Mindestnächte (optional)"],
  "Način obračuna cene": ["Pricing method", "Preisberechnung"],
  "Ukupan raspoloživ kapacitet": ["Total available capacity", "Gesamtkapazität"],
  "Kapacitet opcija": ["Variant capacity", "Variantenkapazität"],
  "Minimalno trajanje (minuti)": ["Minimum duration (minutes)", "Mindestdauer (Minuten)"],
  "Maksimalno trajanje (minuti)": ["Maximum duration (minutes)", "Höchstdauer (Minuten)"],
  "Rezervacija najmanje minuta unapred": ["Minimum advance notice (minutes)", "Mindestvorlaufzeit (Minuten)"],
  "Maksimalna količina po rezervaciji": ["Maximum quantity per booking", "Höchstmenge pro Buchung"],
  "Valuta (prazno: valuta ponude)": ["Currency (blank: offer currency)", "Währung (leer: Angebotswährung)"],
  "Način obračuna (prazno: ponuda)": ["Pricing method (blank: offer setting)", "Preisberechnung (leer: Angebotseinstellung)"],
  "Najava unapred (minuti)": ["Advance notice (minutes)", "Vorlaufzeit (Minuten)"],
  "Nasledi": ["Inherit", "Übernehmen"],
  "Fiksna cena": ["Fixed price", "Festpreis"],
  "Po osobi": ["Per person", "Pro Person"],
  "Po satu": ["Per hour", "Pro Stunde"],
  "Po danu (24h)": ["Per day (24h)", "Pro Tag (24 Std.)"],
  "Po komadu": ["Per item", "Pro Stück"],
  "Zajednički kapacitet svih opcija": ["Shared capacity across variants", "Gemeinsame Kapazität aller Varianten"],
  "Nezavisan kapacitet po opciji": ["Independent capacity per variant", "Unabhängige Kapazität je Variante"],
  "Prikaži / sačuvaj PDF": ["View / save PDF", "PDF anzeigen / speichern"],
  "Ime i prezime / naziv firme": ["Full name / company name", "Name / Firmenname"],
  "Adresa za fakturisanje": ["Billing address", "Rechnungsanschrift"],
  "PIB / poreski identifikator": ["Tax identification number", "Steuernummer"],
  "Matični / registracioni broj": ["Registration number", "Registrierungsnummer"],
  "Email za fakturisanje": ["Billing email", "Rechnungs-E-Mail"],
  "Naziv banke": ["Bank name", "Bankname"],
  "Račun / IBAN": ["Account / IBAN", "Konto / IBAN"],
  "Dodatna uputstva za uplatu": ["Additional payment instructions", "Weitere Zahlungshinweise"],
  "REZERVACIJE I POSLOVANJE": ["BOOKINGS AND BUSINESS", "BUCHUNGEN UND GESCHÄFT"],
  "Spremnost za rezervacije": ["Booking readiness", "Buchungsbereitschaft"],
  "Učitavanje podešavanja…": ["Loading settings…", "Einstellungen werden geladen…"],
  "Spremni ste za rezervacije.": ["You're ready to accept bookings.", "Du bist bereit, Buchungen anzunehmen."],
  "Rezervacije još nisu dostupne za vaš nalog.": ["Bookings are not yet available for your account.", "Buchungen sind für dein Konto noch nicht verfügbar."],
  "✓ Profil je kompletiran.": ["✓ Profile is complete.", "✓ Profil ist vollständig."],
  "Dopunite profil.": ["Complete your profile.", "Vervollständige dein Profil."],
  "✓ Komercijalni uslovi su prihvaćeni.": ["✓ Commercial terms accepted.", "✓ Geschäftsbedingungen akzeptiert."],
  "Potrebno je prihvatiti komercijalne uslove.": ["You must accept the commercial terms.", "Du musst die Geschäftsbedingungen akzeptieren."],
  "✓ Podaci za fakturisanje su sačuvani.": ["✓ Billing details saved.", "✓ Rechnungsdaten gespeichert."],
  "Unesite podatke za fakturisanje pre izdavanja računa.": ["Enter billing details before invoicing.", "Gib Rechnungsdaten vor der Rechnungsstellung ein."],
  "Komercijalni uslovi": ["Commercial terms", "Geschäftsbedingungen"],
  "Prve tri realizovane rezervacije po domaćinu su bez provizije, zbirno za avanture, smeštaj, usluge i iznajmljivanje. Svaka naredna realizovana rezervacija nosi proviziju od 10% ugovorene ukupne cene. Korisnik plaća direktno domaćinu. Provizija se obračunava mesečno po valuti, a rok za plaćanje izdatog obračuna je 15 dana. Otkazane, odbijene i nerealizovane rezervacije ne ulaze u obračun.": ["Each host's first three completed bookings are commission-free across all four categories. Subsequent completed bookings incur 10% commission on the agreed total. Guests pay hosts directly. Commission is billed monthly by currency, with payment due 15 days after issue. Cancelled, rejected and uncompleted bookings are excluded.", "Die ersten drei abgeschlossenen Buchungen je Gastgeber sind über alle vier Kategorien provisionsfrei. Jede weitere abgeschlossene Buchung kostet 10 % Provision auf den vereinbarten Gesamtpreis. Gäste zahlen direkt an den Gastgeber. Die Provision wird monatlich je Währung abgerechnet und ist 15 Tage nach Ausstellung fällig. Stornierte, abgelehnte und nicht durchgeführte Buchungen bleiben unberücksichtigt."],
  "Pročitao/la sam i prihvatam komercijalne uslove.": ["I have read and accept the commercial terms.", "Ich habe die Geschäftsbedingungen gelesen und akzeptiere sie."],
  "Prihvati uslove": ["Accept terms", "Bedingungen akzeptieren"],
  "Podaci za fakturisanje": ["Billing details", "Rechnungsdaten"],
  "Podaci nisu javni. Ime/naziv, adresa i država su obavezni; poreski podaci se unose ako su primenljivi.": ["These details are private. Name, address and country are required; tax details are provided where applicable.", "Diese Daten sind nicht öffentlich. Name, Anschrift und Land sind Pflicht; Steuerdaten werden gegebenenfalls angegeben."],
  "Sačuvaj podatke za fakturisanje": ["Save billing details", "Rechnungsdaten speichern"],
  "Podaci izdavaoca i instrukcije za uplatu": ["Issuer details and payment instructions", "Ausstellerdaten und Zahlungsanweisungen"],
  "Pre izdavanja računa popunite stvarne podatke MeetOutdoors-a za odgovarajuću valutu. Podaci se zamrzavaju na izdatom dokumentu.": ["Enter the actual MeetOutdoors details for the relevant currency before issuing invoices. The issued document retains a snapshot.", "Gib die tatsächlichen MeetOutdoors-Daten für die betreffende Währung vor der Ausstellung ein. Das ausgestellte Dokument speichert einen unveränderlichen Stand."],
  "Sačuvaj podatke izdavaoca": ["Save issuer details", "Ausstellerdaten speichern"],
  "Još nema realizovanih rezervacija. Preostale su 3 rezervacije bez provizije.": ["No completed bookings yet. Three commission-free bookings remain.", "Noch keine abgeschlossenen Buchungen. Drei provisionsfreie Buchungen verbleiben."],
  "Cene u RSD": ["Prices in RSD", "Preise in RSD"],
  "Plaćanje direktno domaćinu nakon odobrenja. Privatni kontakti dostupni su nakon prihvatanja.": ["Pay the host directly after approval. Private contact details are available after acceptance.", "Zahle nach Genehmigung direkt an den Gastgeber. Private Kontaktdaten sind nach Annahme verfügbar."],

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
