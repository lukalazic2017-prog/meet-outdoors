// Billing periods use the same calendar as the database (Europe/Belgrade).
export function financeDate(value = new Date()) {
  if(typeof value==="string" && /^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return "";
  return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Belgrade",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
}
export function previousBillingMonth(now = new Date()) {
  const [year,month]=financeDate(now).split("-").map(Number);
  return month===1?(year-1)+"-12":year+"-"+String(month-1).padStart(2,"0");
}
export function effectiveInvoiceStatus(invoice, today = financeDate()) {
  return invoice.status==="issued" && invoice.due_date && invoice.due_date<today?"overdue":invoice.status;
}
