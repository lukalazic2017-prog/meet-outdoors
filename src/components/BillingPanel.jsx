import React,{useCallback,useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
import {Localized} from "../i18n";

const fields = [
  ["legal_name","Ime i prezime / naziv firme",true],["address","Adresa za fakturisanje",true],["country","Država",true],
  ["tax_id","PIB / poreski identifikator",false],["registration_number","Matični / registracioni broj",false],["email","Email za fakturisanje",false],
];
const issuerFields=[["bank_name","Naziv banke",true],["bank_account","Račun / IBAN",true],["payment_instructions","Dodatna uputstva za uplatu",false]];
const style={border:"1px solid #ceddd4",padding:14,borderRadius:12,display:"grid",gap:12,minWidth:0};
const inputStyle={padding:10,border:"1px solid #b7ceca",borderRadius:8,minWidth:0,width:"100%",boxSizing:"border-box"};
export function BillingFields({value,setValue,issuer=false,disabled=false}){
 return <fieldset disabled={disabled} style={style}><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,210px),1fr))",gap:12}}>
 {fields.concat(issuer?issuerFields:[]).map(([key,label,required])=><label key={key} style={{display:"grid",gap:5}}><Localized text={label}/>{key==="payment_instructions"?<textarea style={inputStyle} maxLength={1000} value={value[key]||""} onChange={e=>setValue(v=>({...v,[key]:e.target.value}))}/>:<input style={inputStyle} type={key==="email"?"email":"text"} maxLength={300} required={required||(issuer&&key==="tax_id")} value={value[key]||""} onChange={e=>setValue(v=>({...v,[key]:e.target.value}))}/>}</label>)}
 </div></fieldset>;
}
export function HostBillingSetup(){
 const [setup,setSetup]=useState(null),[details,setDetails]=useState({}),[agree,setAgree]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc("get_my_host_booking_setup");if(error)throw error;setSetup(data);setDetails(data.billing_details||{});},[]);
 useEffect(()=>{load().catch(e=>setError(e.message));},[load]);
 async function save(action){setBusy(true);setError("");setNotice("");try{const {error}=await action();if(error)throw error;await load();setAgree(false);setNotice("Sačuvano.");}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="moFinance"><div className="moFinanceHead"><div><small><Localized text="REZERVACIJE I POSLOVANJE"/></small><h2><Localized text="Spremnost za rezervacije"/></h2></div><button type="button" disabled={busy} onClick={()=>load().catch(e=>setError(e.message))}><Localized text="Osveži"/></button></div>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!setup?<p><Localized text="Učitavanje podešavanja…"/></p>:<>
 <p><strong>{setup.can_receive_bookings?<Localized text="Spremni ste za rezervacije."/>:<Localized text="Rezervacije još nisu dostupne za vaš nalog."/>}</strong></p>
 <ul><li>{setup.profile_complete?<Localized text="✓ Profil je kompletiran."/>:<><Localized text="Dopunite profil."/> <Link to="/edit-profile"><Localized text="Uredi profil"/></Link></>}</li><li>{setup.commercial_accepted?<Localized text="✓ Komercijalni uslovi su prihvaćeni."/>:<Localized text="Potrebno je prihvatiti komercijalne uslove."/>}</li><li>{setup.billing_details?<Localized text="✓ Podaci za fakturisanje su sačuvani."/>:<Localized text="Unesite podatke za fakturisanje pre izdavanja računa."/>}</li></ul>
 <div style={{background:"#f2f6f3",padding:16,borderRadius:12,margin:"12px 0"}}><h3><Localized text="Komercijalni uslovi"/></h3><p><Localized text="Prve tri realizovane rezervacije po domaćinu su bez provizije, zbirno za avanture, smeštaj, usluge i iznajmljivanje. Svaka naredna realizovana rezervacija nosi proviziju od 10% ugovorene ukupne cene. Korisnik plaća direktno domaćinu. Provizija se obračunava mesečno po valuti, a rok za plaćanje izdatog obračuna je 15 dana. Otkazane, odbijene i nerealizovane rezervacije ne ulaze u obračun."/></p><p><Link to="/host-terms"><Localized text="Uslovi za domaćine"/></Link> · verzija {setup.commercial_version}</p>
 {!setup.commercial_accepted&&<><label style={{display:"flex",gap:8,alignItems:"flex-start"}}><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/> <Localized text="Pročitao/la sam i prihvatam komercijalne uslove."/></label><button type="button" disabled={busy||!agree} onClick={()=>save(()=>supabase.rpc("accept_host_commercial_terms",{p_version:setup.commercial_version}))}><Localized text="Prihvati uslove"/></button></>}
 </div>
 <form onSubmit={e=>{e.preventDefault();save(()=>supabase.rpc("save_my_host_billing",{p_details:details}));}}><h3><Localized text="Podaci za fakturisanje"/></h3><p><Localized text="Obračun se šalje na potvrđenu mejl adresu vašeg naloga."/></p><p><Localized text="Podaci nisu javni. Ime/naziv, adresa i država su obavezni; poreski podaci se unose ako su primenljivi."/></p><BillingFields value={details} setValue={setDetails} disabled={busy}/><button type="submit" disabled={busy} style={{marginTop:12}}><Localized text="Sačuvaj podatke za fakturisanje"/></button></form>
 </>}</section>;
}
export function AdminIssuerSetup(){
 const [currency,setCurrency]=useState("RSD"),[records,setRecords]=useState({}),[details,setDetails]=useState({}),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc("admin_get_invoice_issuers");if(error)throw error;setRecords(data||{});return data||{};},[]);
 useEffect(()=>{load().catch(e=>setMessage(e.message));},[load]);
 useEffect(()=>{setDetails(records[currency]||{});},[records,currency]);
 async function submit(e){e.preventDefault();setBusy(true);setMessage("");try{const {error}=await supabase.rpc("admin_save_invoice_issuer",{p_currency:currency,p_details:details});if(error)throw error;await load();setMessage("Podaci izdavaoca su sačuvani.");}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <details style={{padding:16,background:"#f2f6f3",borderRadius:14,marginBottom:16}}><summary style={{cursor:"pointer",fontWeight:700}}><Localized text="Podaci izdavaoca i instrukcije za uplatu"/></summary><p><Localized text="Pre izdavanja računa popunite stvarne podatke MeetOutdoors-a za odgovarajuću valutu. Podaci se zamrzavaju na izdatom dokumentu."/></p><form onSubmit={submit} style={{display:"grid",gap:12}}><label><Localized text="Valuta"/> <select disabled={busy} value={currency} onChange={e=>setCurrency(e.target.value)}><option>RSD</option><option>EUR</option></select></label><BillingFields value={details} setValue={setDetails} issuer disabled={busy}/><button type="submit" disabled={busy}><Localized text="Sačuvaj podatke izdavaoca"/></button></form>{message&&<p role="status">{message}</p>}</details>;
}
