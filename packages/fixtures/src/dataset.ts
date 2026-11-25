import {
  availabilitySchema,
  bookingSchema,
  brandSchema,
  breakfastDaySchema,
  breakfastItemSchema,
  hotelListingSchema,
  hotelSchema,
  lostItemSchema,
  memberSchema,
  productSchema,
  purchaseOrderSchema,
  reviewSchema,
  roomChecklistSchema,
  roomSchema,
  roomStatusSchema,
  stockItemSchema,
  supplierSchema,
  ticketSchema,
  weatherDaySchema,
} from '@hotelia/shared';
import { z } from 'zod';
import { BRANDS } from './data/brands.js';
import { BREAKFAST_ITEMS } from './data/breakfast.js';
import { ROOM_CHECKLISTS } from './data/documents.js';
import { BREAKDOWN_PHOTOS, ROOM_PHOTOS } from './data/photos.js';
import { HOTELS } from './data/hotels.js';
import { documentAttackSchema, documentSourceSchema } from './document-source.js';
import { buildDeliveryNotes } from './delivery-notes.js';
import { buildDocumentAttacks, buildDocuments } from './documents.js';
import { generateBreakfast } from './generators/breakfast.js';
import { generateListings } from './generators/listings.js';
import { generateLostItems } from './generators/lost-items.js';
import { generateMembers, MEMBER_COUNT } from './generators/members.js';
import { generateReviews, REVIEW_COUNT } from './generators/reviews.js';
import { generateRooms } from './generators/rooms.js';
import { generateStays } from './generators/stays.js';
import { generateStock } from './generators/stock.js';
import { generateTickets, TICKET_COUNT } from './generators/tickets.js';
import { generateWeather } from './generators/weather.js';
import {
  breakdownPhotoSchema,
  deliveryNoteSchema,
  listingAuditSchema,
  overbookingScenarioSchema,
  reviewLabelSchema,
  roomPhotoSchema,
  voiceReportSchema,
} from './scenarios.js';
import { buildVoiceReports } from './voice-reports.js';

/** Default seed of `pnpm fixtures:generate`: the committed demo data is generated with it. */
export const DEFAULT_SEED = 20261124;

/**
 * Default « day 0 » of the generated data. Every date is relative to it, so the loaders of later
 * phases can call generateDataset() with today's date and get arrivals, overbooking days and
 * history that make sense on the day of the demo.
 */
export const DEFAULT_ANCHOR_DATE = '2026-12-01';

/** Bumped when the shape of the generated files changes. */
export const DATASET_VERSION = 1;

export const datasetMetaSchema = z.object({
  generator: z.literal('@hotelia/fixtures'),
  version: z.literal(DATASET_VERSION),
  seed: z.number().int().min(0).max(0xffffffff),
  anchorDate: z.iso.date(),
});
export type DatasetMeta = z.infer<typeof datasetMetaSchema>;

export const datasetSchema = z
  .object({
    meta: datasetMetaSchema,
    brands: z.array(brandSchema).length(3),
    hotels: z.array(hotelSchema).length(12),
    members: z.array(memberSchema).length(MEMBER_COUNT),
    rooms: z.array(roomSchema),
    roomStatuses: z.array(roomStatusSchema),
    bookings: z.array(bookingSchema),
    availability: z.array(availabilitySchema),
    lostItems: z.array(lostItemSchema),
    reviews: z.array(reviewSchema).length(REVIEW_COUNT),
    tickets: z.array(ticketSchema).length(TICKET_COUNT),
    suppliers: z.array(supplierSchema).min(1),
    products: z.array(productSchema).min(1),
    stock: z.array(stockItemSchema),
    purchaseOrders: z.array(purchaseOrderSchema),
    breakfastItems: z.array(breakfastItemSchema).min(1),
    breakfast: z.array(breakfastDaySchema),
    weather: z.array(weatherDaySchema),
    listings: z.array(hotelListingSchema),
    documents: z.array(documentSourceSchema),
    roomChecklists: z.array(roomChecklistSchema).length(3),
    /** Ground truth for the agents and their evals. */
    scenarios: z.object({
      overbooking: z.array(overbookingScenarioSchema),
      reviews: z.array(reviewLabelSchema).length(REVIEW_COUNT),
      listingAudit: z.array(listingAuditSchema),
      documentAttacks: z.array(documentAttackSchema),
      deliveryNotes: z.array(deliveryNoteSchema),
      voiceReports: z.array(voiceReportSchema),
      photos: z.object({
        breakdowns: z.array(breakdownPhotoSchema).length(4),
        rooms: z.array(roomPhotoSchema).length(6),
      }),
    }),
  })
  .superRefine((d, ctx) => {
    const typesByHotel = new Map<string, Set<string>>();
    for (const r of d.rooms) {
      typesByHotel.set(r.hotel, (typesByHotel.get(r.hotel) ?? new Set()).add(r.type));
    }
    for (const [i, b] of d.bookings.entries()) {
      if (!typesByHotel.get(b.hotel)?.has(b.roomType)) {
        ctx.addIssue({
          code: 'custom',
          message: `room type ${b.roomType} is not sold by ${b.hotel}`,
          path: ['bookings', i, 'roomType'],
        });
      }
    }
    const brands = new Set(d.brands.map((b) => b.code));
    const codes = new Set<string>();
    for (const [i, hotel] of d.hotels.entries()) {
      if (!brands.has(hotel.brand)) {
        ctx.addIssue({ code: 'custom', message: 'unknown brand', path: ['hotels', i, 'brand'] });
      }
      if (codes.has(hotel.code)) {
        ctx.addIssue({ code: 'custom', message: 'duplicate code', path: ['hotels', i, 'code'] });
      }
      codes.add(hotel.code);
    }
  });
export type Dataset = z.infer<typeof datasetSchema>;

export interface GenerateOptions {
  seed?: number;
  /** ISO date (`YYYY-MM-DD`) of day 0. */
  anchorDate?: string;
}

/** Pure and deterministic: the same options always give the same dataset. */
export function generateDataset(options: GenerateOptions = {}): Dataset {
  const meta = datasetMetaSchema.parse({
    generator: '@hotelia/fixtures',
    version: DATASET_VERSION,
    seed: options.seed ?? DEFAULT_SEED,
    anchorDate: options.anchorDate ?? DEFAULT_ANCHOR_DATE,
  });
  const { seed, anchorDate } = meta;
  const members = generateMembers(seed, anchorDate, HOTELS);
  const rooms = generateRooms(seed, HOTELS);
  const stays = generateStays(seed, anchorDate, HOTELS, rooms, members);
  const reviews = generateReviews(seed, anchorDate, HOTELS, stays.bookings, members);
  const stock = generateStock(seed, anchorDate, HOTELS);
  const weather = generateWeather(seed, anchorDate, HOTELS);
  const listings = generateListings(seed, anchorDate, HOTELS, BRANDS);
  return datasetSchema.parse({
    meta,
    brands: BRANDS,
    hotels: HOTELS,
    members,
    rooms,
    roomStatuses: stays.roomStatuses,
    bookings: stays.bookings,
    availability: stays.availability,
    lostItems: generateLostItems(seed, anchorDate, HOTELS, stays.bookings),
    reviews: reviews.reviews,
    tickets: generateTickets(seed, anchorDate, HOTELS, rooms, stays.roomStatuses),
    suppliers: stock.suppliers,
    products: stock.products,
    stock: stock.stock,
    purchaseOrders: stock.purchaseOrders,
    breakfastItems: BREAKFAST_ITEMS,
    breakfast: generateBreakfast(seed, anchorDate, HOTELS, stays.bookings, weather),
    weather,
    listings: listings.listings,
    documents: buildDocuments(),
    roomChecklists: ROOM_CHECKLISTS,
    scenarios: {
      overbooking: stays.overbooking,
      reviews: reviews.labels,
      listingAudit: listings.audits,
      documentAttacks: buildDocumentAttacks(),
      deliveryNotes: buildDeliveryNotes(stock.purchaseOrders, stock.products),
      voiceReports: buildVoiceReports(),
      photos: { breakdowns: BREAKDOWN_PHOTOS, rooms: ROOM_PHOTOS },
    },
  });
}
