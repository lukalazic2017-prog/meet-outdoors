import { groupBudget, displayMoney, demandCategories, demandValidation, linkedListingPath, compareOfferOrder, marketplaceNoticeMeta, marketplaceNoticeTarget, DEMAND_NOTICE_TYPES } from "./marketplaceFlow";

test("group totals distinguish an undisclosed price from zero and preserve decimals",()=>{
 expect(groupBudget(null,3)).toBeNull();
 expect(groupBudget("",3)).toBeNull();
 expect(groupBudget(0,3)).toBe(0);
 expect(groupBudget("12.35",3)).toBe(37.05);
 expect(groupBudget(5,1.5)).toBeNull();
 expect(displayMoney(null)).toBe("Po dogovoru");
});
test("all five demand categories validate and limits reject invalid group sizes and dates",()=>{
 const form={activity:"Plan",people:"4",budget:"0",currency:"EUR"};
 expect(demandCategories).toHaveLength(5);
 demandCategories.forEach(c=>expect(demandValidation({...form,type:c.id})).toBe(""));
 expect(demandValidation({...form,type:"accommodation",activity:""})).toBe("");
 expect(demandValidation({...form,type:"service",activity:""})).not.toBe("");
 expect(demandValidation({...form,type:"rental",people:"1001"})).not.toBe("");
 expect(demandValidation({...form,type:"adventure",start:"2027-01-03",end:"2027-01-01"})).not.toBe("");
});
test("listing links use the associated record, not the package ID",()=>{
 expect(linkedListingPath({id:"p",event_id:123})).toBe("/event/123");
 expect(linkedListingPath({id:"p",accommodation_id:"a"})).toBe("/accommodation/a");
 expect(linkedListingPath({id:"p",booking_category:"service",offer_id:"s"})).toBe("/service/s");
 expect(linkedListingPath({id:"p",booking_category:"rental",offer_id:"r"})).toBe("/rental/r");
 expect(linkedListingPath({id:"p"})).toBeNull();
});
test("price order groups currencies and puts negotiable prices last",()=>{
 const rows=[{id:"d",proposed_price:null,currency:"EUR"},{id:"b",proposed_price:100,currency:"EUR"},{id:"c",proposed_price:1,currency:"RSD"},{id:"a",proposed_price:20,currency:"EUR"}];
 expect([...rows].sort((a,b)=>compareOfferOrder(a,b,"priceLow")).map(x=>x.id)).toEqual(["a","b","c","d"]);
 expect([...rows].sort((a,b)=>compareOfferOrder(a,b,"priceHigh")).map(x=>x.id)).toEqual(["b","a","c","d"]);
});
test("all marketplace notices link to the correct role-specific demand screen",()=>{
 for(const type of DEMAND_NOTICE_TYPES){
  const n={type,adventure_intent_id:"id"};
  expect(marketplaceNoticeTarget(n,"host")).toBe("/host/demand/id");
  expect(marketplaceNoticeMeta(n).priority).toBe("action");
 }
 for(const [type,title,label] of [["adventure_offer","Nova ponuda","Nova ponuda"],["adventure_offer","Ponuda je izmenjena","Ponuda izmenjena"],["adventure_offer","Ponuda je povučena","Ponuda povučena"]]){
  const n={type,title,adventure_intent_id:"id"};
  expect(marketplaceNoticeTarget(n,"user")).toBe("/agent/request/id");
  expect(marketplaceNoticeMeta(n).label).toBe(label);
 }
 expect(marketplaceNoticeTarget({type:"adventure_offer_accepted",adventure_intent_id:"id"},"host")).toBe("/host/demand/id");
 expect(marketplaceNoticeMeta({type:"booking_approved",title:"Rezervacija je zatvorena"})).toBeNull();
});
