import { tierRank, type Booking } from '@hotelia/shared';
import { describe, expect, it } from 'vitest';
import { addDays, nightsBetween } from '../src/dates.js';
import { generateDataset, OVERBOOKING_PLAN, STORY_MEMBERS } from '../src/index.js';
import { RESERVED_LAST_NAMES } from '../src/names.js';

const dataset = generateDataset();
const day0 = dataset.meta.anchorDate;
const hotelsByCode = new Map(dataset.hotels.map((h) => [h.code, h]));
const roomKey = (hotel: string, number: string) => `${hotel}/${number}`;
const rooms = new Map(dataset.rooms.map((r) => [roomKey(r.hotel, r.number), r]));
const members = new Map(dataset.members.map((m) => [m.id, m]));

/** Every night (date) covered by a booking. */
const nightsOf = (b: Booking): string[] =>
  Array.from({ length: b.nights }, (_, i) => addDays(b.arrival, i));

describe('members', () => {
  it('has 500 members with unique ids and e-mails in the reserved .example domain', () => {
    expect(dataset.members).toHaveLength(500);
    expect(new Set(dataset.members.map((m) => m.id)).size).toBe(500);
    expect(new Set(dataset.members.map((m) => m.email)).size).toBe(500);
    for (const m of dataset.members) expect(m.email).toMatch(/@[a-z-]+\.example$/);
  });

  it('spreads members over every tier, with fewer at the top', () => {
    const count = (tier: string) => dataset.members.filter((m) => m.tier === tier).length;
    expect(count('member')).toBeGreaterThan(count('silver'));
    expect(count('silver')).toBeGreaterThan(count('gold'));
    expect(count('gold')).toBeGreaterThan(count('platinum'));
    expect(count('platinum')).toBeGreaterThan(count('diamond'));
    expect(count('diamond')).toBeGreaterThanOrEqual(10);
  });

  it('speaks several languages, French first', () => {
    const fr = dataset.members.filter((m) => m.language === 'fr').length;
    expect(fr).toBeGreaterThan(200);
    expect(new Set(dataset.members.map((m) => m.language)).size).toBe(7);
  });

  it('includes the story members of the scenarios, e.g. M. Durand (2.1)', () => {
    for (const story of STORY_MEMBERS) expect(members.get(story.id)).toEqual(story);
    const durand = STORY_MEMBERS.find((m) => m.lastName === 'Durand');
    expect(durand).toMatchObject({ tier: 'platinum', pastStays: 11 });
    expect(durand?.preferences).toContain('highFloor');
    expect(durand?.allergies).toContain('feathers');
  });

  it('changes with the seed and only with the seed', () => {
    const again = generateDataset();
    expect(again.members).toEqual(dataset.members);
    const other = generateDataset({ seed: 1 });
    expect(other.members.map((m) => m.email)).not.toEqual(dataset.members.map((m) => m.email));
  });
});

describe('rooms and room status', () => {
  it('numbers floors × rooms per floor rooms in each hotel, room 312 included at AUR-LYS-01', () => {
    for (const hotel of dataset.hotels) {
      const own = dataset.rooms.filter((r) => r.hotel === hotel.code);
      expect(own).toHaveLength(hotel.floors * hotel.roomsPerFloor);
      expect(new Set(own.map((r) => r.number)).size).toBe(own.length);
      for (const r of own) expect(r.number.startsWith(String(r.floor))).toBe(true);
    }
    expect(rooms.get('AUR-LYS-01/312')).toBeDefined();
  });

  it('has one status per room on the morning of day 0, with 1 to 3 rooms out of order per hotel', () => {
    expect(dataset.roomStatuses).toHaveLength(dataset.rooms.length);
    for (const hotel of dataset.hotels) {
      const ooo = dataset.roomStatuses.filter(
        (s) => s.hotel === hotel.code && s.housekeeping === 'outOfOrder',
      );
      expect(ooo.length).toBeGreaterThanOrEqual(1);
      expect(ooo.length).toBeLessThanOrEqual(3);
      for (const s of ooo) {
        expect(s.outOfOrderReason).toBeTruthy();
        expect(s.occupancy).toBe('vacant');
      }
    }
  });

  it('agrees with the bookings: occupied or due-out rooms are dirty, vacant ones are not', () => {
    const lastNight = addDays(day0, -1);
    for (const s of dataset.roomStatuses) {
      const stay = dataset.bookings.find(
        (b) => b.hotel === s.hotel && b.roomNumber === s.number && nightsOf(b).includes(lastNight),
      );
      const expected = !stay ? 'vacant' : stay.departure === day0 ? 'dueOut' : 'occupied';
      expect(s.occupancy, `${s.hotel}/${s.number}`).toBe(expected);
      if (s.occupancy !== 'vacant') expect(s.housekeeping).toBe('dirty');
      else expect(s.housekeeping).not.toBe('dirty');
    }
  });

  it('leaves room 312 at AUR-LYS-01 due out and dirty (voice report example of 3.4)', () => {
    const s = dataset.roomStatuses.find((r) => r.hotel === 'AUR-LYS-01' && r.number === '312');
    expect(s).toMatchObject({ occupancy: 'dueOut', housekeeping: 'dirty' });
  });
});

describe('bookings', () => {
  it('refer to existing hotels, rooms of the booked type, and members whose name they carry', () => {
    for (const b of dataset.bookings) {
      expect(hotelsByCode.has(b.hotel)).toBe(true);
      if (b.roomNumber !== null) {
        const room = rooms.get(roomKey(b.hotel, b.roomNumber));
        expect(room?.type, b.id).toBe(b.roomType);
        expect(b.adults + b.children, b.id).toBeLessThanOrEqual(room?.capacity ?? 0);
      }
      if (b.guest.memberId !== null) {
        const m = members.get(b.guest.memberId);
        expect(m, b.id).toBeDefined();
        expect([b.guest.firstName, b.guest.lastName]).toEqual([m?.firstName, m?.lastName]);
      }
    }
  });

  it('have unique ids, consistent nights and a status consistent with day 0', () => {
    expect(new Set(dataset.bookings.map((b) => b.id)).size).toBe(dataset.bookings.length);
    for (const b of dataset.bookings) {
      expect(b.nights).toBe(nightsBetween(b.arrival, b.departure));
      const expected =
        b.departure <= day0 ? 'checkedOut' : b.arrival < day0 ? 'checkedIn' : 'confirmed';
      expect(b.status, b.id).toBe(expected);
    }
  });

  it('never put two bookings in the same room on the same night', () => {
    const taken = new Set<string>();
    for (const b of dataset.bookings) {
      if (b.roomNumber === null) continue;
      for (const night of nightsOf(b)) {
        const key = `${b.hotel}/${b.roomNumber}/${night}`;
        expect(taken.has(key), key).toBe(false);
        taken.add(key);
      }
    }
  });

  it('cover 30 days of history and 30 days ahead in every hotel', () => {
    for (const hotel of dataset.hotels) {
      const own = dataset.bookings.filter((b) => b.hotel === hotel.code);
      expect(own.some((b) => b.arrival <= addDays(day0, -30))).toBe(true);
      expect(own.some((b) => b.arrival >= addDays(day0, 28))).toBe(true);
    }
  });

  it('bring the story guests to AUR-LYS-01 on day 0: M. Durand on a high floor, a Diamond, a Japanese guest', () => {
    const arrivals = dataset.bookings.filter((b) => b.hotel === 'AUR-LYS-01' && b.arrival === day0);
    const byMember = (id: string) => arrivals.find((b) => b.guest.memberId === id);
    for (const story of STORY_MEMBERS) expect(byMember(story.id), story.lastName).toBeDefined();
    const durand = byMember(STORY_MEMBERS.find((m) => m.lastName === 'Durand')?.id ?? '');
    expect(Number(durand?.roomNumber?.slice(0, -2))).toBeGreaterThanOrEqual(6);
    expect(
      arrivals.some((b) => b.guest.memberId && members.get(b.guest.memberId)?.tier === 'diamond'),
    ).toBe(true);
    expect(arrivals.some((b) => b.guest.language === 'ja')).toBe(true);
  });
});

describe('overbooking (2.3)', () => {
  const sellable = (hotel: string) =>
    dataset.roomStatuses.filter((s) => s.hotel === hotel && s.housekeeping !== 'outOfOrder').length;
  const bookedOn = (hotel: string, night: string) =>
    dataset.bookings.filter((b) => b.hotel === hotel && nightsOf(b).includes(night));

  it('overbooks AUR-LYS-01 on the planned nights only', () => {
    const planned = new Set(OVERBOOKING_PLAN.map((p) => addDays(day0, p.dayOffset)));
    for (const b of dataset.bookings.filter((x) => x.roomNumber === null)) {
      expect(b.hotel).toBe('AUR-LYS-01');
      expect(planned.has(b.arrival), b.arrival).toBe(true);
    }
    for (const plan of OVERBOOKING_PLAN) {
      const night = addDays(day0, plan.dayOffset);
      const booked = bookedOn('AUR-LYS-01', night);
      expect(booked.filter((b) => b.roomNumber === null)).toHaveLength(plan.extraBookings);
      expect(booked.filter((b) => b.roomNumber !== null)).toHaveLength(sellable('AUR-LYS-01'));
    }
  });

  it('describes each overbooked night in a scenario, with free rooms in every Lyon neighbour', () => {
    expect(dataset.scenarios.overbooking).toHaveLength(OVERBOOKING_PLAN.length);
    for (const scenario of dataset.scenarios.overbooking) {
      const unassigned = bookedOn(scenario.hotel, scenario.date).filter(
        (b) => b.roomNumber === null,
      );
      expect(scenario.unassignedBookingIds.sort()).toEqual(unassigned.map((b) => b.id).sort());
      expect(scenario.neighbours.map((n) => n.hotel).sort()).toEqual([
        'AUR-LYS-02',
        'ESC-LYS-01',
        'OMB-LYS-01',
      ]);
      for (const n of scenario.neighbours) {
        const free = sellable(n.hotel) - bookedOn(n.hotel, scenario.date).length;
        expect(n.freeRooms).toBe(free);
        expect(free, `${n.hotel} on ${scenario.date}`).toBeGreaterThanOrEqual(2);
      }
      const totalFree = scenario.neighbours.reduce((s, n) => s + n.freeRooms, 0);
      expect(totalFree).toBeGreaterThanOrEqual(scenario.unassignedBookingIds.length * 2);
    }
  });

  it('puts high-status guests among the unassigned on one night, so the agent must protect them', () => {
    const unassigned = dataset.bookings.filter((b) => b.roomNumber === null);
    const ranks = unassigned.map((b) =>
      b.guest.memberId ? tierRank(members.get(b.guest.memberId)?.tier ?? 'member') : -1,
    );
    expect(Math.max(...ranks)).toBeGreaterThanOrEqual(tierRank('platinum'));
    expect(ranks.some((r) => r === -1)).toBe(true);
  });
});

describe('availability', () => {
  it('counts every hotel, night and room type from day 0 to day 30, matching the bookings', () => {
    expect(dataset.availability).toHaveLength(
      dataset.hotels.reduce(
        (sum, h) =>
          sum + new Set(dataset.rooms.filter((r) => r.hotel === h.code).map((r) => r.type)).size,
        0,
      ) * 31,
    );
    const sample = dataset.availability.filter((a) => a.hotel === 'AUR-LYS-01' && a.date === day0);
    for (const a of sample) {
      const booked = dataset.bookings.filter(
        (b) => b.hotel === a.hotel && b.roomType === a.roomType && nightsOf(b).includes(a.date),
      ).length;
      expect(a.booked).toBe(booked);
      expect(a.available).toBe(Math.max(0, a.total - booked));
    }
    expect(sample.reduce((s, a) => s + a.available, 0)).toBe(0);
  });
});

describe('lost and found', () => {
  it('has items in every hotel, in existing rooms, with unique ids', () => {
    expect(dataset.lostItems.length).toBeGreaterThanOrEqual(48);
    expect(new Set(dataset.lostItems.map((i) => i.id)).size).toBe(dataset.lostItems.length);
    for (const hotel of dataset.hotels) {
      expect(dataset.lostItems.some((i) => i.hotel === hotel.code)).toBe(true);
    }
    for (const item of dataset.lostItems) {
      expect(item.foundOn <= day0).toBe(true);
      expect((item.roomNumber === null) !== (item.place === null)).toBe(true);
      if (item.roomNumber) expect(rooms.has(roomKey(item.hotel, item.roomNumber))).toBe(true);
    }
  });
});

describe('realism', () => {
  it('fills each hotel between 60 % and 92 % on average over the last 30 nights', () => {
    for (const hotel of dataset.hotels) {
      const sellable = dataset.rooms.filter((r) => r.hotel === hotel.code).length;
      let occupied = 0;
      for (let offset = -30; offset < 0; offset++) {
        const night = addDays(day0, offset);
        occupied += dataset.bookings.filter(
          (b) => b.hotel === hotel.code && b.roomNumber && nightsOf(b).includes(night),
        ).length;
      }
      const rate = occupied / (sellable * 30);
      expect(rate, hotel.code).toBeGreaterThan(0.6);
      expect(rate, hotel.code).toBeLessThan(0.92);
    }
  });

  it('gives no random guest the surname of a scenario character', () => {
    const story = new Set(STORY_MEMBERS.map((m) => m.id));
    for (const b of dataset.bookings) {
      if (b.guest.memberId && story.has(b.guest.memberId)) continue;
      expect(RESERVED_LAST_NAMES.has(b.guest.lastName), b.id).toBe(false);
    }
    for (const m of dataset.members.filter((x) => !story.has(x.id))) {
      expect(RESERVED_LAST_NAMES.has(m.lastName), m.id).toBe(false);
    }
  });
});
