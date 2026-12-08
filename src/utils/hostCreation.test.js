import { adventureBookingPayload, listingPricePayload } from "./hostCreation";
import { bookingSettings, bookingSettingsPayload } from "../components/BookingSettingsFields";

const input = {bookingMode:"on_request",startDate:"",endDate:"",duration:"120",currency:"RSD",price:"0",minParticipants:"2",capacity:"8"};
test("on-request adventure has duration, explicit price and optional date boundaries",()=>{
  expect(adventureBookingPayload(input)).toEqual({booking_mode:"on_request",start_date:null,end_date:null,duration_minutes:120,currency:"RSD",price:0,min_participants:2,capacity:8});
  expect(adventureBookingPayload({...input,startDate:"2030-05-05T09:00"}).start_date).toBe(new Date("2030-05-05T09:00").toISOString());
});
test("fixed adventure requires future dates and stores no request duration",()=>{
  const fixed={...input,bookingMode:"fixed",startDate:"2030-05-05T09:00",endDate:"2030-05-05T11:00"};
  expect(adventureBookingPayload(fixed,Date.parse("2029-01-01")).duration_minutes).toBeNull();
  expect(()=>adventureBookingPayload({...fixed,endDate:""},0)).toThrow();
  expect(()=>adventureBookingPayload(fixed,Date.parse("2031-01-01"))).toThrow();
});
test.each([{price:""},{minParticipants:"0"},{capacity:"1"},{capacity:"2147483648"},{duration:"1.5"},{currency:"USD"},{endDate:"invalid"}])("invalid adventure booking %o",patch=>{
  expect(()=>adventureBookingPayload({...input,...patch})).toThrow();
});
test("stay exact price and guests, or nullable price on request",()=>{
  expect(listingPricePayload("stay",{max_guests:"4",price_per_night:"0"})).toEqual({max_guests:4,price_per_night:0,price_on_request:false});
  expect(listingPricePayload("stay",{max_guests:"",price_on_request:true})).toEqual({max_guests:null,price_per_night:null,price_on_request:true});
  expect(()=>listingPricePayload("stay",{max_guests:"3.5",price_on_request:true})).toThrow();
  expect(()=>listingPricePayload("stay",{max_guests:"",price_per_night:"10"})).toThrow();
});
test("services and rentals preserve price, currency, pricing unit and booking rules",()=>{
  expect(listingPricePayload("offer",{price_from:"30.50"})).toEqual({price_from:30.5,price_on_request:false});
  expect(listingPricePayload("offer",{price_on_request:true,price_from:"30"})).toEqual({price_from:null,price_on_request:true});
  expect(()=>listingPricePayload("offer",{price_from:""})).toThrow();
  expect(bookingSettingsPayload("offer",{...bookingSettings("offer"),currency:"RSD",pricing_unit:"per_hour",capacity_mode:"independent",min_booking_minutes:"60",max_booking_minutes:"120"})).toMatchObject({currency:"RSD",pricing_unit:"per_hour",capacity_mode:"independent",min_booking_minutes:60,max_booking_minutes:120});
  expect(()=>bookingSettingsPayload("offer",{...bookingSettings("offer"),min_booking_minutes:"120",max_booking_minutes:"60"})).toThrow();
});
test("stay booking rules and unit inheritance mirror nullable database fields",()=>{
  expect(bookingSettingsPayload("stay",{...bookingSettings("stay"),min_nights:"2",max_nights:"",check_in_time:"14:00"})).toMatchObject({min_nights:2,max_nights:null,check_in_time:"14:00",booking_timezone:"Europe/Belgrade"});
  expect(()=>bookingSettingsPayload("stay",{...bookingSettings("stay"),check_out_time:"25:01"})).toThrow();
  expect(()=>bookingSettingsPayload("stay",{...bookingSettings("stay"),booking_timezone:"Invalid/Zone"})).toThrow();
  expect(bookingSettingsPayload("unit",bookingSettings("unit"))).toMatchObject({currency:null,min_nights:null,check_in_time:null});
});
