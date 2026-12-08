// Shared Marketplace rules: the database stores a price per person, never a group price.
export const demandCategories = [
  {id:"adventure",title:"Avantura",description:"Ture, planinarenje, rafting",icon:"mountain"},
  {id:"accommodation",title:"Smeštaj",description:"Vikendice, kampovi, prenoćišta",icon:"house"},
  {id:"service",title:"Usluga",description:"Vodiči, instruktori, prevoz",icon:"compass"},
  {id:"rental",title:"Iznajmljivanje",description:"Bicikli, kajaci, oprema",icon:"backpack"},
  {id:"mixed",title:"Avantura + smeštaj",description:"Kompletan outdoor doživljaj",icon:"layers"},
];
export const groupBudget = (price, people) => {
  if (price == null || price === "" || !Number.isFinite(Number(price)) || Number(price)<0 || !Number.isInteger(Number(people)) || Number(people)<1) return null;
  return Math.round((Number(price)*Number(people)+Number.EPSILON)*100)/100;
};
export const displayMoney = (value,currency="RSD") => {
  if(value==null||value===""||!Number.isFinite(Number(value))) return "Po dogovoru";
  try {return new Intl.NumberFormat("sr-Latn-RS",{style:"currency",currency:currency||"RSD",minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(value));}
  catch {return `${Number(value).toLocaleString("sr-Latn-RS")} ${currency||"RSD"}`;}
};
export function demandValidation(form,step=3) {
  if(!demandCategories.some(c=>c.id===form.type))return "Izaberi vrstu potražnje.";
  if(form.type!=="accommodation"&&!form.activity?.trim())return "Unesi šta tačno tražiš.";
  if((form.activity||"").length>300||(form.location||"").length>300)return "Naslov i lokacija mogu imati najviše 300 karaktera.";
  if(step===1)return "";
  if(form.start&&form.end&&form.end<form.start)return "Datum završetka ne može biti pre početka.";
  if(!Number.isInteger(Number(form.people))||Number(form.people)<1||Number(form.people)>1000)return "Broj osoba mora biti između 1 i 1000.";
  if(form.budget!==""&&form.budget!=null&&(!Number.isFinite(Number(form.budget))||Number(form.budget)<0))return "Unesi ispravan budžet.";
  if(!["RSD","EUR","USD"].includes(form.currency))return "Izaberi valutu.";
  if((form.notes||"").length>5000)return "Dodatni detalji mogu imati najviše 5000 karaktera.";
  return "";
}
export function linkedListingPath(pkg) {
  if(!pkg)return null;
  if(pkg.event_id!=null)return `/event/${pkg.event_id}`;
  if(pkg.accommodation_id!=null)return `/accommodation/${pkg.accommodation_id}`;
  if(pkg.offer_id!=null&&["rental","service"].includes(pkg.booking_category))return `/${pkg.booking_category}/${pkg.offer_id}`;
  return null;
}
export function compareOfferOrder(a,b,mode) {
  const priority={accepted:0,pending:1,rejected:2,withdrawn:3};
  const recent=()=>new Date(b.created_at)-new Date(a.created_at);
  if(mode==="priceLow"||mode==="priceHigh"){
    const aP=a.proposed_price==null?null:Number(a.proposed_price);
    const bP=b.proposed_price==null?null:Number(b.proposed_price);
    if(aP==null&&bP!=null)return 1;
    if(bP==null&&aP!=null)return -1;
    if(aP!=null&&bP!=null){
      const currency=(a.currency||"RSD").localeCompare(b.currency||"RSD");
      if(currency)return currency;
      if(aP!==bP)return mode==="priceLow"?aP-bP:bP-aP;
    }
  }
  if(mode==="newest")return recent();
  return (priority[a.status]??4)-(priority[b.status]??4)||recent();
}
export const DEMAND_NOTICE_TYPES=["adventure_demand","accommodation_demand","mixed_demand","service_demand","rental_demand"];
export const OFFER_NOTICE_TYPES=["adventure_offer","adventure_offer_accepted","adventure_offer_rejected","adventure_offer_updated","adventure_offer_withdrawn","adventure_demand_closed","marketplace_outcome_host","marketplace_outcome_user"];
export const isMarketplaceNotice=(n)=>DEMAND_NOTICE_TYPES.includes(n.type)||OFFER_NOTICE_TYPES.includes(n.type);
export function marketplaceNoticeMeta(n){
  if(!isMarketplaceNotice(n))return null;
  const title=(n.title||"").toLowerCase();
  if(n.type==="marketplace_outcome_host"||n.type==="marketplace_outcome_user")return {icon:title.includes("potvrđena")?"check":"clock",tone:title.includes("potvrđena")?"success":"offer",label:"Ishod dogovora",actionLabel:"Otvori dogovor",priority:title.includes("potvrđena")?"status":"action"};
  if(DEMAND_NOTICE_TYPES.includes(n.type))return {icon:"sparkle",tone:"adventure",label:({"accommodation_demand":"Potražnja za smeštajem","mixed_demand":"Kombinovana potražnja","service_demand":"Potražnja za uslugom","rental_demand":"Potražnja za opremom"})[n.type]||"Nova potražnja",actionLabel:"Otvori potražnju",priority:"action"};
  if(n.type==="adventure_offer_accepted")return {icon:"check",tone:"success",label:"Ponuda prihvaćena",actionLabel:"Otvori dogovor",priority:"status"};
  if(n.type==="adventure_demand_closed"||title.includes("zatvoren"))return {icon:"clock",tone:"neutral",label:"Potražnja zatvorena",actionLabel:"Pogledaj detalje",priority:"status"};
  if(n.type==="adventure_offer_rejected")return {icon:"alert",tone:"neutral",label:title.includes("izmenjena")?"Potražnja izmenjena":"Ponuda nije izabrana",actionLabel:"Otvori potražnju",priority:"status"};
  if(n.type==="adventure_offer_withdrawn"||title.includes("povučena"))return {icon:"x",tone:"neutral",label:"Ponuda povučena",actionLabel:"Pregled ponuda",priority:"status"};
  if(n.type==="adventure_offer"||n.type==="adventure_offer_updated")return {icon:"sparkle",tone:"offer",label:title.includes("izmenjena")||n.type==="adventure_offer_updated"?"Ponuda izmenjena":"Nova ponuda",actionLabel:"Pogledaj ponudu",priority:"action"};
  return null;
}
export function marketplaceNoticeTarget(n,role){
  if(!isMarketplaceNotice(n))return null;
  if(n.type==="marketplace_outcome_host")return n.adventure_intent_id?`/host/demand/${encodeURIComponent(n.adventure_intent_id)}`:"/my-offers";
  if(n.type==="marketplace_outcome_user")return n.adventure_intent_id?`/agent/request/${encodeURIComponent(n.adventure_intent_id)}`:"/my-requests";
  if(DEMAND_NOTICE_TYPES.includes(n.type)||["adventure_offer_accepted","adventure_offer_rejected","adventure_demand_closed"].includes(n.type)){
    return role==="host"?(n.adventure_intent_id?`/host/demand/${encodeURIComponent(n.adventure_intent_id)}`:"/marketplace"):null;
  }
  return n.adventure_intent_id?`/agent/request/${encodeURIComponent(n.adventure_intent_id)}`:"/my-requests";
}
