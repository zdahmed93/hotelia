/** Pure calendar arithmetic on ISO dates (`YYYY-MM-DD`), in UTC: no time zone, no DST. */
const DAY_MS = 86_400_000;

const toTime = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

export const addDays = (iso: string, days: number): string =>
  new Date(toTime(iso) + days * DAY_MS).toISOString().slice(0, 10);

/** Nights from `arrival` to `departure`. */
export const nightsBetween = (arrival: string, departure: string): number =>
  Math.round((toTime(departure) - toTime(arrival)) / DAY_MS);

/** 0 = Sunday … 6 = Saturday. */
export const dayOfWeek = (iso: string): number => new Date(toTime(iso)).getUTCDay();
