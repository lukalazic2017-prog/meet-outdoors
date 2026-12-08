// The database distinguishes a fixed event from a request-based availability window.
export function isFixedAdventure(event) {
  return event?.booking_mode === "fixed";
}

export function getAdventureDurationMinutes(event) {
  if (!event) return null;
  if (isFixedAdventure(event)) {
    if (!event.start_date || !event.end_date) return null;
    const minutes = (Date.parse(event.end_date) - Date.parse(event.start_date)) / 60000;
    return Number.isFinite(minutes) && minutes > 0 ? Math.ceil(minutes) : null;
  }
  const minutes = Number(event.duration_minutes);
  return Number.isFinite(minutes) && minutes > 0 ? Math.ceil(minutes) : null;
}

export function getAdventureDurationDays(event) {
  const minutes = getAdventureDurationMinutes(event);
  return minutes === null ? null : Math.ceil(minutes / 1440);
}

export function formatAdventureDuration(event) {
  const minutes = getAdventureDurationMinutes(event);
  if (minutes === null) return null;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const remainder = minutes % 60;
  return [
    days ? `${days} ${days === 1 ? "dan" : "dana"}` : "",
    hours ? `${hours} h` : "",
    remainder ? `${remainder} min` : "",
  ].filter(Boolean).join(" ");
}
