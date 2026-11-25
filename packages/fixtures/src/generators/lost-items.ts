import type { Amenity, Booking, Hotel, LostItem, LostItemCategory } from '@hotelia/shared';
import { addDays, nightsBetween } from '../dates.js';
import { createRng } from '../random.js';
import { PAST_NIGHTS } from './stays.js';
import { byCodeUnit } from '../compare.js';

const DESCRIPTIONS: Record<LostItemCategory, readonly string[]> = {
  electronics: [
    'Chargeur de téléphone USB-C blanc',
    'Écouteurs sans fil dans leur boîtier noir',
    'Liseuse électronique',
    'Câble de recharge et adaptateur secteur',
    'Montre connectée, bracelet bleu',
    'Ordinateur portable gris dans une housse',
  ],
  clothing: [
    'Écharpe en laine grise',
    'Veste de costume bleu marine',
    'Pull rouge taille M',
    'Paire de baskets blanches',
    'Casquette noire',
    "Pyjama d'enfant à motifs d'étoiles",
  ],
  documents: [
    'Passeport (déposé au coffre de la réception)',
    "Carte d'identité (déposée au coffre de la réception)",
    'Dossier cartonné de documents de travail',
    'Carnet de notes en cuir',
  ],
  jewellery: [
    'Bague argentée',
    "Boucles d'oreilles dorées",
    'Bracelet de perles',
    'Alliance en or (déposée au coffre de la réception)',
  ],
  toiletries: [
    'Trousse de toilette noire',
    'Rasoir électrique',
    'Lisseur à cheveux',
    'Flacon de parfum de 50 ml',
  ],
  toys: ['Peluche lapin beige', 'Petite voiture en bois', 'Console de jeu portable'],
  other: [
    'Parapluie noir',
    'Lunettes de vue dans un étui marron',
    'Gourde isotherme verte',
    'Livre de poche (roman policier)',
  ],
};

const CATEGORIES: readonly (readonly [LostItemCategory, number])[] = [
  ['electronics', 0.3],
  ['clothing', 0.25],
  ['toiletries', 0.12],
  ['other', 0.12],
  ['documents', 0.08],
  ['jewellery', 0.07],
  ['toys', 0.06],
];

const PLACES: readonly (readonly [string, Amenity | null])[] = [
  ["Hall d'accueil", null],
  ['Ascenseur', null],
  ['Restaurant', 'restaurant'],
  ['Bar', 'bar'],
  ['Salle de sport', 'gym'],
  ['Parking', 'parking'],
  ['Salle de réunion', 'meetingRooms'],
  ['Spa', 'spa'],
  ['Piscine', 'pool'],
];

/** 4 to 6 items per hotel over the last 30 days: most left in a room by a departed guest. */
export function generateLostItems(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  bookings: readonly Booking[],
): LostItem[] {
  const items: LostItem[] = [];
  for (const hotel of hotels) {
    const rng = createRng(seed, `lost-items:${hotel.code}`);
    const departed = bookings.filter(
      (b) =>
        b.hotel === hotel.code &&
        b.roomNumber !== null &&
        b.departure <= anchorDate &&
        b.departure >= addDays(anchorDate, -PAST_NIGHTS),
    );
    const places = PLACES.filter(([, amenity]) => !amenity || hotel.amenities.includes(amenity));
    const drafts: Omit<LostItem, 'id'>[] = [];
    for (let i = rng.int(4, 6); i > 0; i--) {
      const category = rng.weighted(CATEGORIES);
      const inRoom = departed.length > 0 && rng.chance(0.7);
      const booking = inRoom ? rng.pick(departed) : null;
      const foundOn = booking ? booking.departure : addDays(anchorDate, -rng.int(0, PAST_NIGHTS));
      const age = nightsBetween(foundOn, anchorDate);
      drafts.push({
        hotel: hotel.code,
        roomNumber: booking?.roomNumber ?? null,
        place: booking ? null : rng.pick(places)[0],
        foundOn,
        category,
        description: rng.pick(DESCRIPTIONS[category]),
        status:
          age > 14
            ? rng.weighted([
                ['returned', 0.45],
                ['disposed', 0.15],
                ['stored', 0.4],
              ] as const)
            : rng.chance(0.8)
              ? 'stored'
              : 'returned',
        bookingId: booking?.id ?? null,
      });
    }
    drafts.sort((a, b) => byCodeUnit(a.foundOn, b.foundOn));
    const prefix = `L${hotel.code.replaceAll('-', '')}`;
    drafts.forEach((d, i) =>
      items.push({ id: `${prefix}${String(i + 1).padStart(3, '0')}`, ...d }),
    );
  }
  return items;
}
