import { z } from 'zod';
import { amenitySchema, hotelCodeSchema, timeOfDaySchema } from './hotel.js';

/** Where a hotel is described (5.1 audit): the brand's site, an app in an AI assistant, a search engine. */
export const listingSourceSchema = z.enum(['brandSite', 'assistantApp', 'searchEngine']);
export type ListingSource = z.infer<typeof listingSourceSchema>;

/**
 * Facts of a hotel listing that must agree across sources. Address and phone are shown as each
 * source formats them: a different format is not an inconsistency.
 */
export const listingFactsSchema = z.object({
  name: z.string().min(1),
  address: z.string().min(1),
  phone: z.string().min(1),
  stars: z.number().int().min(1).max(5),
  checkIn: timeOfDaySchema,
  checkOut: timeOfDaySchema,
  breakfast: z.object({
    start: timeOfDaySchema,
    end: timeOfDaySchema,
    priceEur: z.number().nonnegative(),
  }),
  amenities: z.array(amenitySchema).min(1),
  parkingPricePerNightEur: z.number().nonnegative().nullable(),
});
export type ListingFacts = z.infer<typeof listingFactsSchema>;

/** A hotel listing as one source publishes it. */
export const hotelListingSchema = listingFactsSchema.extend({
  hotel: hotelCodeSchema,
  source: listingSourceSchema,
  /** Always in the reserved `.example` domain. */
  url: z.url().refine((u) => new URL(u).hostname.endsWith('.example'), {
    message: 'listing URLs must use the .example domain',
  }),
  /** Free text written by the source, in French or English. */
  description: z.string().min(1),
  /** Last update of the listing by the source. */
  updatedOn: z.iso.date(),
});
export type HotelListing = z.infer<typeof hotelListingSchema>;
