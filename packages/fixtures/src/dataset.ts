import {
  availabilitySchema,
  bookingSchema,
  brandSchema,
  hotelSchema,
  lostItemSchema,
  memberSchema,
  roomSchema,
  roomStatusSchema,
} from '@hotelia/shared';
import { z } from 'zod';
import { BRANDS } from './data/brands.js';
import { HOTELS } from './data/hotels.js';
import { generateLostItems } from './generators/lost-items.js';
import { generateMembers, MEMBER_COUNT } from './generators/members.js';
import { generateRooms } from './generators/rooms.js';
import { generateStays } from './generators/stays.js';
import { overbookingScenarioSchema } from './scenarios.js';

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
    /** Ground truth for the agents and their evals. */
    scenarios: z.object({
      overbooking: z.array(overbookingScenarioSchema),
    }),
  })
  .superRefine((d, ctx) => {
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
    scenarios: { overbooking: stays.overbooking },
  });
}
