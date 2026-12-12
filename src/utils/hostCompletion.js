export const HOST_COMPLETION_CHECKS = [
  ["confirmed_email", "Potvrđena e-mail adresa"],
  ["name", "Ime ili naziv i korisničko ime"],
  ["avatar", "Profilna fotografija"],
  ["cover", "Naslovna fotografija"],
  ["bio", "Opis domaćina (najmanje 80 znakova)"],
  ["location", "Grad, država i lokacija na mapi"],
  ["contact", "Kontakt telefon"],
  ["host_types", "Oblik poslovanja, delatnosti, ponude i aktivnosti"],
  ["legal", "Prihvaćeni uslovi i pravila"],
  ["active_offer", "Najmanje jedna aktivna ponuda"],
];
export function completionProgress(result) {
  if (!result || typeof result.complete !== "boolean" || !result.checks || !HOST_COMPLETION_CHECKS.every(([key])=>typeof result.checks[key]==="boolean")) return null;
  const checklist = HOST_COMPLETION_CHECKS.map(([key,label])=>({key,label,done:result.checks[key]===true}));
  const done = checklist.filter(item=>item.done).length;
  return { checklist, done, percent: Math.round(done / checklist.length * 100), complete: result.complete === true && done === checklist.length };
}
// Public RPC returns IDs only, no private contact, email or checklist details.
// Use batches to respect the server limit and fail closed if any request fails.
export async function fetchCompleteHostIds(supabase, ids) {
  const valid = [...new Set(ids.filter(Boolean))];
  const completed = new Set();
  for (let i=0;i<valid.length;i+=1000) {
    const batch=valid.slice(i,i+1000);
    const {data,error}=await supabase.rpc("get_host_completion_badges",{p_host_ids:batch});
    if (error) throw error;
    const allowed=new Set(batch);
    for (const row of data || []) if (allowed.has(row.host_id)) completed.add(row.host_id);
  }
  return completed;
}
export function isCurrentAdventure(event, now = Date.now()) {
  if (event.is_active !== true || event.status !== "active") return false;
  const cutoff=event.booking_mode==="on_request" ? event.end_date : event.end_date || event.start_date;
  return !cutoff || Date.parse(cutoff)>now;
}
