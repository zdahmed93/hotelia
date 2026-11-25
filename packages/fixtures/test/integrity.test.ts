import { afterEach, describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import { datasetSchema, generateDataset } from '../src/index.js';

const dataset = generateDataset();
const day0 = dataset.meta.anchorDate;
const roomKey = (hotel: string, number: string) => `${hotel}/${number}`;
const rooms = new Map(dataset.rooms.map((r) => [roomKey(r.hotel, r.number), r]));
const bookings = new Map(dataset.bookings.map((b) => [b.id, b]));

describe('referential integrity', () => {
  it('books only room types the hotel sells, in rooms of that type', () => {
    const types = new Map<string, Set<string>>();
    for (const r of dataset.rooms) {
      types.set(r.hotel, (types.get(r.hotel) ?? new Set()).add(r.type));
    }
    for (const b of dataset.bookings) {
      expect(types.get(b.hotel)?.has(b.roomType), b.id).toBe(true);
      if (b.roomNumber)
        expect(rooms.get(roomKey(b.hotel, b.roomNumber))?.type, b.id).toBe(b.roomType);
    }
  });

  it('shows on every overbooked night exactly the expected guests over capacity', () => {
    for (const s of dataset.scenarios.overbooking) {
      const over = dataset.availability
        .filter((a) => a.hotel === s.hotel && a.date === s.date)
        .reduce((sum, a) => sum + Math.max(0, a.booked - a.total), 0);
      expect(over, s.date).toBe(s.overbookedBy);
      expect(s.unassignedBookingIds, s.date).toHaveLength(s.overbookedBy);
    }
  });

  it('points every booking, review and lost item reference to an existing record', () => {
    const members = new Set(dataset.members.map((m) => m.id));
    for (const b of dataset.bookings) {
      if (b.guest.memberId) expect(members.has(b.guest.memberId), b.id).toBe(true);
    }
    for (const x of [...dataset.reviews, ...dataset.lostItems]) {
      if (!x.bookingId) continue;
      expect(bookings.get(x.bookingId)?.hotel, x.id).toBe(x.hotel);
    }
  });

  it('rejects a booking of a room type the hotel does not sell', () => {
    const [first] = dataset.bookings.filter((b) => b.hotel === 'AUR-LYS-01');
    const broken = {
      ...dataset,
      bookings: dataset.bookings.map((b) => (b === first ? { ...b, roomType: 'single' } : b)),
    };
    expect(() => datasetSchema.parse(broken)).toThrow(/room type/);
  });
});

describe('dates', () => {
  it('delivers every note on or before day 0: Marc photographs it at reception today', () => {
    for (const note of dataset.scenarios.deliveryNotes) {
      expect(note.deliveredOn <= day0, note.id).toBe(true);
      expect(note.deliveredOn >= addDays(day0, -1), note.id).toBe(true);
    }
  });
});

describe('locale independence', () => {
  const original = String.prototype.localeCompare;
  afterEach(() => {
    String.prototype.localeCompare = original;
  });

  it('never sorts with the locale of the machine (ids would depend on it)', () => {
    String.prototype.localeCompare = () => {
      throw new Error('localeCompare depends on the machine locale');
    };
    expect(() => generateDataset({ seed: 3 })).not.toThrow();
  });
});
