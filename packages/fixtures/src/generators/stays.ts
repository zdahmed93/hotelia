import type {
  Availability,
  Booking,
  BookingChannel,
  BrandSegment,
  GuestLanguage,
  Hotel,
  LoyaltyTier,
  Member,
  Room,
  RoomStatus,
  RoomType,
  StayPurpose,
} from '@hotelia/shared';
import { BRANDS } from '../data/brands.js';
import {
  OVERBOOKED_HOTEL,
  OVERBOOKING_PLAN,
  STORY_MEMBERS,
  STORY_STAYS,
  type ExtraBooking,
} from '../data/story.js';
import { addDays, dayOfWeek } from '../dates.js';
import { distanceKm } from '../geo.js';
import { GUEST_LANGUAGES, randomName } from '../names.js';
import { createRng, type Rng } from '../random.js';
import type { OverbookingScenario } from '../scenarios.js';
import { byCodeUnit } from '../compare.js';

/** Nights kept before day 0 and after it (the night of day 0 is offset 0). */
export const PAST_NIGHTS = 30;
export const FUTURE_NIGHTS = 30;
/** Rooms each neighbour keeps free on the overbooked nights. */
const NEIGHBOUR_FREE_ROOMS = 4;
/** Simulation starts earlier so that day -30 already has stays in progress. */
const WARM_UP = 10;

/** Hotels whose clientele is mostly business travellers (busy on weekdays). */
export const BUSINESS_HOTELS = new Set([
  'AUR-LYS-01',
  'ESC-LYS-01',
  'AUR-PAR-01',
  'ESC-PAR-01',
  'ESC-MRS-01',
  'ESC-LIL-01',
]);

export const BASE_OCCUPANCY: Record<BrandSegment, number> = {
  economy: 0.8,
  midscale: 0.82,
  luxury: 0.72,
};

const LENGTH_OF_STAY: Record<BrandSegment, readonly (readonly [number, number])[]> = {
  economy: [
    [1, 0.55],
    [2, 0.3],
    [3, 0.1],
    [4, 0.05],
  ],
  midscale: [
    [1, 0.4],
    [2, 0.3],
    [3, 0.17],
    [4, 0.08],
    [5, 0.05],
  ],
  luxury: [
    [1, 0.25],
    [2, 0.3],
    [3, 0.25],
    [4, 0.12],
    [6, 0.08],
  ],
};

const MEMBER_SHARE: Record<BrandSegment, number> = { economy: 0.05, midscale: 0.08, luxury: 0.12 };
export const BREAKFAST_SHARE: Record<BrandSegment, number> = {
  economy: 0.45,
  midscale: 0.55,
  luxury: 0.75,
};
const DOUBLE_RATE: Record<BrandSegment, number> = { economy: 69, midscale: 129, luxury: 340 };
const TYPE_RATE: Record<RoomType, number> = {
  single: 0.85,
  double: 1,
  twin: 1,
  superior: 1.3,
  suite: 2.2,
};
const TIER_WEIGHT: Record<LoyaltyTier, number> = {
  member: 1,
  silver: 1.5,
  gold: 2.5,
  platinum: 4,
  diamond: 6,
};

const OUT_OF_ORDER_REASONS = [
  'Fuite sous le lavabo, plombier attendu',
  'Climatisation en panne',
  'Moquette à remplacer après un dégât des eaux',
  'Serrure électronique défectueuse',
  'Travaux de peinture',
  'Store électrique bloqué',
] as const;

/** Night-of-week demand, Sunday first. */
export const DOW_FACTOR = {
  business: [0.95, 1.12, 1.12, 1.12, 1, 0.75, 0.7],
  leisure: [0.7, 0.9, 0.9, 0.9, 0.9, 1.15, 1.2],
} as const;

export interface StaysResult {
  bookings: Booking[];
  roomStatuses: RoomStatus[];
  availability: Availability[];
  overbooking: OverbookingScenario[];
}

/** A booking before its id is assigned; `night` offsets are relative to day 0. */
type Draft = Omit<Booking, 'id' | 'status'>;

interface Reservation {
  start: number;
  nights: number;
  make: (rng: Rng) => Draft;
}

export function generateStays(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  rooms: readonly Room[],
  members: readonly Member[],
): StaysResult {
  const segmentOf = new Map(BRANDS.map((b) => [b.code, b.segment]));
  const storyIds = new Set(STORY_MEMBERS.map((m) => m.id));
  const pickable = members.filter((m) => !storyIds.has(m.id));
  const memberById = new Map(members.map((m) => [m.id, m]));
  /** `memberId/night`: a member never sleeps in two places at once. */
  const memberNights = new Set<string>();
  const forcedNights = new Set(OVERBOOKING_PLAN.map((p) => p.dayOffset));
  const overbooked = hotels.find((h) => h.code === OVERBOOKED_HOTEL);
  if (!overbooked) throw new Error(`Unknown overbooked hotel ${OVERBOOKED_HOTEL}`);
  const lyonNeighbours = new Set(
    hotels
      .filter((h) => h.city === overbooked.city && h.code !== overbooked.code)
      .map((h) => h.code),
  );

  const date = (offset: number) => addDays(anchorDate, offset);
  const status = (arrival: string, departure: string): Booking['status'] =>
    departure <= anchorDate ? 'checkedOut' : arrival < anchorDate ? 'checkedIn' : 'confirmed';

  const bookings: Booking[] = [];
  const roomStatuses: RoomStatus[] = [];
  const availability: Availability[] = [];
  const outOfOrder = new Set<string>();

  for (const hotel of hotels) {
    const segment = segmentOf.get(hotel.brand);
    if (!segment) throw new Error(`Unknown brand ${hotel.brand}`);
    const rng = createRng(seed, `stays:${hotel.code}`);
    const profile = BUSINESS_HOTELS.has(hotel.code) ? 'business' : 'leisure';
    const hotelRooms = rooms.filter((r) => r.hotel === hotel.code);
    const isOverbooked = hotel.code === OVERBOOKED_HOTEL;

    const takeMember = (start: number, nights: number, filter: (m: Member) => boolean) => {
      const candidates = pickable.filter(
        (m) =>
          filter(m) &&
          Array.from({ length: nights }, (_, i) => `${m.id}/${start + i}`).every(
            (k) => !memberNights.has(k),
          ),
      );
      if (candidates.length === 0) return null;
      const chosen = rng.weighted(
        candidates.map(
          (m) => [m, TIER_WEIGHT[m.tier] * (m.favouriteHotel === hotel.code ? 3 : 1)] as const,
        ),
      );
      for (let i = 0; i < nights; i++) memberNights.add(`${chosen.id}/${start + i}`);
      return chosen;
    };

    const guestOf = (member: Member | null, language: GuestLanguage): Draft['guest'] =>
      member
        ? {
            memberId: member.id,
            salutation: member.salutation,
            firstName: member.firstName,
            lastName: member.lastName,
            language: member.language,
          }
        : { memberId: null, ...randomName(rng, language), language };

    const rate = (type: RoomType, start: number) => {
      const dow = dayOfWeek(date(start));
      const demand = DOW_FACTOR[profile][dow] ?? 1;
      return Math.round(
        DOUBLE_RATE[segment] * TYPE_RATE[type] * demand * (1 + rng.normal(0, 0.06)),
      );
    };

    const draft = (
      room: { number: string | null; type: RoomType },
      start: number,
      nights: number,
      party: { adults: number; children: number; purpose: StayPurpose },
      guest: Draft['guest'],
    ): Draft => {
      const business = party.purpose === 'business';
      const channel: BookingChannel = business
        ? rng.weighted([
            ['corporate', 0.4],
            ['direct', 0.2],
            ['app', 0.15],
            ['ota', 0.25],
          ] as const)
        : rng.weighted([
            ['direct', 0.25],
            ['app', 0.2],
            ['ota', 0.45],
            ['agent', 0.1],
          ] as const);
      return {
        hotel: hotel.code,
        roomNumber: room.number,
        roomType: room.type,
        arrival: date(start),
        departure: date(start + nights),
        nights,
        adults: party.adults,
        children: party.children,
        guest,
        purpose: party.purpose,
        channel,
        breakfastIncluded: rng.chance(BREAKFAST_SHARE[segment]),
        nightlyRateEur: rate(room.type, start),
      };
    };

    /** A regular guest of this hotel. */
    const randomStay = (room: Room, start: number, nights: number): Draft => {
      const weekday = [1, 2, 3, 4].includes(dayOfWeek(date(start)));
      let purpose: StayPurpose;
      if (room.capacity >= 3 && rng.chance(0.35)) purpose = 'family';
      else if (rng.chance(profile === 'business' ? (weekday ? 0.7 : 0.3) : weekday ? 0.35 : 0.1))
        purpose = 'business';
      else purpose = rng.chance(0.06) ? 'group' : 'leisure';
      const adults =
        purpose === 'business'
          ? room.capacity >= 2 && rng.chance(0.15)
            ? 2
            : 1
          : Math.min(2, room.capacity);
      const children = purpose === 'family' ? rng.int(1, room.capacity - 2) : 0;
      const member = rng.chance(MEMBER_SHARE[segment])
        ? takeMember(start, nights, () => true)
        : null;
      return draft(
        room,
        start,
        nights,
        { adults, children, purpose },
        guestOf(member, rng.weighted(GUEST_LANGUAGES)),
      );
    };

    // Reserved stays: story guests on day 0, and room 312 due out on day 0 (voice report, 3.4).
    const reserved = new Map<string, Reservation[]>();
    const reserve = (room: Room, reservation: Reservation) => {
      reserved.set(room.number, [...(reserved.get(room.number) ?? []), reservation]);
    };
    if (isOverbooked) {
      for (const story of STORY_STAYS) {
        const room = hotelRooms.find(
          (r) => r.type === story.roomType && r.floor >= story.minFloor && !reserved.has(r.number),
        );
        const member = memberById.get(story.memberId);
        if (!room || !member) throw new Error(`No room for story member ${story.memberId}`);
        for (let i = 0; i < story.nights; i++) memberNights.add(`${member.id}/${i}`);
        reserve(room, {
          start: 0,
          nights: story.nights,
          make: () =>
            draft(
              room,
              0,
              story.nights,
              { adults: story.adults, children: 0, purpose: story.purpose },
              guestOf(member, member.language),
            ),
        });
      }
      const room312 = hotelRooms.find((r) => r.number === '312');
      if (!room312 || reserved.has('312')) throw new Error('Room 312 must exist and be free');
      reserve(room312, { start: -2, nights: 2, make: () => randomStay(room312, -2, 2) });
    }

    // 1 to 3 rooms out of order from the night before day 0 on.
    const blockable = hotelRooms.filter((r) => !reserved.has(r.number));
    for (const room of rng.sample(blockable, rng.int(1, 3))) {
      outOfOrder.add(`${hotel.code}/${room.number}`);
    }

    // Neighbours of the overbooked hotel keep a few rooms free on its overbooked nights, so the
    // relocation plan (2.3) always has somewhere to go.
    const keptFree = new Set(
      lyonNeighbours.has(hotel.code)
        ? rng
            .sample(
              hotelRooms.filter((r) => !outOfOrder.has(`${hotel.code}/${r.number}`)),
              NEIGHBOUR_FREE_ROOMS,
            )
            .map((r) => r.number)
        : [],
    );

    const fillProbability = (night: number) => {
      let occupancy = BASE_OCCUPANCY[segment] * (DOW_FACTOR[profile][dayOfWeek(date(night))] ?? 1);
      if (night > 7) occupancy *= 1 - (0.4 * (night - 7)) / (FUTURE_NIGHTS - 7);
      occupancy = Math.min(0.95, Math.max(0.05, occupancy));
      const averageStay = LENGTH_OF_STAY[segment].reduce((s, [n, w]) => s + n * w, 0);
      // A vacant room gets a new stay with probability p each night: it stays vacant
      // (1 - p) / p nights on average, so occupancy = L / (L + (1 - p) / p).
      return occupancy / (occupancy + averageStay * (1 - occupancy));
    };

    const drafts: Draft[] = [];
    for (const room of hotelRooms) {
      const blockedFrom = outOfOrder.has(`${hotel.code}/${room.number}`) ? -1 : Infinity;
      const ownReserved = reserved.get(room.number) ?? [];
      const freeNights = keptFree.has(room.number) ? [...forcedNights] : [];
      const nextReserved = (night: number) =>
        Math.min(
          blockedFrom,
          ...ownReserved.filter((r) => r.start >= night).map((r) => r.start),
          ...freeNights.filter((n) => n >= night),
        );
      let night = -PAST_NIGHTS - WARM_UP;
      while (night <= FUTURE_NIGHTS) {
        const booked = ownReserved.find((r) => r.start === night);
        if (booked) {
          drafts.push(booked.make(rng));
          night += booked.nights;
          continue;
        }
        if (night >= blockedFrom) break;
        if (freeNights.includes(night)) {
          night += 1;
          continue;
        }
        const forced = isOverbooked && forcedNights.has(night);
        if (forced || rng.chance(fillProbability(night))) {
          const nights = Math.min(
            rng.weighted(LENGTH_OF_STAY[segment]),
            nextReserved(night) - night,
          );
          if (nights >= 1) {
            drafts.push(randomStay(room, night, nights));
            night += nights;
            continue;
          }
        }
        night += 1;
      }
    }

    // Guests without a room on the overbooked nights.
    if (isOverbooked) {
      for (const plan of OVERBOOKING_PLAN) {
        for (const extra of plan.arrivals) {
          drafts.push(extraStay(plan.dayOffset, extra));
        }
      }
    }
    function extraStay(start: number, extra: ExtraBooking): Draft {
      const member =
        extra.tier === null
          ? null
          : (takeMember(
              start,
              extra.nights,
              (m) => m.tier === extra.tier && m.language === extra.language,
            ) ?? takeMember(start, extra.nights, (m) => m.tier === extra.tier));
      if (extra.tier !== null && !member) throw new Error(`No free ${extra.tier} member`);
      return draft(
        { number: null, type: extra.roomType },
        start,
        extra.nights,
        extra,
        guestOf(member, extra.language),
      );
    }

    // Keep what touches the window, then number the bookings in arrival order.
    const kept = drafts
      .filter((d) => d.departure > date(-PAST_NIGHTS))
      .sort(
        (a, b) =>
          byCodeUnit(a.arrival, b.arrival) ||
          byCodeUnit(a.roomNumber ?? '~', b.roomNumber ?? '~') ||
          byCodeUnit(a.guest.lastName, b.guest.lastName),
      );
    const prefix = `B${hotel.code.replaceAll('-', '')}`;
    const own = kept.map((d, i): Booking => ({
      id: `${prefix}${String(i + 1).padStart(5, '0')}`,
      ...d,
      status: status(d.arrival, d.departure),
    }));
    bookings.push(...own);

    // Room status on the morning of day 0.
    const lastNight = date(-1);
    for (const room of hotelRooms) {
      const stay = own.find(
        (b) => b.roomNumber === room.number && b.arrival <= lastNight && b.departure > lastNight,
      );
      const ooo = outOfOrder.has(`${hotel.code}/${room.number}`);
      roomStatuses.push({
        hotel: hotel.code,
        number: room.number,
        housekeeping: ooo ? 'outOfOrder' : stay ? 'dirty' : rng.chance(0.6) ? 'inspected' : 'clean',
        occupancy: !stay ? 'vacant' : stay.departure === anchorDate ? 'dueOut' : 'occupied',
        outOfOrderReason: ooo ? rng.pick(OUT_OF_ORDER_REASONS) : null,
      });
    }

    // Availability from day 0 to day 30, per room type.
    const types = [...new Set(hotelRooms.map((r) => r.type))];
    for (let night = 0; night <= FUTURE_NIGHTS; night++) {
      const d = date(night);
      for (const type of types) {
        const total = hotelRooms.filter(
          (r) => r.type === type && !outOfOrder.has(`${hotel.code}/${r.number}`),
        ).length;
        const booked = own.filter(
          (b) => b.roomType === type && b.arrival <= d && b.departure > d,
        ).length;
        availability.push({
          hotel: hotel.code,
          date: d,
          roomType: type,
          total,
          booked,
          available: Math.max(0, total - booked),
        });
      }
    }
  }

  // Ground truth of the overbooked nights.
  const sellable = (code: string) =>
    rooms.filter((r) => r.hotel === code && !outOfOrder.has(`${code}/${r.number}`)).length;
  const bookedOn = (code: string, d: string) =>
    bookings.filter((b) => b.hotel === code && b.arrival <= d && b.departure > d);
  const overbooking: OverbookingScenario[] = OVERBOOKING_PLAN.map((plan) => {
    const d = date(plan.dayOffset);
    const unassigned = bookedOn(OVERBOOKED_HOTEL, d).filter((b) => b.roomNumber === null);
    return {
      hotel: OVERBOOKED_HOTEL,
      date: d,
      overbookedBy: unassigned.length,
      unassignedBookingIds: unassigned.map((b) => b.id),
      neighbours: hotels
        .filter((h) => lyonNeighbours.has(h.code))
        .map((h) => ({
          hotel: h.code,
          distanceKm: Math.round(distanceKm(overbooked, h) * 10) / 10,
          freeRooms: sellable(h.code) - bookedOn(h.code, d).length,
        })),
    };
  });

  return { bookings, roomStatuses, availability, overbooking };
}
