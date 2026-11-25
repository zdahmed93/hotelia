import type { Allergy, GuestPreference, Hotel, LoyaltyTier, Member } from '@hotelia/shared';
import { STORY_MEMBERS } from '../data/story.js';
import { addDays } from '../dates.js';
import { GUEST_LANGUAGES, randomName, slug } from '../names.js';
import { createRng } from '../random.js';

export const MEMBER_COUNT = 500;

const TIERS: readonly (readonly [LoyaltyTier, number])[] = [
  ['member', 0.45],
  ['silver', 0.25],
  ['gold', 0.17],
  ['platinum', 0.09],
  ['diamond', 0.04],
];

/** Per tier: points, past stays, years of membership (min, max). */
const TIER_PROFILE: Record<
  LoyaltyTier,
  { points: [number, number]; stays: [number, number]; years: [number, number] }
> = {
  member: { points: [0, 2_999], stays: [0, 3], years: [0, 4] },
  silver: { points: [3_000, 9_999], stays: [2, 9], years: [1, 6] },
  gold: { points: [10_000, 29_999], stays: [6, 20], years: [2, 8] },
  platinum: { points: [30_000, 79_999], stays: [12, 40], years: [3, 10] },
  diamond: { points: [80_000, 200_000], stays: [25, 90], years: [5, 14] },
};

const PREFERENCES: readonly GuestPreference[] = [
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
];
const EXCLUSIVE: readonly (readonly [GuestPreference, GuestPreference])[] = [
  ['highFloor', 'lowFloor'],
  ['kingBed', 'twinBeds'],
];
const ALLERGIES: readonly Allergy[] = ['feathers', 'gluten', 'lactose', 'nuts', 'shellfish'];
const MAIL_DOMAINS = ['courriel', 'messagerie', 'mail', 'inbox', 'post'] as const;

/** Lyon and Paris have more members than the smaller cities. */
const hotelWeight = (hotel: Hotel): number =>
  hotel.city === 'Lyon' ? 3 : hotel.city === 'Paris' ? 2 : 1;

export function generateMembers(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
): Member[] {
  const rng = createRng(seed, 'members');
  const emails = new Set(STORY_MEMBERS.map((m) => m.email));
  const phones = new Set(STORY_MEMBERS.map((m) => m.phone));
  const hotelEntries = hotels.map((h) => [h.code, hotelWeight(h)] as const);
  const members: Member[] = [...STORY_MEMBERS];

  for (let n = STORY_MEMBERS.length + 1; n <= MEMBER_COUNT; n++) {
    const language = rng.weighted(GUEST_LANGUAGES);
    const name = randomName(rng, language);
    const tier = rng.weighted(TIERS);
    const profile = TIER_PROFILE[tier];

    const local = `${slug(name.firstName)}.${slug(name.lastName)}`;
    const domain = rng.pick(MAIL_DOMAINS);
    let email = `${local}@${domain}.example`;
    for (let i = 2; emails.has(email); i++) email = `${local}${i}@${domain}.example`;
    emails.add(email);

    let phone: string;
    do {
      const digits = String(rng.int(100, 9_999)).padStart(4, '0');
      phone = `+33 6 39 98 ${digits.slice(0, 2)} ${digits.slice(2)}`;
    } while (phones.has(phone));
    phones.add(phone);

    const preferences: GuestPreference[] = [];
    for (const preference of rng.sample(PREFERENCES, rng.int(0, 3))) {
      const conflict = EXCLUSIVE.some(
        ([a, b]) =>
          (preference === a && preferences.includes(b)) ||
          (preference === b && preferences.includes(a)),
      );
      if (!conflict) preferences.push(preference);
    }
    preferences.sort((a, b) => PREFERENCES.indexOf(a) - PREFERENCES.indexOf(b));

    const years = rng.int(profile.years[0], profile.years[1]);
    members.push({
      id: `M${String(n).padStart(5, '0')}`,
      ...name,
      email,
      phone,
      language,
      tier,
      points: rng.int(profile.points[0], profile.points[1]),
      memberSince: addDays(anchorDate, -(years * 365 + rng.int(20, 364))),
      pastStays: rng.int(profile.stays[0], profile.stays[1]),
      preferences,
      allergies: rng.chance(0.12) ? [rng.pick(ALLERGIES)] : [],
      favouriteHotel: rng.chance(0.7) ? rng.weighted(hotelEntries) : null,
    });
  }
  return members;
}
