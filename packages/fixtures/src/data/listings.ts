import type { Amenity, HotelCode, ListingFacts, ListingSource } from '@hotelia/shared';
import type { ListingField } from '../scenarios.js';

/** An amenity shown by one source but absent from the hotel (`add`), or forgotten (`remove`). */
interface AmenityIssue {
  hotel: HotelCode;
  source: ListingSource;
  field: 'amenities';
  add?: Amenity;
  remove?: Amenity;
}

/** A wrong value in one source, derived from the correct facts. */
interface ValueIssue {
  hotel: HotelCode;
  source: ListingSource;
  field: Exclude<ListingField, 'amenities'>;
  wrong: (reference: ListingFacts) => string | number | null;
}

export type PlannedListingIssue = AmenityIssue | ValueIssue;

/** Changes one digit of the postal code: a typo an auditor must catch. */
const postalCodeTypo = (address: string): string =>
  address.replace(
    /\b(\d{4})(\d)\b/,
    (_, head: string, last: string) => `${head}${(Number(last) + 1) % 10}`,
  );

/**
 * Inconsistencies injected in the listings (5.1), on 6 hotels. Each is in one source only; the
 * two others agree with the hotel data. The other 6 hotels are consistent everywhere.
 */
export const LISTING_ISSUES: readonly PlannedListingIssue[] = [
  // « Piscine indiquée sur le site, absente ailleurs » (docs/FONCTIONNALITES.md, 5.1).
  { hotel: 'AUR-LYS-01', source: 'brandSite', field: 'amenities', add: 'pool' },
  { hotel: 'AUR-LYS-01', source: 'assistantApp', field: 'checkIn', wrong: () => '14:00' },
  { hotel: 'AUR-LYS-01', source: 'searchEngine', field: 'breakfast.priceEur', wrong: () => 16 },
  { hotel: 'OMB-LYS-01', source: 'searchEngine', field: 'stars', wrong: () => 4 },
  { hotel: 'OMB-LYS-01', source: 'assistantApp', field: 'amenities', remove: 'spa' },
  {
    hotel: 'ESC-PAR-01',
    source: 'assistantApp',
    field: 'parkingPricePerNightEur',
    wrong: () => 15,
  },
  // The hotel was renamed: the search engine still shows the former name.
  {
    hotel: 'AUR-MRS-01',
    source: 'searchEngine',
    field: 'name',
    wrong: () => 'Aurore Marseille Centre',
  },
  { hotel: 'AUR-MRS-01', source: 'brandSite', field: 'breakfast.end', wrong: () => '10:00' },
  { hotel: 'AUR-MRS-01', source: 'assistantApp', field: 'amenities', remove: 'pool' },
  { hotel: 'OMB-NCE-01', source: 'assistantApp', field: 'checkOut', wrong: () => '11:00' },
  { hotel: 'OMB-NCE-01', source: 'searchEngine', field: 'amenities', remove: 'airportShuttle' },
  {
    hotel: 'OMB-NCE-01',
    source: 'brandSite',
    field: 'phone',
    wrong: (r) => r.phone.replace(/ 30 /, ' 31 '),
  },
  {
    hotel: 'ESC-LIL-01',
    source: 'searchEngine',
    field: 'address',
    wrong: (r) => postalCodeTypo(r.address),
  },
];

export const AMENITY_LABELS: Record<Amenity, { fr: string; en: string }> = {
  wifi: { fr: 'Wi-Fi gratuit', en: 'free Wi-Fi' },
  parking: { fr: 'parking', en: 'parking' },
  evCharging: { fr: 'bornes de recharge', en: 'EV charging' },
  restaurant: { fr: 'restaurant', en: 'restaurant' },
  bar: { fr: 'bar', en: 'bar' },
  roomService: { fr: 'service en chambre', en: 'room service' },
  gym: { fr: 'salle de sport', en: 'gym' },
  pool: { fr: 'piscine', en: 'swimming pool' },
  spa: { fr: 'spa', en: 'spa' },
  meetingRooms: { fr: 'salles de réunion', en: 'meeting rooms' },
  airportShuttle: { fr: 'navette aéroport', en: 'airport shuttle' },
  petFriendly: { fr: 'animaux acceptés', en: 'pets allowed' },
};
