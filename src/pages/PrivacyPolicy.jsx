import React from "react";
import { Link } from "react-router-dom";

export default function PrivacyPolicy() {
  return (
    <>
      <LegalStyles />
      <main className="legalPage">
        <div className="legalShell">
          <Link to="/" className="legalBack">← Nazad na MeetOutdoors</Link>
          <header className="legalHero">
            <span>Pravna dokumentacija</span>
            <h1>Politika privatnosti</h1>
            <p>Ova Politika objašnjava koje podatke MeetOutdoors obrađuje i kako ih koristimo radi rada platforme.</p>
            <small>Verzija: 2026-12-16 · 16. decembar 2026.</small>
          </header>

          <div className="legalNotice">
            <strong>Kontakt za privatnost</strong>
            <p>Za pitanja o privatnosti i zahtev za ostvarivanje prava: <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a></p>
          </div>

          <article className="legalContent">
            <section><h2>1. O ovoj Politici</h2><p>Politika se odnosi na MeetOutdoors web i mobilnu aplikaciju, korisničke i domaćinske profile, avanture i događaje, smeštaj, usluge, iznajmljivanje, mapu, check-in, sačuvani sadržaj, recenzije, obaveštenja, Adventure Agent i druge funkcije platforme.</p></section>

            <section><h2>2. Rukovalac i kontakt</h2><p>MeetOutdoors je naziv platforme. Za pitanja o obradi podataka, privatnosti i ostvarivanju prava možeš nas kontaktirati na <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a>.</p></section>

            <section><h2>3. Podaci koje možemo obrađivati</h2>
              <ul>
                <li>email i podatke potrebne za autentifikaciju naloga;</li>
                <li>ime, korisničko ime, grad, državu, biografiju i ulogu naloga;</li>
                <li>telefon, Instagram, web adresu i druge podatke koje korisnik ili domaćin dobrovoljno objavi;</li>
                <li>profilne, naslovne i druge fotografije ili video sadržaj;</li>
                <li>podatke o avanturama, događajima, smeštaju, uslugama i iznajmljivanju;</li>
                <li>check-in podatke, sačuvani sadržaj i recenzije;</li>
                <li>zahteve i poruke upućene Adventure Agent-u i podatke potrebne za pronalaženje relevantnih domaćina;</li>
                <li>obaveštenja, moderacione i bezbednosne podatke;</li>
                <li>tehničke podatke potrebne za rad, zaštitu i dijagnostiku sistema.</li>
              </ul>
            </section>

            <section><h2>4. Zašto obrađujemo podatke?</h2><p>Podatke koristimo radi kreiranja i održavanja naloga, prikazivanja profila i ponuda, funkcionisanja mape i check-in funkcije, čuvanja sadržaja, recenzija, povezivanja korisnika sa domaćinima, rada Adventure Agent-a, funkcionalnih obaveštenja, bezbednosti, sprečavanja zloupotreba, moderacije i ispunjavanja zakonskih obaveza.</p></section>

            <section><h2>5. Svrhe i pravni osnov</h2><ul><li>Izvršenje ugovora ili radnje na tvoj zahtev: otvaranje naloga, objava ponude na zahtev domaćina, rezervacije, komunikacija, paketi časova, evidencija dolazaka i funkcije koje zatražiš.</li><li>Zakonske obaveze: dokumenti i evidencije koje propisi zahtevaju, postupanje po zakonitim zahtevima nadležnih organa.</li><li>Legitimni interes, uz procenu uticaja na prava lica: bezbednost, sprečavanje prevara, moderacija, autentične recenzije, rešavanje sporova i dijagnostika sistema.</li><li>Saglasnost: neobavezna analitika i marketinške tehnologije. Saglasnost se može povući bez uticaja na prethodnu zakonitu obradu; nije uslov za nalog ili rezervaciju.</li></ul><p>Osnovni podaci naloga i rezervacije potrebni su za traženu funkciju. Bez njih određena funkcija ne može raditi. Opcioni javni kontakti, promocija i analitika nisu obavezni.</p></section>

            <section><h2>6. Javni profil i javne ponude</h2><p>Podaci koje korisnik ili domaćin objavi na javnom profilu ili javnoj ponudi mogu biti dostupni drugim korisnicima i posetiocima. Domaćin može izabrati javnu lokaciju; preciznost prikaza zavisi od podataka koje unese. Fotografije, snimci i drugi sadržaji namenjeni javnom profilu mogu biti dostupni i izvan aplikacije, uključujući putem direktnih linkova. Domaćin može objaviti poslovni telefon, email, WhatsApp, Viber, Instagram i web-sajt u odeljku Javnih kontakt podataka. Ovi podaci dostupni su svim posetiocima profila i ponuda, uključujući neprijavljene posetioce, radi direktnog dogovaranja usluge. Ranije uneti privatni kontakti ostaju privatni sve dok ih domaćin sam ne objavi. Domaćin može izmeniti ili ukloniti javne kontakte u podešavanjima profila. Privatni kontakti namenjeni rezervacijama obrađuju se prema odeljku 7. Ne objavljuj tuđe lične podatke ili snimke bez odgovarajućeg pravnog osnova.</p></section>

            <section><h2>7. Rezervacije i privatni kontakti</h2><p>MeetOutdoors obrađuje podatke potrebne za zahteve za rezervaciju, termine, cenu, status, potvrdu realizacije, check-in i rešavanje sporova. Kod novih zahteva za rezervaciju, uz obaveštenje i potvrdu korisnika pri slanju zahteva, ime, telefon i email gosta dostupni su isključivo domaćinu konkretne ponude radi obrade zahteva, komunikacije i realizacije rezervacije. Za prethodne rezervacije važi prethodno pravilo: privatni kontakt podaci dele se sa ovlašćenim učesnicima nakon odobrenja rezervacije. Privatni kontakti nisu javno dostupni. Ovlašćena administracija može pristupiti potrebnim podacima radi rešavanja sporova i zaštite korisnika. Platforma evidentira provizije, fakture i uplate domaćina, ali ne obrađuje direktna plaćanja usluge između korisnika i domaćina.</p></section>

            <section><h2>7a. Poslovna evidencija domaćina</h2><p>Domaćin može uneti ime, kontakt i potrebne napomene klijenata bez naloga, ručne rezervacije, podatke o uplatama i paketima časova. Može dodati ime, ulogu, radni raspored, mejl za obaveštenja i opcione javne podatke instruktora ili vodiča. Domaćin određuje svrhu svoje poslovne evidencije i odgovara za zakonit osnov, informisanje tih lica i prava na objavu. MeetOutdoors obezbeđuje tehničku obradu u okviru poslovnih funkcija i samostalno određuje svrhe obrade za rad platforme, bezbednost, zakonske obaveze i sopstvenu podršku. Pristup poslovnoj evidenciji ograničen je na ovlašćene naloge; javno se prikazuju samo za objavu odabrani podaci. Zahtev za prava u vezi sa poslovnom evidencijom može se uputiti domaćinu ili našem kontaktu za privatnost.</p></section>
            <section><h2>8. Adventure Agent</h2><p>Kada objavite potražnju, aktivni domaćini mogu videti ime i profilnu fotografiju autora. U javnom pregledu Marketplace-a prikazuju se samo anonimni sažeci otvorenih potražnji: kategorija aktivnosti, šira lokacija, mesec termina, broj osoba i budžet. Javni pregled ne sadrži ime, avatar, identifikatore autora, privatne kontakte ili slobodan tekst zahteva.</p><p>Adventure Agent obrađuje tekst zahteva radi odgovora i pronalaženja relevantnih domaćina; tekst može biti prosleđen OpenAI API-ju. Prema pravilima API-ja, sadržaj se podrazumevano ne koristi za obuku modela osim ako je deljenje posebno uključeno. Tehnički zapisi radi sprečavanja zloupotreba mogu se čuvati do 30 dana uz izuzetke; drugi rokovi zavise od korišćenih API funkcija. Ne unosi lozinke, zdravstvene podatke niti nepotrebne lične podatke. Agent ne odlučuje samostalno o prihvatanju rezervacije; sistem rezervacija odvojeno može automatski potvrditi termin prema unapred podešenim pravilima dostupnosti. Ako smatraš da automatizovana obrada utiče na tvoja prava, obrati nam se radi provere. Ako ne postoji odgovarajući domaćin, zahtev se ne prosleđuje domaćinima bez potvrde korisnika. Kada korisnik potvrdi aktiviranje relevantnih domaćina, podaci potrebni za taj tok mogu biti obrađeni i prosleđeni u meri potrebnoj za funkciju.</p></section>

            <section><h2>9. Primaoci i tehnički pružaoci</h2><p>Supabase obezbeđuje bazu, autentifikaciju i skladištenje; Vercel hosting; OpenAI API obradu upita Adventure Agent-u. Kada izabereš Google prijavu, Google učestvuje u autentifikaciji. Pružaoci slanja funkcionalnih mejlova obrađuju potrebne adrese i sadržaj obaveštenja; mapni servisi mogu primiti tehničke podatke pri učitavanju mape. Podaci se dostavljaju domaćinu i ovlašćenim saradnicima u potrebnom obimu, pružaocima infrastrukture, ovlašćenoj podršci i nadležnim organima kada postoji zakonit osnov.</p></section>

            <section><h2>10. Međunarodni prenos</h2><p>Tehnička infrastruktura i AI servisi mogu obrađivati podatke izvan Srbije, uključujući EU i SAD. Za međunarodni prenos primenjuju se uslovi iz Zakona o zaštiti podataka o ličnosti, uključujući odluke o primerenom nivou zaštite ili odgovarajuće mere zaštite kada su potrebne. Informacije o konkretnim primaocima, državama i primenjenim merama možeš zatražiti preko kontakta za privatnost. Informacije o propisima dostupne su na <a href="https://poverenik.rs/" target="_blank" rel="noopener noreferrer">poverenik.rs</a>.</p></section>

            <section><h2>11. Čuvanje podataka</h2><p>Podatke naloga i profila čuvamo dok je nalog aktivan, a nakon brisanja samo kada postoji zaseban zakonit razlog. Rezervacije, pakete časova i podatke o sporovima zadržavamo dok su potrebni za izvršenje i dokazivanje dogovora, zakonske obaveze ili ostvarivanje i odbranu pravnih zahteva; rok zavisi od primenljivog roka zastarelosti i vrste odnosa. Finansijske evidencije čuvaju se u rokovima koje zahtevaju primenljivi računovodstveni i poreski propisi. Prijave i moderacioni zapisi čuvaju se do rešavanja predmeta i potom samo dok postoji opravdana potreba. Tehnički zapisi i rezervne kopije podležu ciklusima čuvanja pružalaca infrastrukture. Interna analitika predviđa dnevno uklanjanje deduplikacionih ključeva starijih od 7 dana i zbirnih dnevnih zapisa starijih od 366 dana. Detalji su u <Link to="/cookies">Politici kolačića</Link>. Zadržavanje se preispituje kada prestane svrha obrade.</p></section>

            <section><h2>12. Brisanje naloga</h2><p>Korisnik može trajno obrisati nalog direktno u MeetOutdoors aplikaciji preko opcije „Uredi profil” → „Obriši nalog”. Informacije o brisanju i alternativnom zahtevu dostupne su na <Link to="/delete-account">stranici za brisanje naloga</Link>. Za zahtev se može koristiti i <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a>.</p><p>Brisanjem naloga uklanjaju se nalog, profil i povezani podaci koji više nisu potrebni, osim podataka koje je potrebno ili dozvoljeno zadržati zbog zakonskih obaveza, bezbednosti, sprečavanja zloupotrebe ili ostvarivanja i odbrane pravnih zahteva.</p></section>

            <section><h2>13. Tvoja prava</h2><p>U skladu sa primenljivim propisima možeš imati pravo na pristup, ispravku, dopunu, brisanje, ograničenje obrade, prenosivost i prigovor. Za ostvarivanje prava piši na <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a>. Ako smatraš da obrada krši tvoja prava, možeš podneti pritužbu Povereniku za informacije od javnog značaja i zaštitu podataka o ličnosti. Informacije o ostvarivanju prava i postupku pritužbe dostupne su na <a href="https://poverenik.rs/" target="_blank" rel="noopener noreferrer">poverenik.rs</a>. Na zahtev odgovaramo bez nepotrebnog odlaganja, po pravilu u roku od 30 dana; kada zakon dopušta produženje, obavestićemo te o tome i razlozima. Povlačenje saglasnosti ne utiče na zakonitost prethodne obrade.</p></section>

            <section><h2>13a. Prijave domaćina</h2><p>Kada podneseš prijavu domaćina, obrađujemo identitet podnosioca i prijavljenog domaćina, razlog, opis i vreme prijave, status obrade i interne beleške radi provere navoda, sprečavanja prevara i zaštite korisnika. Prijave nisu javne; pristup imaju ovlašćeni administratori. Podaci se mogu otkriti kada to nalaže zakon ili kada je neophodno za ostvarivanje i zaštitu pravnih zahteva, uz odgovarajuće mere zaštite. Nemoj unositi nepotrebne lične podatke. Podatke o prijavama čuvamo samo dok su potrebni za navedene svrhe i primenljive zakonske obaveze.</p></section>
            <section><h2>13b. Evidencija pravnih uslova i regulisanih usluga</h2><p>Čuvamo verziju prihvaćenih dokumenata, vreme i obim prihvatanja radi dokazivanja prihvaćenih pravila i upravljanja nalogom. Kada je opravdana pojedinačna provera, kao i za ranije dostavljenu dokumentaciju regulisanih usluga, obrađujemo podatke koje domaćin dostavi o poslovnoj registraciji, dozvolama, licencama i osiguranju, kao i interne odluke, rokove važenja i obrazloženja. Svrha je provera uslova ponude i zaštita korisnika. Podaci nisu javni; pristup imaju domaćin za sopstveni zahtev i ovlašćeni administratori. Ne unosite nepotrebne lične podatke. Podaci se čuvaju dok su potrebni za navedene svrhe, uz primenljive zakonske obaveze.</p></section><section><h2>14. Bezbednost</h2><p>Primenjujemo tehničke i organizacione mere namenjene zaštiti podataka od neovlašćenog pristupa, gubitka, izmene, otkrivanja i zloupotrebe. Nijedan informacioni sistem ne može garantovati apsolutnu bezbednost. Ako sumnjaš na neovlašćen pristup nalogu ili otkrivanje podataka, prijavi problem na naš kontakt za privatnost; nemoj slati lozinke, kodove za prijavu ili druge tajne podatke. U slučaju povrede podataka postupa se prema primenljivim zakonskim obavezama obaveštavanja nadležnog organa i pogođenih lica.</p></section>

            <section><h2>15. Kolačići i slične tehnologije</h2><p>Možemo koristiti neophodne tehnologije za autentifikaciju, bezbednost i funkcionisanje platforme. Neobavezne tehnologije koristimo samo kada za njih postoji odgovarajući pravni osnov.</p><div className="legalLinks"><Link to="/cookies">Politika kolačića</Link></div></section>

            <section><h2>16. Maloletnici</h2><p>Nalozi su namenjeni punoletnim licima. Roditelj ili drugi zakonski zastupnik može ugovoriti aktivnost za dete kada to dopuštaju pravila domaćina i zakon. Ne unositi nepotrebne podatke o deci. Ako saznamo da nalog koristi maloletno lice, proverićemo okolnosti i ograničiti ili obrisati nalog i podatke kada za njihovo dalje čuvanje nema zakonitog razloga. Roditelj može podneti zahtev preko kontakta za privatnost.</p></section>

            <section><h2>17. Izmene Politike</h2><p>Datum i verzija označavaju dokument koji se primenjuje. O bitnim promenama načina obrade ili prava obavestićemo korisnike na odgovarajući način, a novu saglasnost tražićemo kada je pravno potrebna. Hitne bezbednosne ili zakonske izmene mogu zahtevati neposredno postupanje.</p></section>

            <section><h2>18. Kontakt</h2><p>Za pitanja o ovoj Politici ili obradi podataka kontaktiraj nas na <a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a>.</p></section>
          </article>

          <div className="legalLinks"><Link to="/terms">Uslovi korišćenja</Link><Link to="/delete-account">Brisanje naloga</Link><Link to="/cookies">Politika kolačića</Link></div>
          <footer className="legalFooter"><strong>MeetOutdoors</strong><span>Prave avanture. Pravi ljudi.</span></footer>
        </div>
      </main>
    </>
  );
}

function LegalStyles() {
  return (
    <style>{`
      .legalPage{min-height:100vh;padding:80px 20px 110px;background:#f5f6f1;color:#1b2c22;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .legalShell{width:min(920px,100%);margin:0 auto}
      .legalBack{color:#68776e;font-size:11px;font-weight:850;text-decoration:none}
      .legalHero{padding:55px 0 36px;border-bottom:1px solid #dfe5dc}
      .legalHero>span{display:block;margin-bottom:12px;color:#739454;font-size:10px;font-weight:950;letter-spacing:.13em;text-transform:uppercase}
      .legalHero h1{margin:0;font-size:clamp(48px,8vw,82px);line-height:.96;letter-spacing:-.07em}
      .legalHero p{max-width:720px;margin:16px 0 0;color:#66746b;font-size:13px;line-height:1.75}
      .legalHero small{display:block;margin-top:14px;color:#859088;font-size:10px}
      .legalNotice{margin-top:26px;padding:18px 20px;border:1px solid #d8e2d2;border-radius:17px;background:#eef4e9}
      .legalNotice strong{font-size:11px}
      .legalNotice p{margin:6px 0 0;color:#63715f;font-size:11px;line-height:1.6}
      .legalContent section{padding:30px 0;border-bottom:1px solid #e1e6df}
      .legalContent h2{margin:0;font-size:20px;letter-spacing:-.03em}
      .legalContent p{max-width:850px;margin:12px 0 0;color:#66746b;font-size:13px;line-height:1.75}
      .legalContent ul{margin:15px 0 0;padding-left:22px;color:#66746b;font-size:13px;line-height:1.8}
      .legalContent a,.legalLinks a{color:#315e3f;font-weight:800}
      .legalLinks{display:flex;flex-wrap:wrap;gap:10px;margin-top:17px}
      .legalLinks a{padding:10px 13px;border:1px solid #d4ddd1;border-radius:11px;background:white;font-size:10px;text-decoration:none}
      .legalFooter{display:flex;justify-content:space-between;gap:20px;padding-top:32px;color:#7b887f;font-size:10px}
      .legalFooter strong{color:#294132}
      @media(max-width:600px){.legalPage{padding:55px 16px 85px}.legalHero{padding-top:42px}.legalHero h1{font-size:42px}.legalFooter{flex-direction:column;gap:5px}}
    `}</style>
  );
}

