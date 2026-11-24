import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ANCHOR_DATE,
  DEFAULT_SEED,
  datasetSchema,
  generateDataset,
  OWNER_PORTFOLIO,
} from '../src/index.js';

const dataset = generateDataset();

describe('brands and hotels', () => {
  it('validates against the dataset schema', () => {
    expect(() => datasetSchema.parse(dataset)).not.toThrow();
  });

  it('records the seed and the anchor date it was generated with', () => {
    expect(dataset.meta).toMatchObject({ seed: DEFAULT_SEED, anchorDate: DEFAULT_ANCHOR_DATE });
    const custom = generateDataset({ seed: 7, anchorDate: '2027-03-15' });
    expect(custom.meta).toMatchObject({ seed: 7, anchorDate: '2027-03-15' });
  });

  it('has 3 brands, one per segment', () => {
    expect(dataset.brands.map((b) => b.segment).sort()).toEqual(['economy', 'luxury', 'midscale']);
  });

  it('has 12 hotels with unique codes, each of a known brand', () => {
    expect(dataset.hotels).toHaveLength(12);
    expect(new Set(dataset.hotels.map((h) => h.code)).size).toBe(12);
    const brands = new Set(dataset.brands.map((b) => b.code));
    for (const hotel of dataset.hotels) {
      expect(brands.has(hotel.brand)).toBe(true);
      expect(hotel.code.startsWith(`${hotel.brand}-`)).toBe(true);
    }
  });

  it('keeps the phase 0 hotels: Marc and Léa work at AUR-LYS-01', () => {
    const codes = dataset.hotels.map((h) => h.code);
    expect(codes).toContain('AUR-LYS-01');
    expect(codes).toContain('AUR-LYS-02');
  });

  it('has 4 neighbouring hotels in Lyon, of the 3 brands (relocation targets for 2.3)', () => {
    const lyon = dataset.hotels.filter((h) => h.city === 'Lyon');
    expect(lyon).toHaveLength(4);
    expect(new Set(lyon.map((h) => h.brand)).size).toBe(3);
    const marc = lyon.find((h) => h.code === 'AUR-LYS-01');
    for (const hotel of lyon) {
      const km = distanceKm(marc ?? hotel, hotel);
      expect(km).toBeLessThan(6);
    }
  });

  it('numbers rooms with room 312 existing at Marc’s hotel (voice report example of 3.4)', () => {
    const marc = dataset.hotels.find((h) => h.code === 'AUR-LYS-01');
    expect(marc?.floors).toBeGreaterThanOrEqual(3);
    expect(marc?.roomsPerFloor).toBeGreaterThanOrEqual(12);
  });

  it('gives Sophie a portfolio of 5 existing hotels, Marc’s included', () => {
    const codes = new Set(dataset.hotels.map((h) => h.code));
    expect(OWNER_PORTFOLIO).toHaveLength(5);
    expect(new Set(OWNER_PORTFOLIO).size).toBe(5);
    for (const code of OWNER_PORTFOLIO) expect(codes.has(code)).toBe(true);
    expect(OWNER_PORTFOLIO).toContain('AUR-LYS-01');
  });
});

function distanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
