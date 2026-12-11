import {useEffect,useState} from "react";
import {supabase} from "../supabaseClient";
export default function useBookingConfirmation(packageId,userId){
 const [state,setState]=useState({id:null,user:null,settings:null,error:""});
 const [revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;if(!packageId||!userId)return;supabase.rpc("get_booking_confirmation_setting",{p_package_id:packageId}).then(({data,error})=>{if(active)setState({id:packageId,user:userId,settings:data||null,error:error?.message||(!data?"Pravila rezervacije nisu dostupna.":"")});});return()=>{active=false;};},[packageId,userId,revision]);
 const current=state.id===packageId&&state.user===userId;
 return {settings:current?state.settings:null,error:current?state.error:"",reload:()=>{setState({id:null,user:null,settings:null,error:""});setRevision(v=>v+1);}};
}
