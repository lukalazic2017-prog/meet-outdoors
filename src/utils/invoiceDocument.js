import {financeDate} from "./financeDates";
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const money=(v,c)=>esc(Number(v||0).toLocaleString("sr-Latn-RS",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+c);
const date=v=>v?esc(financeDate(v)):"—";
const party=d=>d?["legal_name","address","country","tax_id","registration_number","email"].map((k,i)=>d[k]?"<div>"+(i===3?"PIB: ":i===4?"Matični broj: ":"")+esc(d[k])+"</div>":"").join(""):"<p>Podaci nisu uneti.</p>";
export function invoiceHtml(i){
 const c=i.currency||"EUR", draft=i.status==="draft", cancelled=i.status==="cancelled", paid=i.status==="paid";
 const rows=(i.items||[]).map(x=>"<tr><td>"+esc(x.booking_number)+"</td><td>"+date(x.completed_at)+"</td><td>"+esc(x.title||x.booking_category||"Rezervacija")+"</td><td>"+money(x.booking_amount,c)+"</td><td>"+esc(x.commission_rate)+"%</td><td>"+money(x.commission_amount,c)+"</td></tr>").join("");
 const payments=(i.payments||[]).map(x=>"<tr><td>"+date(x.paid_at)+"</td><td>"+esc(x.reference)+"</td><td>"+money(x.amount,c)+"</td></tr>").join("");
 return `<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MeetOutdoors — ${esc(i.invoice_number||"Nacrt")}</title><style>
 @page{size:A4;margin:17mm}body{font:14px/1.55 Arial,sans-serif;color:#173c32;max-width:820px;margin:28px auto;padding:0 20px}h1{font-size:27px;margin:6px 0}h2{font-size:17px;margin:14px 0 8px}.brand{font:700 31px Georgia,serif;color:#173c32;letter-spacing:-1px}.header{border-bottom:3px solid #173c32;padding-bottom:18px}.muted{color:#627267}.columns{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:22px 0}table{border-collapse:collapse;width:100%;margin:12px 0}td,th{padding:9px;border-bottom:1px solid #dce6df;text-align:left;font-size:12px;overflow-wrap:anywhere}th{background:#f0f5f2}tr{break-inside:avoid}.total{padding:14px;background:#edf3ee;border-radius:8px;font-size:18px}.alert{color:#a32925;font-weight:700}.toolbar{display:flex;gap:8px;margin:14px 0}button{border:0;background:#173c32;color:white;padding:10px 14px;border-radius:6px;cursor:pointer}@media print{.toolbar{display:none}body{margin:0;padding:0;max-width:none}.columns{break-inside:avoid}}
 </style></head><body><div class="toolbar"><button onclick="window.print()">Štampaj / Sačuvaj kao PDF</button><button onclick="window.close()">Zatvori</button></div>
 <div class="header"><div class="brand">MeetOutdoors</div><h1>${draft?"Nacrt mesečnog obračuna":"Mesečni obračun provizije"}</h1><div>Broj: ${esc(i.invoice_number||"—")} · Period: ${esc(String(i.billing_month||"").slice(0,7))}</div><div>Datum izdavanja: ${date(i.issued_at)} · Rok uplate: ${date(i.due_date)}</div></div>
 ${paid?'<p class="alert" style="color:#176344">PLAĆENO — dugovanje je izmireno.</p>':i.status==="overdue"?'<p class="alert">DOSPELO — rok uplate je istekao.</p>':""}
 ${draft||cancelled?'<p class="alert">'+(draft?"NACRT — nije za uplatu.":"STORNIRANO — nije za uplatu. "+esc(i.void_reason))+"</p>":""}
 <div class="columns"><div><h2>Izdavalac</h2>${party(i.issuer_snapshot)}</div><div><h2>Primalac</h2>${party(i.recipient_snapshot)}</div></div>
 <h2>Realizovane rezervacije</h2><table><thead><tr><th>Br.</th><th>Datum</th><th>Ponuda</th><th>Promet</th><th>Stopa</th><th>Provizija</th></tr></thead><tbody>${rows}</tbody></table>
 <p>Ukupno realizovanih: ${esc(i.completed_bookings)} · Bez provizije: ${esc(i.free_bookings)}</p><p>Promet: ${money(i.total_booking_amount,c)}</p>
 <div class="total"><strong>Provizija: ${money(i.total_commission,c)}</strong><div>Uplaćeno: ${money(i.paid_amount,c)} · Preostalo: ${money(i.remaining_amount,c)}</div></div>
 ${!draft&&!cancelled&&!paid&&Number(i.remaining_amount)>0&&i.issuer_snapshot?`<h2>Instrukcije za uplatu</h2><div>Primalac: ${esc(i.issuer_snapshot.legal_name)}</div><div>Banka: ${esc(i.issuer_snapshot.bank_name)}</div><div>Račun / IBAN: ${esc(i.issuer_snapshot.bank_account)}</div><div>Referenca: ${esc(i.invoice_number)}</div><div>${esc(i.issuer_snapshot.payment_instructions||"")}</div>`:""}
 ${payments?"<h2>Evidentirane uplate</h2><table><thead><tr><th>Datum</th><th>Referenca</th><th>Iznos</th></tr></thead><tbody>"+payments+"</tbody></table>":""}
 <p class="muted">Dokument je izvod iz MeetOutdoors evidencije. Za zvaničnu poresku/fiskalnu fakturu i tolerancije obračuna primenjuje se računovodstveni postupak izdavaoca.</p></body></html>`;
}
