import {Link} from "react-router-dom";
import {Localized} from "../i18n";

export function ProviderRoleNotice(){
 return <aside style={{border:"1px solid #dce5df",borderRadius:12,padding:12,margin:"12px 0",background:"#f5f8f4",color:"#294537",fontSize:13,lineHeight:1.55}}><strong><Localized text="Informacije o pružaocu usluge"/></strong><p style={{margin:"6px 0"}}><Localized text="Podatke o ponudi dostavlja domaćin. MeetOutdoors ne potvrđuje automatski identitet, licence, stručnost, osiguranje ili bezbednost aktivnosti. Pre rezervacije informiši se o pružaocu usluge i uslovima učešća."/></p><Link to="/safety"><Localized text="Bezbednosna pravila"/></Link></aside>;
}

export default function BookingRoleNotice({accepted,onChange,providerName}){
 return <aside style={{border:"1px solid #dce5df",borderRadius:12,padding:12,background:"#f5f8f4",color:"#294537",fontSize:13,lineHeight:1.55}}>
 <strong><Localized text="Važno pre rezervacije"/></strong>{providerName&&<p style={{margin:"6px 0"}}><Localized text="Pružalac usluge"/>: <b>{providerName}</b></p>}
 <p style={{margin:"6px 0"}}><Localized text="Uslugu pruža navedeni nezavisni domaćin. On određuje uslove i odgovara za izvršenje usluge, zakonske dozvole, kvalifikacije, opremu i bezbednost u skladu sa zakonom. Plaćanje se vrši direktno domaćinu. MeetOutdoors omogućava rezervaciju i podršku u vezi sa platformom."/></p>
 <p style={{margin:"6px 0"}}><Localized text="Aktivnosti u prirodi mogu uključivati rizik od povrede. Pre rezervacije proveri potrebne dozvole, osiguranje i uslove učešća. Ovo obaveštenje ne ograničava zakonska prava korisnika niti odgovornost platforme za sopstvene propuste."/></p>
 <p style={{margin:"6px 0"}}><Link to="/terms" target="_blank" rel="noopener noreferrer"><Localized text="Uslovi korišćenja"/></Link> · <Link to="/privacy" target="_blank" rel="noopener noreferrer"><Localized text="Politika privatnosti"/></Link> · <Link to="/safety" target="_blank" rel="noopener noreferrer"><Localized text="Bezbednosna pravila"/></Link></p>
 <label style={{display:"flex",alignItems:"flex-start",gap:9}}><input type="checkbox" required checked={accepted} onChange={e=>onChange(e.target.checked)}/><span><Localized text="Upoznat/a sam sa ulogom platforme i domaćina i informacijama o rizicima. Razumem da se ime, telefon i mejl prosleđuju domaćinu ove ponude radi obrade zahteva i rezervacije."/></span></label></aside>;
}
