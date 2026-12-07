import {bookingSettings,bookingSettingsPayload} from "../components/BookingSettingsFields";
import {invoiceHtml} from "./invoiceDocument";

test("accommodation settings keep currency, times and capacity",()=>{
 const values=bookingSettings("stay",{currency:"RSD",check_in_time:"15:00:00",booking_capacity:2});
 expect(values.check_in_time).toBe("15:00");
 expect(bookingSettingsPayload("stay",values)).toMatchObject({currency:"RSD",booking_capacity:2,min_nights:1,check_in_time:"15:00"});
});
test("unit inherits missing currency and time and validates integer values",()=>{
 expect(bookingSettingsPayload("unit",bookingSettings("unit",{}))).toMatchObject({currency:null,check_in_time:null,min_nights:null});
 expect(()=>bookingSettingsPayload("stay",{...bookingSettings("stay"),booking_capacity:"1.5"})).toThrow();
 expect(()=>bookingSettingsPayload("stay",{...bookingSettings("stay"),min_nights:"3",max_nights:"2"})).toThrow();
});
test("validates rental pricing rules and time zone",()=>{
 expect(bookingSettingsPayload("offer",{...bookingSettings("offer"),currency:"RSD",pricing_unit:"per_hour",capacity_mode:"independent"})).toMatchObject({currency:"RSD",pricing_unit:"per_hour",capacity_mode:"independent"});
 expect(()=>bookingSettingsPayload("offer",{...bookingSettings("offer"),booking_timezone:"Europe/Invalid"})).toThrow();
 expect(()=>bookingSettingsPayload("offer",{...bookingSettings("offer"),pricing_unit:"unknown"})).toThrow();
});
test("document escapes all customer data and records invoice with payment instructions",()=>{
 const html=invoiceHtml({invoice_number:"A<1",status:"issued",currency:"RSD",total_commission:200,paid_amount:20,remaining_amount:180,issuer_snapshot:{legal_name:"Test <script>alert(1)</script>",bank_name:"Test bank",bank_account:"Test & only"},recipient_snapshot:{legal_name:"Guest"},items:[{booking_number:4,title:"<img src=x onerror=alert(1)>",booking_amount:2000,commission_rate:10,commission_amount:200}]});
 expect(html).not.toContain("<script>alert(1)</script>");
 expect(html).not.toContain("<img src=x");
 expect(html).toContain("&lt;script&gt;");
 expect(html).toContain("Test &amp; only");
 expect(html).toContain("Instrukcije za uplatu");
 expect(html).toContain("180,00 RSD");
});
test("draft and cancelled documents never show payment instructions",()=>{
 for (const status of ["draft","cancelled"]){
  const html=invoiceHtml({status,currency:"EUR",issuer_snapshot:{bank_account:"SECRET BANK ACCOUNT"}});
  expect(html).not.toContain("Instrukcije za uplatu");
  expect(html).not.toContain("SECRET BANK ACCOUNT");
  expect(html).toContain("nije za uplatu");
 }
});
