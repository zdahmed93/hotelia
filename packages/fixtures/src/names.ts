import type { GuestLanguage, Salutation } from '@hotelia/shared';
import { REAL_HOTEL_BRANDS } from './brand-guard.js';
import type { Rng } from './random.js';

/** Faker's Japanese names are in kanji: romanised names read better in a French UI. */
const JA = {
  mr: ['Hiroshi', 'Takeshi', 'Daiki', 'Haruto', 'Ren', 'Sota', 'Yuto', 'Kaito', 'Riku', 'Shun'],
  mrs: ['Yui', 'Aoi', 'Hina', 'Sakura', 'Yuna', 'Mio', 'Akari', 'Rin', 'Emi', 'Naomi'],
  last: [
    'Sato',
    'Suzuki',
    'Takahashi',
    'Tanaka',
    'Ito',
    'Yamamoto',
    'Nakamura',
    'Kobayashi',
    'Kato',
    'Yoshida',
    'Yamada',
    'Sasaki',
    'Matsumoto',
    'Inoue',
    'Kimura',
  ],
} as const;

export interface PersonName {
  salutation: Salutation;
  firstName: string;
  lastName: string;
}

/**
 * Surnames of the characters of the scenarios (M. Durand in 2.1, Mme Martin in 6.1…): never
 * given to a random guest, so « M. Durand » always means the same person.
 */
export const RESERVED_LAST_NAMES: ReadonlySet<string> = new Set([
  'Durand',
  'Marchetti',
  'Watanabe',
  'Martin',
]);

const isUsable = (name: string): boolean =>
  !REAL_HOTEL_BRANDS.test(name) && !RESERVED_LAST_NAMES.has(name);

export function randomName(rng: Rng, language: GuestLanguage): PersonName {
  const salutation: Salutation = rng.chance(0.5) ? 'mr' : 'mrs';
  if (language === 'ja') {
    return { salutation, firstName: rng.pick(JA[salutation]), lastName: rng.pick(JA.last) };
  }
  const faker = rng.faker(language);
  const sex = salutation === 'mr' ? 'male' : 'female';
  const draw = (next: () => string): string => {
    let name = next();
    while (!isUsable(name)) name = next();
    return name;
  };
  return {
    salutation,
    firstName: draw(() => faker.person.firstName(sex)),
    lastName: draw(() => faker.person.lastName()),
  };
}

/** `Hélène` → `helene`; e-mail local parts. */
export const slug = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Language mix of the guests of the group: French first. */
export const GUEST_LANGUAGES: readonly (readonly [GuestLanguage, number])[] = [
  ['fr', 0.58],
  ['en', 0.14],
  ['es', 0.07],
  ['de', 0.07],
  ['it', 0.06],
  ['pt', 0.04],
  ['ja', 0.04],
];
