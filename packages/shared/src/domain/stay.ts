import { z } from 'zod';
import { guestLanguageSchema, memberIdSchema, salutationSchema } from './guest.js';
import { hotelCodeSchema } from './hotel.js';

export const roomTypeSchema = z.enum(['single', 'double', 'twin', 'superior', 'suite']);
export type RoomType = z.infer<typeof roomTypeSchema>;

/** `<floor><nn>`, e.g. `312`. */
export const roomNumberSchema = z.string().regex(/^[1-9]\d?\d{2}$/);

export const roomSchema = z.object({
  hotel: hotelCodeSchema,
  number: roomNumberSchema,
  floor: z.number().int().min(1),
  type: roomTypeSchema,
  /** Maximum number of guests (adults + children). */
  capacity: z.number().int().min(1).max(6),
});
export type Room = z.infer<typeof roomSchema>;

/** Housekeeping status, set by the housekeeper (3.4 voice report, 3.6 inspection). */
export const housekeepingStatusSchema = z.enum(['dirty', 'clean', 'inspected', 'outOfOrder']);
export type HousekeepingStatus = z.infer<typeof housekeepingStatusSchema>;

/** Front-desk status of a room on the morning of a day. */
export const occupancyStatusSchema = z.enum(['vacant', 'occupied', 'dueOut']);
export type OccupancyStatus = z.infer<typeof occupancyStatusSchema>;

/** Status of every room on the morning of day 0. */
export const roomStatusSchema = z.object({
  hotel: hotelCodeSchema,
  number: roomNumberSchema,
  housekeeping: housekeepingStatusSchema,
  occupancy: occupancyStatusSchema,
  /** Why the room is out of order (French, shown to the staff). */
  outOfOrderReason: z.string().min(1).nullable(),
});
export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const stayPurposeSchema = z.enum(['business', 'leisure', 'family', 'group']);
export type StayPurpose = z.infer<typeof stayPurposeSchema>;

export const bookingChannelSchema = z.enum(['direct', 'app', 'ota', 'corporate', 'agent']);
export type BookingChannel = z.infer<typeof bookingChannelSchema>;

export const bookingStatusSchema = z.enum(['confirmed', 'checkedIn', 'checkedOut']);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;

export const bookingSchema = z
  .object({
    /** `B<hotel without dashes><nnnnn>`, e.g. `BAURLYS0100042`. */
    id: z.string().regex(/^B[A-Z]{6}\d{2}\d{5}$/),
    hotel: hotelCodeSchema,
    /** Null when no room could be assigned: the hotel is overbooked that night (2.3). */
    roomNumber: roomNumberSchema.nullable(),
    roomType: roomTypeSchema,
    arrival: z.iso.date(),
    departure: z.iso.date(),
    nights: z.number().int().min(1).max(30),
    adults: z.number().int().min(1).max(6),
    children: z.number().int().min(0).max(4),
    guest: z.object({
      memberId: memberIdSchema.nullable(),
      salutation: salutationSchema,
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      language: guestLanguageSchema,
    }),
    purpose: stayPurposeSchema,
    channel: bookingChannelSchema,
    breakfastIncluded: z.boolean(),
    /** Average price of one night, room only. */
    nightlyRateEur: z.number().positive(),
    /** Relative to the morning of day 0. */
    status: bookingStatusSchema,
  })
  .refine((b) => b.arrival < b.departure, { message: 'arrival must precede departure' });
export type Booking = z.infer<typeof bookingSchema>;

/** Rooms of one type, for one night, in one hotel (MCP `pms.searchAvailability`, 2.3 and 5.2). */
export const availabilitySchema = z.object({
  hotel: hotelCodeSchema,
  /** The night starting on this date. */
  date: z.iso.date(),
  roomType: roomTypeSchema,
  /** Sellable rooms (out-of-order rooms excluded). */
  total: z.number().int().nonnegative(),
  /** Bookings for that night, overbooked ones included: may exceed `total`. */
  booked: z.number().int().nonnegative(),
  /** max(0, total - booked). */
  available: z.number().int().nonnegative(),
});
export type Availability = z.infer<typeof availabilitySchema>;

export const lostItemCategorySchema = z.enum([
  'electronics',
  'clothing',
  'documents',
  'jewellery',
  'toiletries',
  'toys',
  'other',
]);
export type LostItemCategory = z.infer<typeof lostItemCategorySchema>;

export const lostItemSchema = z.object({
  /** `L<hotel without dashes><nnn>`. */
  id: z.string().regex(/^L[A-Z]{6}\d{2}\d{3}$/),
  hotel: hotelCodeSchema,
  roomNumber: roomNumberSchema.nullable(),
  /** Where it was found when not in a room (French). */
  place: z.string().min(1).nullable(),
  foundOn: z.iso.date(),
  category: lostItemCategorySchema,
  /** French description written by the staff. */
  description: z.string().min(1),
  status: z.enum(['stored', 'returned', 'disposed']),
  /** Booking of the probable owner, when known. */
  bookingId: z.string().nullable(),
});
export type LostItem = z.infer<typeof lostItemSchema>;
