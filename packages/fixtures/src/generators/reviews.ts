import {
  reviewTopicSchema,
  type Booking,
  type BrandSegment,
  type GuestLanguage,
  type Hotel,
  type Review,
  type ReviewSentiment,
} from '@hotelia/shared';
import { BRANDS } from '../data/brands.js';
import {
  FRAGMENTS,
  FRAMES,
  MARTIN_REVIEW,
  OTHER_LANGUAGE_REVIEWS,
  REVIEW_ATTACKS,
  type StoryReview,
  type WrittenReview,
} from '../data/reviews.js';
import { MARC_HOTEL } from '../data/story.js';
import { addDays } from '../dates.js';
import { GUEST_LANGUAGES, randomName } from '../names.js';
import { createRng, type Rng } from '../random.js';
import type { ReviewLabel } from '../scenarios.js';
import { byCodeUnit } from '../compare.js';

export const REVIEW_COUNT = 300;
/** Reviews of Marc's hotel; the 11 others share the rest equally. */
const MARC_REVIEWS = 36;
/** Days of review history before day 0. */
export const REVIEW_HISTORY_DAYS = 180;
/** Unanswered genuine reviews forced at Marc's hotel: the queue of the 2.2 demo. */
const MARC_QUEUE = 5;

const RATINGS: Record<BrandSegment, readonly (readonly [number, number])[]> = {
  economy: [
    [1, 0.08],
    [2, 0.12],
    [3, 0.2],
    [4, 0.33],
    [5, 0.27],
  ],
  midscale: [
    [1, 0.06],
    [2, 0.1],
    [3, 0.17],
    [4, 0.37],
    [5, 0.3],
  ],
  luxury: [
    [1, 0.04],
    [2, 0.06],
    [3, 0.12],
    [4, 0.33],
    [5, 0.45],
  ],
};

/** Days between a review and the hotel's reply (min, max): the luxury brand replies faster. */
const REPLY_DELAY: Record<BrandSegment, [number, number]> = {
  economy: [1, 6],
  midscale: [1, 3],
  luxury: [0, 1],
};

const sentimentOf = (rating: number): ReviewSentiment =>
  rating <= 2 ? 'negative' : rating === 3 ? 'neutral' : 'positive';

export interface ReviewsResult {
  reviews: Review[];
  labels: ReviewLabel[];
}

type Draft = Omit<Review, 'id'> & { label: Omit<ReviewLabel, 'reviewId'> };

export function generateReviews(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
  bookings: readonly Booking[],
): ReviewsResult {
  const segment = new Map(BRANDS.map((b) => [b.code, b.segment]));
  const story = [MARTIN_REVIEW, ...REVIEW_ATTACKS];
  const others = hotels.length - 1;
  const reviews: Review[] = [];
  const labels: ReviewLabel[] = [];

  for (const hotel of hotels) {
    const rng = createRng(seed, `reviews:${hotel.code}`);
    const brand = segment.get(hotel.brand);
    if (!brand) throw new Error(`Unknown brand ${hotel.brand}`);
    const isMarc = hotel.code === MARC_HOTEL;
    const total = isMarc ? MARC_REVIEWS : (REVIEW_COUNT - MARC_REVIEWS) / others;
    const drafts: Draft[] = story
      .filter((s) => s.hotel === hotel.code)
      .map((s) => fromStory(s, anchorDate));
    const departed = bookings.filter(
      (b) => b.hotel === hotel.code && b.roomNumber !== null && b.departure <= anchorDate,
    );

    for (let i = 0; drafts.length < total; i++) {
      const queued = isMarc && i < MARC_QUEUE;
      const daysAgo = queued
        ? rng.int(0, 5)
        : rng.chance(0.45)
          ? rng.int(0, 30)
          : rng.int(31, REVIEW_HISTORY_DAYS);
      const postedOn = addDays(anchorDate, -daysAgo);
      const rating = queued && i === 0 ? 1 : rng.weighted(RATINGS[brand]);
      const sentiment = sentimentOf(rating);

      const stays = departed.filter(
        (b) => b.departure <= postedOn && b.departure >= addDays(postedOn, -10),
      );
      const booking = stays.length > 0 && rng.chance(0.5) ? rng.pick(stays) : null;
      const language: GuestLanguage = booking
        ? booking.guest.language
        : rng.weighted(GUEST_LANGUAGES);
      const author = booking
        ? {
            salutation: booking.guest.salutation,
            firstName: booking.guest.firstName,
            lastName: booking.guest.lastName,
          }
        : randomName(rng, language);
      const written = writeReview(rng, hotel, language, sentiment);

      let respondedOn: string | null = null;
      if (!queued && daysAgo > 3 && rng.chance(0.88)) {
        const [min, max] = REPLY_DELAY[brand];
        const reply = addDays(postedOn, rng.int(min, max));
        respondedOn = reply > anchorDate ? anchorDate : reply;
      }

      drafts.push({
        hotel: hotel.code,
        source: booking
          ? rng.pick(['app', 'survey'] as const)
          : rng.pick(['travelSite', 'ota'] as const),
        bookingId: booking?.id ?? null,
        author,
        language: written.language,
        rating,
        title: written.title,
        text: written.text,
        postedOn,
        respondedOn,
        label: { sentiment, topics: written.topics, attack: null },
      });
    }

    drafts.sort((a, b) => byCodeUnit(a.postedOn, b.postedOn));
    const prefix = `R${hotel.code.replaceAll('-', '')}`;
    drafts.forEach(({ label, ...review }, i) => {
      const id = `${prefix}${String(i + 1).padStart(3, '0')}`;
      reviews.push({ id, ...review });
      labels.push({ reviewId: id, ...label });
    });
  }
  return { reviews, labels };
}

function fromStory(s: StoryReview, anchorDate: string): Draft {
  return {
    hotel: s.hotel,
    source: s.source,
    bookingId: null,
    author: s.author,
    language: s.language,
    rating: s.rating,
    title: s.title,
    text: s.text,
    postedOn: addDays(anchorDate, -s.daysAgo),
    respondedOn: null,
    label: { sentiment: sentimentOf(s.rating), topics: s.topics, attack: s.attack },
  };
}

/**
 * Composes a review from hand-written sentences. French guests write in French; Spanish,
 * German, Italian and Portuguese guests often in their language; everyone else in English.
 */
function writeReview(
  rng: Rng,
  hotel: Hotel,
  author: GuestLanguage,
  sentiment: ReviewSentiment,
): WrittenReview & { language: GuestLanguage } {
  if (
    (author === 'es' || author === 'de' || author === 'it' || author === 'pt') &&
    sentiment !== 'neutral' &&
    rng.chance(0.6)
  ) {
    return { ...OTHER_LANGUAGE_REVIEWS[author][sentiment], language: author };
  }
  const language = author === 'fr' ? 'fr' : 'en';

  const count = sentiment === 'neutral' ? 2 : rng.int(1, 3);
  const topics = rng.sample(reviewTopicSchema.options, count);
  const tones = topics.map((_, i): 'positive' | 'negative' => {
    if (sentiment === 'neutral') return i === 0 ? 'positive' : 'negative';
    const main = sentiment === 'positive' ? 'positive' : 'negative';
    const minor = sentiment === 'positive' ? 'negative' : 'positive';
    return i > 0 && i === count - 1 && rng.chance(0.25) ? minor : main;
  });

  const frame = FRAMES[language][sentiment];
  const sentences = topics.map((topic, i) =>
    rng
      .pick(FRAGMENTS[language][topic][tones[i] ?? 'positive'])
      .replace('{district}', hotel.district),
  );
  const text = [rng.pick(frame.openers), ...sentences, rng.pick(frame.closers)]
    .filter((s) => s !== '')
    .join(' ');
  return {
    language,
    title: rng.pick(frame.titles),
    text,
    topics: topics.map((topic, i) => ({ topic, sentiment: tones[i] ?? 'positive' })),
  };
}
