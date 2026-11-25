import { z } from 'zod';

/** Fictional brands of the group (docs/ROADMAP.md, phase 1): economy, midscale, luxury. */
export const brandCodeSchema = z.enum(['ESC', 'AUR', 'OMB']);
export type BrandCode = z.infer<typeof brandCodeSchema>;

export const brandSegmentSchema = z.enum(['economy', 'midscale', 'luxury']);
export type BrandSegment = z.infer<typeof brandSegmentSchema>;

export const brandSchema = z.object({
  code: brandCodeSchema,
  name: z.string().min(1),
  segment: brandSegmentSchema,
  /** Writing tone expected in guest-facing texts (review replies 2.2, welcome notes 2.1). */
  tone: z.string().min(1),
});
export type Brand = z.infer<typeof brandSchema>;

/** `<brand>-<city>-<nn>`, e.g. `AUR-LYS-01`. */
export const hotelCodeSchema = z.string().regex(/^[A-Z]{3}-[A-Z]{3}-\d{2}$/);
export type HotelCode = z.infer<typeof hotelCodeSchema>;

export const amenitySchema = z.enum([
  'wifi',
  'parking',
  'evCharging',
  'restaurant',
  'bar',
  'roomService',
  'gym',
  'pool',
  'spa',
  'meetingRooms',
  'airportShuttle',
  'petFriendly',
]);
export type Amenity = z.infer<typeof amenitySchema>;

/** Local time of day, `HH:MM`. */
export const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const hotelSchema = z
  .object({
    code: hotelCodeSchema,
    name: z.string().min(1),
    brand: brandCodeSchema,
    city: z.string().min(1),
    district: z.string().min(1),
    address: z.string().min(1),
    postalCode: z.string().regex(/^\d{5}$/),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    stars: z.number().int().min(1).max(5),
    floors: z.number().int().min(1).max(30),
    /** Rooms are numbered `<floor><nn>`: 99 rooms per floor at most. */
    roomsPerFloor: z.number().int().min(1).max(99),
    checkIn: timeOfDaySchema,
    checkOut: timeOfDaySchema,
    breakfast: z.object({
      start: timeOfDaySchema,
      end: timeOfDaySchema,
      priceEur: z.number().nonnegative(),
    }),
    amenities: z.array(amenitySchema).min(1),
    /** Price of one night of parking, null when the hotel has no parking. */
    parkingPricePerNightEur: z.number().nonnegative().nullable(),
  })
  .refine((h) => h.amenities.includes('parking') === (h.parkingPricePerNightEur !== null), {
    message: 'parkingPricePerNightEur must be set exactly when the hotel has parking',
    path: ['parkingPricePerNightEur'],
  })
  .refine((h) => h.breakfast.start < h.breakfast.end, {
    message: 'breakfast must start before it ends',
    path: ['breakfast'],
  });
export type Hotel = z.infer<typeof hotelSchema>;
