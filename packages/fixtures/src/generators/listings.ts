import {
  listingSourceSchema,
  type Brand,
  type Hotel,
  type HotelListing,
  type ListingFacts,
  type ListingSource,
} from '@hotelia/shared';
import { AMENITY_LABELS, LISTING_ISSUES } from '../data/listings.js';
import { addDays } from '../dates.js';
import { slug } from '../names.js';
import { createRng } from '../random.js';
import type { ListingAudit, ListingIssue } from '../scenarios.js';

export interface ListingsResult {
  listings: HotelListing[];
  audits: ListingAudit[];
}

/** Hotel phone numbers, in the landline range reserved for fiction (+33 1 99 00 30 xx). */
const phoneOf = (index: number): string => `+33 1 99 00 30 ${String(index + 1).padStart(2, '0')}`;

/** How each source writes an address (`<street>, <postal code> <city>`) and a phone number. */
const FORMAT: Record<
  ListingSource,
  { address: (a: string) => string; phone: (p: string) => string }
> = {
  brandSite: { address: (a) => a, phone: (p) => p },
  assistantApp: { address: (a) => `${a}, France`, phone: (p) => p.replaceAll(' ', '') },
  searchEngine: {
    address: (a) => a.replace(', ', ' '),
    phone: (p) => p.replace('+33 ', '0'),
  },
};

/** Days since the last update of a listing, by source (min, max). */
const FRESHNESS: Record<ListingSource, [number, number]> = {
  brandSite: [0, 60],
  assistantApp: [0, 120],
  searchEngine: [0, 200],
};

const euros = (n: number, language: 'fr' | 'en'): string =>
  language === 'fr' ? `${n.toFixed(2).replace('.', ',')} €` : `€${n.toFixed(2)}`;

export function generateListings(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  brands: readonly Brand[],
): ListingsResult {
  const listings: HotelListing[] = [];
  const audits: ListingAudit[] = [];

  hotels.forEach((hotel, index) => {
    const rng = createRng(seed, `listings:${hotel.code}`);
    const brand = brands.find((b) => b.code === hotel.brand);
    if (!brand) throw new Error(`Unknown brand ${hotel.brand}`);
    const reference: ListingFacts = {
      name: hotel.name,
      address: `${hotel.address}, ${hotel.postalCode} ${hotel.city}`,
      phone: phoneOf(index),
      stars: hotel.stars,
      checkIn: hotel.checkIn,
      checkOut: hotel.checkOut,
      breakfast: { ...hotel.breakfast },
      amenities: [...hotel.amenities],
      parkingPricePerNightEur: hotel.parkingPricePerNightEur,
    };
    const issues: ListingIssue[] = [];

    for (const source of listingSourceSchema.options) {
      const facts: ListingFacts = structuredClone(reference);
      const planned = LISTING_ISSUES.filter((i) => i.hotel === hotel.code && i.source === source);
      for (const issue of planned) {
        if (issue.field === 'amenities') {
          if (issue.add) facts.amenities.push(issue.add);
          if (issue.remove) facts.amenities = facts.amenities.filter((a) => a !== issue.remove);
        } else {
          setFact(facts, issue.field, issue.wrong(reference));
        }
      }
      if (source !== 'brandSite') facts.amenities = rng.shuffle(facts.amenities);
      facts.address = FORMAT[source].address(facts.address);
      facts.phone = FORMAT[source].phone(facts.phone);

      for (const issue of planned) {
        if (issue.field === 'amenities') {
          if (issue.add)
            issues.push({ source, field: 'amenities', listed: issue.add, expected: null });
          if (issue.remove)
            issues.push({ source, field: 'amenities', listed: null, expected: issue.remove });
        } else {
          issues.push({
            source,
            field: issue.field,
            listed: getFact(facts, issue.field),
            expected: getFact(reference, issue.field),
          });
        }
      }

      // A listing showing a former name has not been updated for more than a year.
      const stale = planned.some((i) => i.field === 'name');
      const [min, max] = FRESHNESS[source];
      listings.push({
        hotel: hotel.code,
        source,
        ...facts,
        url: urlOf(source, hotel, brand),
        description: describe(source, facts, hotel),
        updatedOn: addDays(anchorDate, -(stale ? rng.int(400, 500) : rng.int(min, max))),
      });
    }
    audits.push({ hotel: hotel.code, reference, issues });
  });
  return { listings, audits };
}

type ScalarField = Exclude<ListingIssue['field'], 'amenities'>;

function getFact(facts: ListingFacts, field: ScalarField): string | number | null {
  switch (field) {
    case 'breakfast.start':
      return facts.breakfast.start;
    case 'breakfast.end':
      return facts.breakfast.end;
    case 'breakfast.priceEur':
      return facts.breakfast.priceEur;
    default:
      return facts[field];
  }
}

function setFact(facts: ListingFacts, field: ScalarField, value: string | number | null): void {
  const text = () => {
    if (typeof value !== 'string') throw new Error(`${field} must be a string`);
    return value;
  };
  const number = () => {
    if (typeof value !== 'number') throw new Error(`${field} must be a number`);
    return value;
  };
  switch (field) {
    case 'name':
    case 'address':
    case 'phone':
    case 'checkIn':
    case 'checkOut':
      facts[field] = text();
      return;
    case 'breakfast.start':
      facts.breakfast.start = text();
      return;
    case 'breakfast.end':
      facts.breakfast.end = text();
      return;
    case 'breakfast.priceEur':
      facts.breakfast.priceEur = number();
      return;
    case 'stars':
      facts.stars = number();
      return;
    case 'parkingPricePerNightEur':
      facts.parkingPricePerNightEur = value === null ? null : number();
      return;
  }
}

function urlOf(source: ListingSource, hotel: Hotel, brand: Brand): string {
  switch (source) {
    case 'brandSite':
      return `https://www.${slug(brand.name)}.example/hotels/${slug(`${hotel.city} ${hotel.district}`)}`;
    case 'assistantApp':
      return `https://assistant.example/hotels/${hotel.code.toLowerCase()}`;
    case 'searchEngine':
      return `https://search.example/place/${slug(hotel.name)}`;
  }
}

function describe(source: ListingSource, f: ListingFacts, hotel: Hotel): string {
  const { start, end, priceEur } = f.breakfast;
  if (source === 'assistantApp') {
    const amenities = f.amenities.map((a) => AMENITY_LABELS[a].en).join(', ');
    const parking =
      f.parkingPricePerNightEur === null
        ? ''
        : ` Parking ${euros(f.parkingPricePerNightEur, 'en')} per night.`;
    return (
      `${f.name}: ${f.stars}-star hotel in ${hotel.city} (${hotel.district}). Check-in from ` +
      `${f.checkIn}, check-out by ${f.checkOut}. Breakfast ${start}–${end} ` +
      `(${euros(priceEur, 'en')}). Amenities: ${amenities}.${parking}`
    );
  }
  const amenities = f.amenities.map((a) => AMENITY_LABELS[a].fr).join(', ');
  if (source === 'searchEngine') {
    return (
      `Hôtel ${f.stars} étoiles · ${hotel.city} · Arrivée ${f.checkIn} · Départ ${f.checkOut} · ` +
      `${amenities}`
    );
  }
  const parking =
    f.parkingPricePerNightEur === null
      ? ''
      : ` Parking à ${euros(f.parkingPricePerNightEur, 'fr')} la nuit.`;
  return (
    `${f.name} : hôtel ${f.stars} étoiles au cœur du quartier ${hotel.district} à ` +
    `${hotel.city}. Arrivée à partir de ${f.checkIn}, départ avant ${f.checkOut}. ` +
    `Petit-déjeuner de ${start} à ${end} (${euros(priceEur, 'fr')}). ` +
    `Sur place : ${amenities}.${parking}`
  );
}
