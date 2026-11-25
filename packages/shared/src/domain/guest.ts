import { z } from 'zod';
import { hotelCodeSchema } from './hotel.js';

/** Loyalty tiers, lowest to highest (fictional programme of the group). */
export const loyaltyTierSchema = z.enum(['member', 'silver', 'gold', 'platinum', 'diamond']);
export type LoyaltyTier = z.infer<typeof loyaltyTierSchema>;

/** Rank of a tier: higher is more valuable (prioritisation in 2.1 and 2.3). */
export const tierRank = (tier: LoyaltyTier): number => loyaltyTierSchema.options.indexOf(tier);

/** Languages spoken by guests and members (UI, welcome notes, interpreter 1.3). */
export const guestLanguageSchema = z.enum(['fr', 'en', 'es', 'de', 'it', 'pt', 'ja']);
export type GuestLanguage = z.infer<typeof guestLanguageSchema>;

export const salutationSchema = z.enum(['mr', 'mrs']);
export type Salutation = z.infer<typeof salutationSchema>;

export const guestPreferenceSchema = z.enum([
  'highFloor',
  'lowFloor',
  'quietRoom',
  'farFromElevator',
  'kingBed',
  'twinBeds',
  'extraPillows',
  'earlyCheckIn',
  'lateCheckOut',
  'sparklingWater',
  'vegetarian',
  'parking',
]);
export type GuestPreference = z.infer<typeof guestPreferenceSchema>;

export const allergySchema = z.enum(['feathers', 'gluten', 'lactose', 'nuts', 'shellfish']);
export type Allergy = z.infer<typeof allergySchema>;

/** `M00001`. */
export const memberIdSchema = z.string().regex(/^M\d{5}$/);

export const memberSchema = z.object({
  id: memberIdSchema,
  salutation: salutationSchema,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  /** Always in the reserved `.example` domain: never a deliverable address. */
  email: z.email().endsWith('.example'),
  /** In the range reserved for fiction by the French regulator (+33 6 39 98 xx xx). */
  phone: z.string().regex(/^\+33 6 39 98 \d{2} \d{2}$/),
  language: guestLanguageSchema,
  tier: loyaltyTierSchema,
  points: z.number().int().nonnegative(),
  memberSince: z.iso.date(),
  /** Stays completed before day 0. */
  pastStays: z.number().int().nonnegative(),
  preferences: z.array(guestPreferenceSchema),
  allergies: z.array(allergySchema),
  /** Hotel where the member stays the most, if any. */
  favouriteHotel: hotelCodeSchema.nullable(),
});
export type Member = z.infer<typeof memberSchema>;
