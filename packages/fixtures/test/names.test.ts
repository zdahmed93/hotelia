import { describe, expect, it } from 'vitest';
import { REAL_HOTEL_BRANDS } from '../src/brand-guard.js';
import { RESERVED_LAST_NAMES, randomName, slug } from '../src/names.js';
import { createRng } from '../src/random.js';

describe('names', () => {
  it('slugs accents and separators away (e-mail local parts)', () => {
    expect(slug('Hélène')).toBe('helene');
    expect(slug("D'Artagnan-Lefèvre Ñúñez")).toBe('d-artagnan-lefevre-nunez');
  });

  it('never draws a real hotel brand as a name', () => {
    const rng = createRng(1, 'names-test');
    for (let i = 0; i < 2_000; i++) {
      const { firstName, lastName } = randomName(rng, 'en');
      expect(`${firstName} ${lastName}`).not.toMatch(REAL_HOTEL_BRANDS);
    }
  });

  it('never gives a random guest the surname of a scenario character', () => {
    const rng = createRng(2, 'names-test');
    for (let i = 0; i < 2_000; i++) {
      expect(RESERVED_LAST_NAMES.has(randomName(rng, 'fr').lastName)).toBe(false);
    }
  });

  it('gives the same names for the same seed and stream', () => {
    const draw = (seed: number) => {
      const rng = createRng(seed, 'names-test');
      return Array.from({ length: 5 }, () => randomName(rng, 'fr'));
    };
    expect(draw(3)).toEqual(draw(3));
    expect(draw(3)).not.toEqual(draw(4));
  });
});
