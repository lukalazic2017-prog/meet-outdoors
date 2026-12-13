import {useEffect} from "react";
import {supabase} from "../supabaseClient";
import {useAuth} from "../context/AuthContext";
import {hasAnalyticsConsent} from "./CookieConsent";
export default function ListingViewSignal({category,listingId}){
 const {user}=useAuth();
 useEffect(()=>{if(!user?.id||!listingId)return undefined;let live=true;let sent=false;
 const report=()=>{if(!live||sent||!hasAnalyticsConsent()||document.visibilityState!=="visible")return;sent=true;supabase.rpc("record_listing_view",{p_category:category,p_listing:listingId,p_consent:true}).then(({error})=>{if(error)sent=false;}).catch(()=>{sent=false;});};
 const timer=setTimeout(report,1200);window.addEventListener("meetoutdoors:cookie-consent",report);document.addEventListener("visibilitychange",report);
 return()=>{live=false;clearTimeout(timer);window.removeEventListener("meetoutdoors:cookie-consent",report);document.removeEventListener("visibilitychange",report);};
 },[category,listingId,user?.id]);return null;
}
