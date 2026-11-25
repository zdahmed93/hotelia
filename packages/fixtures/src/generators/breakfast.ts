import type {
  Booking,
  BrandSegment,
  BreakfastDay,
  BreakfastItemCode,
  Hotel,
  WeatherDay,
} from '@hotelia/shared';
import { BRANDS } from '../data/brands.js';
import { BREAKFAST_ITEMS, EATEN_PER_COVER, SEASON } from '../data/breakfast.js';
import { addDays, dayOfWeek, monthOf } from '../dates.js';
import { createRng, type Rng } from '../random.js';
import {
  BASE_OCCUPANCY,
  BREAKFAST_SHARE,
  BUSINESS_HOTELS,
  DOW_FACTOR,
  PAST_NIGHTS,
} from './stays.js';
import { BREAKFAST_HISTORY_DAYS } from './weather.js';

/** Mornings taken from the bookings (the night before is in the booking window). */
const BOOKED_MORNINGS = PAST_NIGHTS - 1;

/** Share of guests without breakfast included who buy one, by brand. */
const TAKE_UP: Record<BrandSegment, number> = { economy: 0.15, midscale: 0.2, luxury: 0.25 };
/** Guests with breakfast included who come down to eat it. */
const INCLUDED_SHOW_UP = 0.9;
/** Safety margin of the chef over the recent consumption: the waste a forecast can cut. */
const CHEF_MARGIN = 1.28;
/** Guests per occupied room, by kind of stay. */
const GUESTS_PER_ROOM = { business: 1.1, leisure: 1.75 };

const round = (n: number, digits: number): number => Math.round(n * 10 ** digits) / 10 ** digits;

function binomial(rng: Rng, n: number, p: number): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (rng.float() < p) k++;
  return k;
}

/**
 * The 365 breakfasts before day 0 of every hotel. The last 29 mornings follow the bookings; the
 * earlier ones follow the same occupancy model with seasons. The chef prepares from the
 * consumption of the same weekday in the last 3 weeks plus a safety margin: occupancy, guest mix
 * and weather are what a real forecast (3.3) can use to do better.
 */
export function generateBreakfast(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  bookings: readonly Booking[],
  weather: readonly WeatherDay[],
): BreakfastDay[] {
  const segmentOf = new Map(BRANDS.map((b) => [b.code, b.segment]));
  const weatherOf = new Map(weather.map((w) => [`${w.city}/${w.date}`, w]));
  const anchorMonth = monthOf(anchorDate) - 1;
  const days: BreakfastDay[] = [];

  for (const hotel of hotels) {
    const segment = segmentOf.get(hotel.brand);
    if (!segment) throw new Error(`Unknown brand ${hotel.brand}`);
    const rng = createRng(seed, `breakfast:${hotel.code}`);
    const profile = BUSINESS_HOTELS.has(hotel.code) ? 'business' : 'leisure';
    const rooms = hotel.floors * hotel.roomsPerFloor;
    const own = bookings.filter((b) => b.hotel === hotel.code && b.roomNumber !== null);
    const eaten = new Map<BreakfastItemCode, number[]>(BREAKFAST_ITEMS.map((i) => [i.code, []]));

    for (let offset = -BREAKFAST_HISTORY_DAYS; offset < 0; offset++) {
      const date = addDays(anchorDate, offset);
      const night = addDays(date, -1);
      let guestsInHouse: number;
      let breakfastIncludedGuests: number;
      let businessShare: number;

      if (offset >= -BOOKED_MORNINGS) {
        const inHouse = own.filter((b) => b.arrival < date && b.departure >= date);
        const people = (bs: readonly Booking[]) =>
          bs.reduce((s, b) => s + b.adults + b.children, 0);
        guestsInHouse = people(inHouse);
        breakfastIncludedGuests = people(inHouse.filter((b) => b.breakfastIncluded));
        const business = people(inHouse.filter((b) => b.purpose === 'business'));
        businessShare = guestsInHouse === 0 ? 0 : round(business / guestsInHouse, 3);
      } else {
        const dow = dayOfWeek(night);
        const month = monthOf(night) - 1;
        const season = (SEASON[profile][month] ?? 1) / (SEASON[profile][anchorMonth] ?? 1);
        const occupancy = Math.min(
          0.97,
          BASE_OCCUPANCY[segment] *
            (DOW_FACTOR[profile][dow] ?? 1) *
            season *
            (1 + rng.normal(0, 0.06)),
        );
        const weekday = dow >= 1 && dow <= 4;
        const business =
          (profile === 'business' ? (weekday ? 0.7 : 0.3) : weekday ? 0.35 : 0.1) *
          (month === 7 ? 0.6 : 1);
        businessShare = round(Math.min(1, Math.max(0, business + rng.normal(0, 0.05))), 3);
        const occupied = Math.round(rooms * occupancy);
        guestsInHouse = Math.round(
          occupied *
            (businessShare * GUESTS_PER_ROOM.business +
              (1 - businessShare) * GUESTS_PER_ROOM.leisure),
        );
        breakfastIncludedGuests = binomial(rng, guestsInHouse, BREAKFAST_SHARE[segment]);
      }

      // Rain keeps guests in for breakfast; a sunny weekend sends them to the cafés.
      const sky = weatherOf.get(`${hotel.city}/${date}`)?.condition;
      const weekend = [0, 6].includes(dayOfWeek(date));
      const takeUp =
        TAKE_UP[segment] +
        (sky === 'rain' || sky === 'snow' ? 0.12 : 0) -
        (sky === 'sunny' && weekend ? 0.04 : 0);
      const covers =
        binomial(rng, breakfastIncludedGuests, INCLUDED_SHOW_UP) +
        binomial(rng, guestsInHouse - breakfastIncludedGuests, takeUp);

      const items = BREAKFAST_ITEMS.map(({ code }) => {
        const rate = EATEN_PER_COVER[code];
        const expected =
          covers * (businessShare * rate.business + (1 - businessShare) * rate.leisure);
        const demand = Math.max(0, Math.round(expected * (1 + rng.normal(0, 0.08))));
        const history = eaten.get(code) ?? [];
        const sameWeekday = [7, 14, 21]
          .map((back) => history[history.length - back])
          .filter((x): x is number => x !== undefined);
        const base =
          sameWeekday.length > 0
            ? sameWeekday.reduce((s, x) => s + x, 0) / sameWeekday.length
            : expected;
        const prepared = Math.ceil(base * (CHEF_MARGIN + rng.normal(0, 0.05)));
        const consumed = Math.min(demand, prepared);
        history.push(consumed);
        return { item: code, prepared, consumed, wasted: prepared - consumed };
      });

      let wasteKg = 0;
      let wasteEur = 0;
      for (const [i, line] of items.entries()) {
        const item = BREAKFAST_ITEMS[i];
        if (!item) continue;
        wasteKg += line.wasted * item.unitWeightKg;
        wasteEur += line.wasted * item.unitCostEur;
      }
      days.push({
        hotel: hotel.code,
        date,
        guestsInHouse,
        breakfastIncludedGuests,
        businessShare,
        covers,
        items,
        wasteKg: round(wasteKg, 3),
        wasteEur: round(wasteEur, 2),
      });
    }
  }
  return days;
}
