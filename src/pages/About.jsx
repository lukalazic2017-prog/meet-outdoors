import { Link } from "react-router-dom";
import { useLanguage } from "../i18n";
import { useAuth } from "../context/AuthContext";
import "./About.css";

const copy = {
  sr: {
    label:"O nama", heading:"Priroda nas povezuje.", lead:"Mi povezujemo ljude koji žele da je dožive.", intro:"MeetOutdoors je platforma za otkrivanje prirode, pronalaženje lokalnih domaćina i planiranje autentičnih outdoor iskustava — od prve ideje do rezervacije.",
    storyLabel:"01 / NAŠA PRIČA", storyTitle:"Sve počinje željom da izađemo napolje.", story:["Koliko puta smo želeli da odemo negde u prirodu, a nismo znali odakle da krenemo, kome da se obratimo ili kako da pronađemo pravo iskustvo? Upravo iz te potrebe nastao je MeetOutdoors.","Verujemo da se najlepša sećanja ne stvaraju pred ekranom. Zato gradimo mesto na kojem tehnologija pomaže ljudima da provedu više vremena napolju, upoznaju lokalne domaćine i otkriju ono što ih okružuje."],
    mission:"Naša misija", missionText:"Da istraživanje prirode učinimo jednostavnijim i povežemo ljude sa onima koji najbolje poznaju svoj kraj.",
    vision:"Naša vizija", visionText:"Da iz Srbije izgradimo prepoznatljivu regionalnu outdoor zajednicu u kojoj lokalno znanje, autentična iskustva i odgovorno istraživanje imaju svoje mesto.",
    offerLabel:"02 / ŠTA RADIMO", offerTitle:"Jedno mesto. Mnogo mogućnosti.", offers:[["Avanture","Pronađi organizovane ture, vodiče i aktivnosti.","/events"],["Smeštaj","Otkrij mesta za odmor u prirodi.","/stays"],["Usluge i oprema","Pronađi lokalne usluge i opremu za iznajmljivanje.","/hosts"],["Explore mapa","Istraži mesta, sačuvaj lokacije i planiraj sledeći izlazak.","/explore"],["Marketplace","Objavi šta želiš i primi ponude relevantnih domaćina.","/marketplace"]],
    valuesLabel:"03 / NAŠE VREDNOSTI", valuesTitle:"Važno je kako istražujemo.", values:[["Poverenje","Jasne informacije, odgovorna komunikacija i poštovanje dogovora."],["Bezbednost","Informisane odluke i poštovanje uputstava i pravila domaćina."],["Autentičnost","Podrška lokalnim ljudima, njihovom znanju i stvarnim iskustvima."],["Poštovanje prirode","Čuvanje mesta koja posećujemo, za nas i generacije posle nas."]],
    roleTitle:"Naša uloga", roleText:"MeetOutdoors povezuje korisnike i nezavisne domaćine, olakšava pronalaženje ponuda i evidentiranje rezervacija. Domaćini organizuju i pružaju svoje usluge; korisnik plaća direktno domaćinu. Outdoor aktivnosti nose rizike, zato se informiši i proceni svoju spremnost.", terms:"Uslovi korišćenja", safety:"Bezbednosna pravila",
    joinLabel:"04 / ZAJEDNO NAPRED", joinTitle:"Prave avanture. Pravi ljudi.", joinText:"Bilo da tražiš sledeće iskustvo ili želiš da svoj kraj predstaviš drugima, dobrodošao si u MeetOutdoors.", explore:"Istraži ponude", host:"Postani domaćin", dashboard:"Poslovni panel", contact:"Kontakt i saradnja", contactText:"Za pitanja, ideje i poslovnu saradnju, piši nam.", back:"Početna", slogan:"ISTRAŽI. DOŽIVI. PAMTI."
  },
  en: {
    label:"About us", heading:"Nature brings us together.", lead:"We connect people who want to experience it.", intro:"MeetOutdoors is a platform for discovering nature, finding local hosts and planning authentic outdoor experiences — from the first idea to a booking.",
    storyLabel:"01 / OUR STORY", storyTitle:"It all starts with a wish to get outside.", story:["How often have we wanted to spend time in nature without knowing where to start, who to contact or how to find the right experience? MeetOutdoors grew out of that need.","We believe the best memories are made away from screens. We are building a place where technology helps people spend more time outdoors, meet local hosts and discover what surrounds them."],
    mission:"Our mission", missionText:"To make exploring nature simpler and connect people with those who know their local area best.",
    vision:"Our vision", visionText:"To build a recognizable regional outdoor community from Serbia, where local knowledge, authentic experiences and responsible exploration have a place.",
    offerLabel:"02 / WHAT WE DO", offerTitle:"One place. Many possibilities.", offers:[["Adventures","Find organized tours, guides and activities.","/events"],["Accommodation","Discover places to stay in nature.","/stays"],["Services and equipment","Find local services and equipment rentals.","/hosts"],["Explore map","Discover places, save locations and plan your next outing.","/explore"],["Marketplace","Tell us what you want and receive offers from relevant hosts.","/marketplace"]],
    valuesLabel:"03 / OUR VALUES", valuesTitle:"How we explore matters.", values:[["Trust","Clear information, responsible communication and respect for agreements."],["Safety","Informed decisions and respect for host instructions and rules."],["Authenticity","Supporting local people, their knowledge and genuine experiences."],["Respect for nature","Protecting the places we visit, for ourselves and future generations."]],
    roleTitle:"Our role", roleText:"MeetOutdoors connects users and independent hosts, helping them discover offers and record bookings. Hosts organize and provide their own services; users pay hosts directly. Outdoor activities involve risks, so stay informed and assess your readiness.", terms:"Terms of use", safety:"Safety rules",
    joinLabel:"04 / MOVING FORWARD TOGETHER", joinTitle:"Real adventures. Real people.", joinText:"Whether you are looking for your next experience or want to introduce others to your local area, you are welcome at MeetOutdoors.", explore:"Explore offers", host:"Become a host", dashboard:"Host dashboard", contact:"Contact and partnerships", contactText:"Get in touch with questions, ideas or partnership proposals.", back:"Home", slogan:"EXPLORE. EXPERIENCE. REMEMBER."
  },
  de: {
    label:"Über uns", heading:"Die Natur verbindet uns.", lead:"Wir verbinden Menschen, die sie erleben möchten.", intro:"MeetOutdoors ist eine Plattform, um die Natur zu entdecken, lokale Gastgeber zu finden und authentische Outdoor-Erlebnisse zu planen — von der ersten Idee bis zur Buchung.",
    storyLabel:"01 / UNSERE GESCHICHTE", storyTitle:"Alles beginnt mit dem Wunsch, nach draußen zu gehen.", story:["Wie oft wollten wir Zeit in der Natur verbringen, ohne zu wissen, wo wir anfangen, an wen wir uns wenden oder wie wir das passende Erlebnis finden sollten? Aus diesem Bedürfnis entstand MeetOutdoors.","Wir glauben, dass die schönsten Erinnerungen abseits von Bildschirmen entstehen. Deshalb schaffen wir einen Ort, an dem Technologie Menschen hilft, mehr Zeit draußen zu verbringen, lokale Gastgeber kennenzulernen und ihre Umgebung zu entdecken."],
    mission:"Unsere Mission", missionText:"Die Erkundung der Natur einfacher machen und Menschen mit denen verbinden, die ihre Region am besten kennen.",
    vision:"Unsere Vision", visionText:"Von Serbien aus eine bekannte regionale Outdoor-Gemeinschaft aufzubauen, in der lokales Wissen, authentische Erlebnisse und verantwortungsvolles Entdecken ihren Platz haben.",
    offerLabel:"02 / WAS WIR TUN", offerTitle:"Ein Ort. Viele Möglichkeiten.", offers:[["Abenteuer","Finde organisierte Touren, Guides und Aktivitäten.","/events"],["Unterkünfte","Entdecke Unterkünfte in der Natur.","/stays"],["Dienstleistungen und Ausrüstung","Finde lokale Dienstleistungen und Mietausrüstung.","/hosts"],["Entdeckerkarte","Entdecke Orte, speichere Standorte und plane deinen nächsten Ausflug.","/explore"],["Marktplatz","Beschreibe deinen Wunsch und erhalte Angebote passender Gastgeber.","/marketplace"]],
    valuesLabel:"03 / UNSERE WERTE", valuesTitle:"Wie wir die Natur erkunden, zählt.", values:[["Vertrauen","Klare Informationen, verantwortungsvolle Kommunikation und Einhaltung von Vereinbarungen."],["Sicherheit","Informierte Entscheidungen und Beachtung der Anweisungen und Regeln der Gastgeber."],["Authentizität","Unterstützung lokaler Menschen, ihres Wissens und echter Erlebnisse."],["Respekt vor der Natur","Die besuchten Orte für uns und zukünftige Generationen bewahren."]],
    roleTitle:"Unsere Rolle", roleText:"MeetOutdoors verbindet Nutzer und unabhängige Gastgeber und erleichtert die Suche nach Angeboten sowie die Erfassung von Buchungen. Gastgeber organisieren und erbringen ihre eigenen Leistungen; Nutzer bezahlen direkt beim Gastgeber. Outdoor-Aktivitäten bergen Risiken. Informiere dich und schätze deine Bereitschaft ein.", terms:"Nutzungsbedingungen", safety:"Sicherheitsregeln",
    joinLabel:"04 / GEMEINSAM VORAN", joinTitle:"Echte Abenteuer. Echte Menschen.", joinText:"Ob du dein nächstes Erlebnis suchst oder anderen deine Region zeigen möchtest — bei MeetOutdoors bist du willkommen.", explore:"Angebote entdecken", host:"Gastgeber werden", dashboard:"Gastgeberbereich", contact:"Kontakt und Partnerschaften", contactText:"Schreib uns bei Fragen, Ideen oder Kooperationsvorschlägen.", back:"Startseite", slogan:"ENTDECKEN. ERLEBEN. ERINNERN."
  }
};

const founderCopy = {
  sr: {label:"OSNIVAČ", role:"Osnivač i CEO", heading:"Tehnologija koja nas vraća prirodi.", text:"MeetOutdoors je nastao iz ljubavi prema prirodi i želje da ljudima olakšamo put do autentičnih iskustava. Naš cilj je da tehnologija ne udaljava ljude od prirode, već da ih prirodi približava.", alt:"Luka Lazić na skijanju", photoNote:"Digitalno obrađena fotografija"},
  en: {label:"FOUNDER", role:"Founder & CEO", heading:"Technology that brings us back to nature.", text:"MeetOutdoors grew out of a love for nature and a desire to make authentic experiences easier to find. Our goal is for technology to bring people closer to nature, rather than take them away from it.", alt:"Luka Lazić skiing", photoNote:"Digitally edited photograph"},
  de: {label:"GRÜNDER", role:"Gründer & CEO", heading:"Technologie, die uns zurück zur Natur bringt.", text:"MeetOutdoors entstand aus der Liebe zur Natur und dem Wunsch, authentische Erlebnisse leichter zugänglich zu machen. Unser Ziel ist es, Menschen durch Technologie der Natur näherzubringen, statt sie von ihr zu entfernen.", alt:"Luka Lazić beim Skifahren", photoNote:"Digital bearbeitetes Foto"}
};

function FounderSection({language}) {
  const f = founderCopy[language] || founderCopy.sr;
  return <section className="moAboutFounder" aria-labelledby="mo-founder-name">
    <figure className="moAboutFounderPhoto">
      <img src="/founder-luka.webp" alt={f.alt} width="800" height="1000" loading="lazy" decoding="async" />
      <figcaption>{f.photoNote}</figcaption>
    </figure>
    <div className="moAboutFounderText">
      <p className="moAboutKicker">{f.label} / MEETOUTDOORS</p>
      <h2 id="mo-founder-name">Luka Lazić</h2>
      <p className="moAboutFounderRole">{f.role}</p>
      <h3>{f.heading}</h3>
      <p>{f.text}</p>
    </div>
  </section>;
}

export default function About() {
  const { language } = useLanguage();
  const { profile } = useAuth();
  const c = copy[language] || copy.sr;
  return <main className="moAbout">
    <header className="moAboutHero">
      <div className="moAboutWrap">
        <Link className="moAboutBack" to="/">← {c.back}</Link>
        <p className="moAboutKicker">MEETOUTDOORS / {c.label}</p>
        <h1>{c.heading}<span>{c.lead}</span></h1>
        <p className="moAboutIntro">{c.intro}</p>
        <div className="moAboutActions"><Link className="moAboutButton moAboutPrimary" to="/explore">{c.explore} <span aria-hidden="true">↗</span></Link><a className="moAboutButton moAboutOutline" href="#mo-about-story">{c.storyLabel.slice(5)} <span aria-hidden="true">↓</span></a></div>
      </div>
      <p className="moAboutSlogan">{c.slogan}</p>
    </header>
    <div className="moAboutWrap">
      <section id="mo-about-story" className="moAboutSection moAboutStory">
        <div><p className="moAboutKicker">{c.storyLabel}</p><h2>{c.storyTitle}</h2></div>
        <div>{c.story.map(p=><p key={p}>{p}</p>)}</div>
      </section>
      <div className="moAboutPair">{[[c.mission,c.missionText],[c.vision,c.visionText]].map(([title,body],i)=><article className="moAboutPanel" key={title}><span aria-hidden="true">0{i+1}</span><h3>{title}</h3><p>{body}</p></article>)}</div>
      <section className="moAboutSection">
        <p className="moAboutKicker">{c.offerLabel}</p><h2>{c.offerTitle}</h2>
        <div className="moAboutOffers">{c.offers.map(([title,body,to],i)=><Link key={to} to={to} className="moAboutOffer"><span className="moAboutNumber">0{i+1}</span><div><h3>{title}</h3><p>{body}</p></div><span aria-hidden="true">↗</span></Link>)}</div>
      </section>
      <section className="moAboutSection">
        <p className="moAboutKicker">{c.valuesLabel}</p><h2>{c.valuesTitle}</h2>
        <div className="moAboutValues">{c.values.map(([title,body])=><article className="moAboutValue" key={title}><h3>{title}</h3><p>{body}</p></article>)}</div>
      </section>
      <aside className="moAboutRole"><h2>{c.roleTitle}</h2><p>{c.roleText}</p><div><Link to="/terms">{c.terms} ↗</Link><Link to="/safety">{c.safety} ↗</Link></div></aside>
      <FounderSection language={language} />
      <section className="moAboutJoin"><p className="moAboutKicker">{c.joinLabel}</p><h2>{c.joinTitle}</h2><p>{c.joinText}</p><div className="moAboutActions"><Link className="moAboutButton moAboutPrimary" to="/events">{c.explore} ↗</Link>{profile?.role==="host"?<Link className="moAboutButton moAboutOutline" to="/dashboard">{c.dashboard} ↗</Link>:!profile?<Link className="moAboutButton moAboutOutline" to="/signup?role=host">{c.host} ↗</Link>:null}</div></section>
      <footer className="moAboutContact"><div><h2>{c.contact}</h2><p>{c.contactText}</p><a href="mailto:infomeetoutdoors@gmail.com">infomeetoutdoors@gmail.com</a></div><div><strong>MeetOutdoors</strong><p>{c.slogan}</p><Link to="/">{c.back} ↗</Link></div></footer>
    </div>
  </main>;
}
