const MAX_INT = 2147483647;

export function adventureBookingPayload({ bookingMode, startDate, endDate, duration, currency, price, minParticipants, capacity }, now = Date.now()) {
  if (!["fixed", "on_request"].includes(bookingMode)) throw Error("Izaberi vrstu rezervacije.");
  if (!["EUR", "RSD"].includes(currency)) throw Error("Izaberi valutu.");
  if (String(price ?? "").trim() === "" || !Number.isFinite(Number(price)) || Number(price) < 0) throw Error("Unesi cenu po osobi (0 ako je avantura besplatna).");
  const min = Number(minParticipants), max = Number(capacity);
  if (![min, max].every(n => Number.isSafeInteger(n) && n >= 1 && n <= MAX_INT) || min > max) throw Error("Unesi ispravan minimalan i maksimalan broj osoba.");
  const start = startDate ? new Date(startDate) : null;
  const end = endDate ? new Date(endDate) : null;
  if ((start && !Number.isFinite(+start)) || (end && !Number.isFinite(+end))) throw Error("Unesi ispravan datum i vreme.");
  if (start && end && +end <= +start) throw Error("Završetak mora biti posle početka.");
  if (bookingMode === "fixed" && (!start || !end || +start <= now)) throw Error("Unesi budući početak i završetak fiksnog termina.");
  const minutes = Number(duration);
  if (bookingMode === "on_request" && (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > MAX_INT)) throw Error("Unesi trajanje u celim minutima.");
  return { booking_mode: bookingMode, start_date: start?.toISOString() ?? null, end_date: end?.toISOString() ?? null, duration_minutes: bookingMode === "on_request" ? minutes : null, currency, price: Number(price), min_participants: min, capacity: max };
}

export function listingPricePayload(kind, form) {
  const key = kind === "stay" ? "price_per_night" : "price_from";
  const request = Boolean(form.price_on_request);
  const value = form[key];
  if (!request && (String(value ?? "").trim() === "" || !Number.isFinite(Number(value)) || Number(value) < 0)) throw Error("Unesi cenu ili označi cenu na upit.");
  const payload = { [key]: request ? null : Number(value), price_on_request: request };
  if (kind === "stay") {
    const guests = String(form.max_guests ?? "").trim() === "" ? null : Number(form.max_guests);
    if ((guests === null && !request) || (guests !== null && (!Number.isSafeInteger(guests) || guests < 1 || guests > 100))) throw Error("Unesi ispravan broj gostiju (1–100).");
    payload.max_guests = guests;
  }
  return payload;
}
