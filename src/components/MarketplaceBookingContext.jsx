import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import {supabase} from "../supabaseClient";
export function useMarketplaceBooking(responseId,userId){
 const [state,setState]=useState({key:"",data:null,error:""});
 const key=String(responseId||"")+":"+String(userId||"");
 useEffect(()=>{let active=true;if(!responseId||!userId)return;
 supabase.rpc("get_marketplace_booking_context",{p_response_id:responseId}).then(({data,error})=>{if(active)setState({key,data:error?null:data,error:error?.message||(!data?"Dogovor nije dostupan.":"")});},()=>{if(active)setState({key,data:null,error:"Dogovor trenutno nije dostupan."});});
 return()=>{active=false;};},[key,responseId,userId]);
 return {data:state.key===key?state.data:null,error:state.key===key?state.error:""};
}
export function marketplacePriceMatches(context,packageId,guests,quote){
 return !!context?.ready&&context.party==="guest"&&context.package_id===packageId&&Number(context.guests)===Number(guests)&&!!quote&&Number(context.total)===Number(quote.total)&&context.currency===quote.currency;
}
export function MarketplaceBookingNotice({context,error,quote,packageId,guests}){
 if(error)return <p role="alert">{error}</p>;
 if(!context)return <p role="status">Proveravamo prihvaćeni dogovor…</p>;
 if(context.booking_id)return <p role="status">Rezervacija je već povezana sa dogovorom. <Link to="/my-bookings">Moje rezervacije</Link></p>;
 if(!context.ready||context.party!=="guest")return <p role="alert">{context.reason||"Dogovor nije dostupan za rezervaciju."}</p>;
 return <div style={{padding:12,borderRadius:12,background:"#f2f6f3"}}><strong>Marketplace · prihvaćeni dogovor</strong><p>{context.guests} osoba · Dogovorena ukupna cena: {context.total} {context.currency}</p><small>{context.start_date||"Fleksibilno"} – {context.end_date||"Fleksibilno"}. Izaberite termin i proverite konačnu cenu. Dogovor sam po sebi ne čuva kapacitet.</small>{quote&&!marketplacePriceMatches(context,packageId,guests,quote)&&<p role="alert">Cena, valuta, ponuda ili broj osoba ne odgovaraju dogovoru. Rezervacija se ne može potvrditi po promenjenim uslovima.</p>}</div>;
}
