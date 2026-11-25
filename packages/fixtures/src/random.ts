import {
  base,
  de,
  en,
  en_GB,
  es,
  Faker,
  fr,
  generateMersenne53Randomizer,
  it,
  pt_PT,
  type LocaleDefinition,
  type Randomizer,
} from '@faker-js/faker';
import type { GuestLanguage } from '@hotelia/shared';

/**
 * Seeded randomness. Each generator draws from its own stream (`createRng(seed, 'members')`),
 * derived from the dataset seed and the stream name: adding or changing a generator never
 * shifts the values of the others. Faker is pinned to an exact version in package.json, since
 * its data can change between releases.
 */
export interface Rng {
  /** Uniform in [0, 1). */
  float(): number;
  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  weighted<T>(entries: readonly (readonly [T, number])[]): T;
  shuffle<T>(items: readonly T[]): T[];
  /** `count` distinct items, in random order. */
  sample<T>(items: readonly T[], count: number): T[];
  /** Normal distribution (Box-Muller). */
  normal(mean: number, sd: number): number;
  /** Faker for names in a language (Japanese names are not provided: see names.ts). */
  faker(language: Exclude<GuestLanguage, 'ja'>): Faker;
}

const LOCALES: Record<Exclude<GuestLanguage, 'ja'>, LocaleDefinition[]> = {
  fr: [fr, en, base],
  en: [en_GB, en, base],
  es: [es, en, base],
  de: [de, en, base],
  it: [it, en, base],
  pt: [pt_PT, en, base],
};

/** FNV-1a, 32 bits: stable stream seeds. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function createRng(seed: number, stream: string): Rng {
  const randomizer: Randomizer = generateMersenne53Randomizer(hash(`${seed}:${stream}`));
  const fakers = new Map<string, Faker>();

  const float = () => randomizer.next();
  const int = (min: number, max: number) => min + Math.floor(float() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('pick() from an empty list');
    return items[int(0, items.length - 1)] as T;
  };
  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
    }
    return copy;
  };

  return {
    float,
    int,
    chance: (p) => float() < p,
    pick,
    weighted: (entries) => {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let r = float() * total;
      for (const [value, weight] of entries) {
        r -= weight;
        if (r < 0) return value;
      }
      const last = entries.at(-1);
      if (!last) throw new Error('weighted() from an empty list');
      return last[0];
    },
    shuffle,
    sample: (items, count) => shuffle(items).slice(0, count),
    normal: (mean, sd) => {
      const u = 1 - float();
      const v = float();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    faker: (language) => {
      let faker = fakers.get(language);
      if (!faker) {
        faker = new Faker({ locale: LOCALES[language], randomizer });
        fakers.set(language, faker);
      }
      return faker;
    },
  };
}
