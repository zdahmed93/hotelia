import { z } from 'zod';
import { hotelCodeSchema } from './hotel.js';

/** Breakfast items whose quantities are forecast (3.3). */
export const breakfastItemCodeSchema = z.enum([
  'croissant',
  'painAuChocolat',
  'bread',
  'yogurt',
  'eggs',
  'orangeJuice',
]);
export type BreakfastItemCode = z.infer<typeof breakfastItemCodeSchema>;

export const breakfastItemSchema = z.object({
  code: breakfastItemCodeSchema,
  /** French name shown to the chef. */
  name: z.string().min(1),
  unit: z.enum(['piece', 'portion', 'litre']),
  /** Weight of one unit, to report waste in kg. */
  unitWeightKg: z.number().positive(),
  /** Cost of one unit, to report waste in euros. */
  unitCostEur: z.number().positive(),
});
export type BreakfastItem = z.infer<typeof breakfastItemSchema>;

/**
 * Breakfast of one hotel on one morning: who slept there, how many ate, and per item what the
 * kitchen prepared, what was eaten and what was thrown away. `consumed === prepared` means the
 * item ran out before the end of the service.
 */
export const breakfastDaySchema = z
  .object({
    hotel: hotelCodeSchema,
    date: z.iso.date(),
    /** Guests (adults and children) who slept in the hotel the night before. */
    guestsInHouse: z.number().int().nonnegative(),
    /** Among them, guests whose rate includes breakfast. */
    breakfastIncludedGuests: z.number().int().nonnegative(),
    /** Share of business travellers among the guests in house. */
    businessShare: z.number().min(0).max(1),
    /** Breakfasts served. */
    covers: z.number().int().nonnegative(),
    items: z
      .array(
        z.object({
          item: breakfastItemCodeSchema,
          prepared: z.number().int().nonnegative(),
          consumed: z.number().int().nonnegative(),
          wasted: z.number().int().nonnegative(),
        }),
      )
      .length(breakfastItemCodeSchema.options.length),
    wasteKg: z.number().nonnegative(),
    wasteEur: z.number().nonnegative(),
  })
  .refine((d) => d.breakfastIncludedGuests <= d.guestsInHouse, {
    message: 'more guests with breakfast included than guests in house',
    path: ['breakfastIncludedGuests'],
  })
  .refine((d) => d.covers <= d.guestsInHouse, {
    message: 'more breakfasts than guests in house',
    path: ['covers'],
  })
  .refine((d) => d.items.every((i) => i.wasted === i.prepared - i.consumed), {
    message: 'wasted must be prepared minus consumed',
    path: ['items'],
  });
export type BreakfastDay = z.infer<typeof breakfastDaySchema>;

export const weatherConditionSchema = z.enum(['sunny', 'cloudy', 'rain', 'snow']);
export type WeatherCondition = z.infer<typeof weatherConditionSchema>;

/** Simulated weather of a city: observed before day 0, forecast from day 0 on (`weather.forecast`). */
export const weatherDaySchema = z
  .object({
    city: z.string().min(1),
    date: z.iso.date(),
    kind: z.enum(['observed', 'forecast']),
    condition: weatherConditionSchema,
    tempMinC: z.number(),
    tempMaxC: z.number(),
    precipitationMm: z.number().nonnegative(),
  })
  .refine((w) => w.tempMinC < w.tempMaxC, { message: 'tempMinC must be below tempMaxC' })
  .refine((w) => (w.condition === 'rain' || w.condition === 'snow') === w.precipitationMm > 0, {
    message: 'precipitation exactly on rainy or snowy days',
    path: ['precipitationMm'],
  });
export type WeatherDay = z.infer<typeof weatherDaySchema>;
