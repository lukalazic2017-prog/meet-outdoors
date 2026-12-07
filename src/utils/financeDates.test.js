import {financeDate,previousBillingMonth,effectiveInvoiceStatus} from "./financeDates";
import {invoiceHtml} from "./invoiceDocument";

test("billing month and dates use Belgrade calendar across midnight and year rollover",()=>{
 expect(financeDate("2026-12-31T23:30:00Z")).toBe("2027-01-01");
 expect(previousBillingMonth(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12");
 expect(previousBillingMonth(new Date("2026-12-01T00:00:00Z"))).toBe("2026-11");
 expect(financeDate("2026-12-07")).toBe("2026-12-07");
});
test("overdue display works without cron and never changes settled states",()=>{
 expect(effectiveInvoiceStatus({status:"issued",due_date:"2026-12-06"},"2026-12-07")).toBe("overdue");
 expect(effectiveInvoiceStatus({status:"issued",due_date:"2026-12-07"},"2026-12-07")).toBe("issued");
 expect(effectiveInvoiceStatus({status:"paid",due_date:"2026-12-06"},"2026-12-07")).toBe("paid");
});
test("settled documents show payment confirmation and no bank instructions",()=>{
 const html=invoiceHtml({status:"paid",currency:"EUR",remaining_amount:0,issuer_snapshot:{bank_account:"BANK ACCOUNT"},payments:[{paid_at:"2026-12-06T23:00:00Z",amount:10,reference:"BANK-ID"}]});
 expect(html).toContain("PLAĆENO");
 expect(html).toContain("2026-12-07");
 expect(html).not.toContain("BANK ACCOUNT");
 expect(html).not.toContain("Instrukcije za uplatu");
});
