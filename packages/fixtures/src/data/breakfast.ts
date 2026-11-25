import type { BreakfastItem, BreakfastItemCode } from '@hotelia/shared';

/** Items whose quantities the chef prepares each morning (3.3). Costs are fictional. */
export const BREAKFAST_ITEMS: readonly BreakfastItem[] = [
  { code: 'croissant', name: 'Croissant', unit: 'piece', unitWeightKg: 0.06, unitCostEur: 0.35 },
  {
    code: 'painAuChocolat',
    name: 'Pain au chocolat',
    unit: 'piece',
    unitWeightKg: 0.07,
    unitCostEur: 0.39,
  },
  { code: 'bread', name: 'Pain (portion)', unit: 'portion', unitWeightKg: 0.05, unitCostEur: 0.12 },
  { code: 'yogurt', name: 'Yaourt nature', unit: 'piece', unitWeightKg: 0.125, unitCostEur: 0.27 },
  {
    code: 'eggs',
    name: 'Œufs brouillés (portion)',
    unit: 'portion',
    unitWeightKg: 0.1,
    unitCostEur: 0.42,
  },
  { code: 'orangeJuice', name: "Jus d'orange", unit: 'litre', unitWeightKg: 1, unitCostEur: 1.7 },
];

/**
 * Units eaten per breakfast served, by kind of guest: business travellers eat quickly and
 * leave early (« 20 % de croissants en moins : groupe d'affaires qui part tôt »).
 */
export const EATEN_PER_COVER: Record<BreakfastItemCode, { business: number; leisure: number }> = {
  croissant: { business: 0.55, leisure: 0.95 },
  painAuChocolat: { business: 0.3, leisure: 0.65 },
  bread: { business: 0.6, leisure: 0.9 },
  yogurt: { business: 0.3, leisure: 0.5 },
  eggs: { business: 0.55, leisure: 0.6 },
  orangeJuice: { business: 0.12, leisure: 0.2 },
};

/** Occupancy by month (January first), relative to the yearly average. */
export const SEASON: Record<'business' | 'leisure', readonly number[]> = {
  business: [0.9, 1, 1.05, 1, 1, 1.05, 0.85, 0.65, 1.05, 1.05, 1, 0.85],
  leisure: [0.72, 0.78, 0.88, 0.95, 1.02, 1.12, 1.25, 1.3, 1.05, 0.95, 0.8, 0.88],
};

/**
 * Simulated climate of the cities of the group: yearly mean and amplitude of the daily maximum
 * temperature, chance of rain on a given day, chance of sun on a dry day.
 */
export const CLIMATE: Record<
  string,
  { meanMaxC: number; amplitudeC: number; rain: number; sun: number }
> = {
  Lyon: { meanMaxC: 16.5, amplitudeC: 10, rain: 0.3, sun: 0.55 },
  Paris: { meanMaxC: 16, amplitudeC: 8.5, rain: 0.34, sun: 0.5 },
  Marseille: { meanMaxC: 20, amplitudeC: 9, rain: 0.17, sun: 0.72 },
  Bordeaux: { meanMaxC: 18, amplitudeC: 8.5, rain: 0.33, sun: 0.55 },
  Nice: { meanMaxC: 19.5, amplitudeC: 7.5, rain: 0.17, sun: 0.72 },
  Lille: { meanMaxC: 14.5, amplitudeC: 8, rain: 0.4, sun: 0.42 },
};
