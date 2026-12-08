import {isFixedAdventure, getAdventureDurationDays, getAdventureDurationMinutes, formatAdventureDuration} from "./adventureSchedule";

const availableForYears = {booking_mode:"on_request",start_date:"2026-03-01T00:00:00Z",end_date:"2028-11-01T00:00:00Z"};
test("an availability window is not the duration of a request-based adventure",()=>{
  expect(isFixedAdventure(availableForYears)).toBe(false);
  expect(getAdventureDurationMinutes(availableForYears)).toBeNull();
  expect(getAdventureDurationDays(availableForYears)).toBeNull();
  expect(formatAdventureDuration(availableForYears)).toBeNull();
});
test("on-request duration uses the booking duration from the database",()=>{
  const event={...availableForYears,duration_minutes:150};
  expect(getAdventureDurationDays(event)).toBe(1);
  expect(formatAdventureDuration(event)).toBe("2 h 30 min");
});
test("fixed event duration comes from its actual scheduled dates",()=>{
  const event={booking_mode:"fixed",start_date:"2027-06-01T10:00:00Z",end_date:"2027-06-02T12:00:00Z",duration_minutes:30};
  expect(getAdventureDurationDays(event)).toBe(2);
  expect(formatAdventureDuration(event)).toBe("1 dan 2 h");
});
