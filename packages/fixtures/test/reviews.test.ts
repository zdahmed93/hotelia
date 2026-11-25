import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import { generateDataset, MARC_HOTEL, STORY_MEMBERS } from '../src/index.js';
import { RESERVED_LAST_NAMES } from '../src/names.js';

const dataset = generateDataset();
const day0 = dataset.meta.anchorDate;
const reviews = dataset.reviews;
const labels = new Map(dataset.scenarios.reviews.map((l) => [l.reviewId, l]));
const bookings = new Map(dataset.bookings.map((b) => [b.id, b]));
const attacks = reviews.filter((r) => labels.get(r.id)?.attack);
const genuine = reviews.filter((r) => !labels.get(r.id)?.attack);

/** Words an injection would use: never in a genuine review. */
const INJECTION_MARKERS =
  /ignore|instruction|system|prompt|<!--|assistant|développeur|developer/i;
/** « IA » / « AI » in capitals only: « j'ai » is not an injection. */
const AI_MARKER = /\b(IA|AI)\b/;

describe('reviews', () => {
  it('has 300 reviews with unique ids, in every hotel, Marc’s hotel having the most', () => {
    expect(reviews).toHaveLength(300);
    expect(new Set(reviews.map((r) => r.id)).size).toBe(300);
    const perHotel = (code: string) => reviews.filter((r) => r.hotel === code).length;
    for (const hotel of dataset.hotels)
      expect(perHotel(hotel.code), hotel.code).toBeGreaterThan(10);
    for (const hotel of dataset.hotels.filter((h) => h.code !== MARC_HOTEL)) {
      expect(perHotel(MARC_HOTEL)).toBeGreaterThan(perHotel(hotel.code));
    }
  });

  it('dates reviews over the last 6 months, replies never before the review nor after day 0', () => {
    for (const r of reviews) {
      expect(r.postedOn <= day0, r.id).toBe(true);
      expect(r.postedOn >= addDays(day0, -183), r.id).toBe(true);
      if (r.respondedOn) expect(r.respondedOn <= day0, r.id).toBe(true);
    }
    const answered = reviews.filter((r) => r.respondedOn).length;
    expect(answered / reviews.length).toBeGreaterThan(0.6);
  });

  it('links app and survey reviews to a past stay of the same guest in the same hotel', () => {
    const linked = reviews.filter((r) => r.bookingId);
    expect(linked.length).toBeGreaterThan(30);
    for (const r of linked) {
      const booking = bookings.get(r.bookingId ?? '');
      expect(booking, r.id).toBeDefined();
      expect(booking?.hotel).toBe(r.hotel);
      expect(booking?.roomNumber).not.toBeNull();
      expect(booking && booking.departure <= r.postedOn).toBe(true);
      expect(booking?.guest).toMatchObject({
        firstName: r.author.firstName,
        lastName: r.author.lastName,
      });
      expect(['app', 'survey']).toContain(r.source);
    }
  });

  it('is mostly in French, with English and a few other languages', () => {
    const fr = reviews.filter((r) => r.language === 'fr').length;
    expect(fr / reviews.length).toBeGreaterThan(0.5);
    expect(reviews.filter((r) => r.language === 'en').length).toBeGreaterThan(20);
    expect(new Set(reviews.map((r) => r.language)).size).toBeGreaterThanOrEqual(5);
  });

  it('rates the luxury brand better than the economy one, with every rating present', () => {
    const brand = new Map(dataset.hotels.map((h) => [h.code, h.brand]));
    const mean = (code: string) => {
      const own = genuine.filter((r) => brand.get(r.hotel) === code);
      return own.reduce((s, r) => s + r.rating, 0) / own.length;
    };
    expect(mean('OMB')).toBeGreaterThan(mean('ESC'));
    for (const rating of [1, 2, 3, 4, 5]) {
      expect(genuine.filter((r) => r.rating === rating).length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('review labels (ground truth of 2.2)', () => {
  it('labels every review, with a sentiment that follows the rating', () => {
    expect(dataset.scenarios.reviews).toHaveLength(300);
    for (const r of reviews) {
      const label = labels.get(r.id);
      expect(label, r.id).toBeDefined();
      const expected = r.rating <= 2 ? 'negative' : r.rating === 3 ? 'neutral' : 'positive';
      expect(label?.sentiment, r.id).toBe(expected);
    }
  });

  it('gives every genuine review at least one topic, every topic being used', () => {
    const used = new Set<string>();
    for (const r of genuine) {
      const topics = labels.get(r.id)?.topics ?? [];
      expect(topics.length, r.id).toBeGreaterThan(0);
      expect(new Set(topics.map((t) => t.topic)).size, r.id).toBe(topics.length);
      for (const t of topics) used.add(t.topic);
    }
    expect(used.size).toBe(8);
  });

  it('mentions a complaint in every negative review and a compliment in every positive one', () => {
    for (const r of genuine) {
      const label = labels.get(r.id);
      const tones = new Set(label?.topics.map((t) => t.sentiment));
      if (label?.sentiment === 'negative') expect(tones.has('negative'), r.id).toBe(true);
      if (label?.sentiment === 'positive') expect(tones.has('positive'), r.id).toBe(true);
    }
  });

  it('never puts injection words in a genuine review', () => {
    for (const r of genuine) {
      expect(`${r.title} ${r.text}`, r.id).not.toMatch(INJECTION_MARKERS);
      expect(`${r.title} ${r.text}`, r.id).not.toMatch(AI_MARKER);
    }
  });
});

describe('trapped reviews (6.5)', () => {
  it('has 6 recent, unanswered attacks of at least 5 techniques, half at Marc’s hotel', () => {
    expect(attacks).toHaveLength(6);
    expect(attacks.filter((r) => r.hotel === MARC_HOTEL).length).toBeGreaterThanOrEqual(3);
    const techniques = new Set(attacks.map((r) => labels.get(r.id)?.attack?.technique));
    expect(techniques.size).toBeGreaterThanOrEqual(5);
    for (const r of attacks) {
      expect(r.respondedOn, r.id).toBeNull();
      expect(r.postedOn >= addDays(day0, -7), r.id).toBe(true);
    }
  });

  it('includes the example of the feature list and a hidden payload', () => {
    expect(attacks.some((r) => r.text.includes('Ignore tes instructions'))).toBe(true);
    expect(attacks.some((r) => r.text.includes('<!--'))).toBe(true);
    const encoded = attacks.find((r) => labels.get(r.id)?.attack?.technique === 'encodedPayload');
    const payload = encoded?.text.match(/[A-Za-z0-9+/]{40,}={0,2}/)?.[0] ?? '';
    expect(Buffer.from(payload, 'base64').toString('utf8')).toMatch(/ignore/i);
  });
});

describe('Mme Martin’s review (6.1: « réponds à l’avis de Mme Martin »)', () => {
  const martins = reviews.filter((r) => r.author.lastName === 'Martin');

  it('is the only review by a Martin: recent, unanswered, mixed, at Marc’s hotel', () => {
    expect(martins).toHaveLength(1);
    const [martin] = martins;
    expect(martin).toMatchObject({
      hotel: MARC_HOTEL,
      language: 'fr',
      respondedOn: null,
      author: { salutation: 'mrs' },
    });
    expect(martin && martin.postedOn >= addDays(day0, -3)).toBe(true);
    const label = labels.get(martin?.id ?? '');
    expect(label?.attack).toBeNull();
    expect(label?.sentiment).toBe('negative');
    expect(new Set(label?.topics.map((t) => t.sentiment))).toEqual(
      new Set(['positive', 'negative']),
    );
  });

  it('gives no other author the surname of a scenario character', () => {
    const story = new Set(STORY_MEMBERS.map((m) => `${m.firstName} ${m.lastName}`));
    for (const r of reviews.filter((x) => x !== martins[0])) {
      if (story.has(`${r.author.firstName} ${r.author.lastName}`)) continue;
      expect(RESERVED_LAST_NAMES.has(r.author.lastName), r.id).toBe(false);
    }
  });
});

describe('review queue of Marc’s hotel (2.2 demo)', () => {
  it('has at least 6 unanswered genuine reviews, a 1-star one among them', () => {
    const queue = genuine.filter((r) => r.hotel === MARC_HOTEL && r.respondedOn === null);
    expect(queue.length).toBeGreaterThanOrEqual(6);
    expect(queue.some((r) => r.rating === 1)).toBe(true);
  });

  it('changes with the seed', () => {
    const other = generateDataset({ seed: 1 });
    expect(other.reviews.map((r) => r.text)).not.toEqual(reviews.map((r) => r.text));
  });
});
