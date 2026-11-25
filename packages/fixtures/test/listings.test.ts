import type { HotelListing, ListingFacts } from '@hotelia/shared';
import { describe, expect, it } from 'vitest';
import { generateDataset, MARC_HOTEL, type ListingIssue } from '../src/index.js';

const dataset = generateDataset();
const audits = new Map(dataset.scenarios.listingAudit.map((a) => [a.hotel, a]));
const hotels = new Map(dataset.hotels.map((h) => [h.code, h]));

/** Format differences are not inconsistencies: what an auditor must normalise. */
const normaliseAddress = (a: string) =>
  a
    .toLowerCase()
    .replace(/,?\s*france$/, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const normalisePhone = (p: string) => p.replace(/\D/g, '').replace(/^0/, '33');

/** Every difference between a listing and the reference, in the shape of the ground truth. */
function differences(listing: HotelListing, reference: ListingFacts): ListingIssue[] {
  const found: ListingIssue[] = [];
  const add = (
    field: ListingIssue['field'],
    listed: ListingIssue['listed'],
    expected: ListingIssue['expected'],
  ) => found.push({ source: listing.source, field, listed, expected });
  if (listing.name !== reference.name) add('name', listing.name, reference.name);
  if (normaliseAddress(listing.address) !== normaliseAddress(reference.address))
    add('address', listing.address, reference.address);
  if (normalisePhone(listing.phone) !== normalisePhone(reference.phone))
    add('phone', listing.phone, reference.phone);
  if (listing.stars !== reference.stars) add('stars', listing.stars, reference.stars);
  if (listing.checkIn !== reference.checkIn) add('checkIn', listing.checkIn, reference.checkIn);
  if (listing.checkOut !== reference.checkOut)
    add('checkOut', listing.checkOut, reference.checkOut);
  for (const key of ['start', 'end', 'priceEur'] as const) {
    if (listing.breakfast[key] !== reference.breakfast[key])
      add(`breakfast.${key}`, listing.breakfast[key], reference.breakfast[key]);
  }
  for (const a of listing.amenities.filter((x) => !reference.amenities.includes(x)))
    add('amenities', a, null);
  for (const a of reference.amenities.filter((x) => !listing.amenities.includes(x)))
    add('amenities', null, a);
  if (listing.parkingPricePerNightEur !== reference.parkingPricePerNightEur)
    add(
      'parkingPricePerNightEur',
      listing.parkingPricePerNightEur,
      reference.parkingPricePerNightEur,
    );
  return found;
}

const key = (i: ListingIssue) => JSON.stringify([i.source, i.field, i.listed, i.expected]);

describe('hotel listings (5.1)', () => {
  it('has one listing per hotel and source, with .example URLs', () => {
    expect(dataset.listings).toHaveLength(dataset.hotels.length * 3);
    expect(new Set(dataset.listings.map((l) => `${l.hotel}/${l.source}`)).size).toBe(36);
    for (const l of dataset.listings) expect(new URL(l.url).hostname).toMatch(/\.example$/);
  });

  it('builds the reference from the hotel data', () => {
    expect(audits.size).toBe(12);
    for (const [code, audit] of audits) {
      const hotel = hotels.get(code);
      expect(audit.reference).toMatchObject({
        name: hotel?.name,
        stars: hotel?.stars,
        checkIn: hotel?.checkIn,
        checkOut: hotel?.checkOut,
        breakfast: hotel?.breakfast,
        parkingPricePerNightEur: hotel?.parkingPricePerNightEur,
      });
      expect([...audit.reference.amenities].sort()).toEqual([...(hotel?.amenities ?? [])].sort());
      expect(audit.reference.address).toContain(hotel?.postalCode);
    }
  });

  it('formats address and phone differently from one source to another', () => {
    for (const hotel of dataset.hotels) {
      const own = dataset.listings.filter((l) => l.hotel === hotel.code);
      expect(new Set(own.map((l) => l.address)).size, hotel.code).toBe(3);
      expect(new Set(own.map((l) => l.phone)).size, hotel.code).toBe(3);
    }
  });

  it('differs from the reference exactly where the ground truth says', () => {
    for (const [code, audit] of audits) {
      const found = dataset.listings
        .filter((l) => l.hotel === code)
        .flatMap((l) => differences(l, audit.reference))
        .map(key)
        .sort();
      expect(found, code).toEqual(audit.issues.map(key).sort());
    }
  });

  it('injects 1 to 3 issues in 6 hotels, Marc’s included, the 6 others being consistent', () => {
    const flawed = [...audits.values()].filter((a) => a.issues.length > 0);
    expect(flawed).toHaveLength(6);
    expect(flawed.map((a) => a.hotel)).toContain(MARC_HOTEL);
    for (const a of flawed) {
      expect(a.issues.length, a.hotel).toBeGreaterThanOrEqual(1);
      expect(a.issues.length, a.hotel).toBeLessThanOrEqual(3);
    }
    const all = flawed.flatMap((a) => a.issues);
    expect(new Set(all.map((i) => i.field)).size).toBeGreaterThanOrEqual(7);
    expect(new Set(all.map((i) => i.source)).size).toBe(3);
  });

  it('has the example of the feature list: a pool on the brand site, absent elsewhere', () => {
    const marc = audits.get(MARC_HOTEL);
    expect(marc?.issues).toContainEqual({
      source: 'brandSite',
      field: 'amenities',
      listed: 'pool',
      expected: null,
    });
    const site = dataset.listings.find((l) => l.hotel === MARC_HOTEL && l.source === 'brandSite');
    expect(site?.description).toMatch(/piscine/i);
  });

  it('describes each listing with its own facts', () => {
    for (const l of dataset.listings) {
      expect(l.description, `${l.hotel}/${l.source}`).toContain(l.checkIn);
      expect(l.description).toContain(String(l.stars));
    }
  });
});
