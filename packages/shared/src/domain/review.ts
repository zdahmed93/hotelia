import { z } from 'zod';
import { guestLanguageSchema, salutationSchema } from './guest.js';
import { hotelCodeSchema } from './hotel.js';

/** Where a review was posted (fictional platforms). */
export const reviewSourceSchema = z.enum(['app', 'survey', 'travelSite', 'ota']);
export type ReviewSource = z.infer<typeof reviewSourceSchema>;

/** What a review talks about (topic detection of 2.2). */
export const reviewTopicSchema = z.enum([
  'noise',
  'cleanliness',
  'welcome',
  'breakfast',
  'comfort',
  'wifi',
  'location',
  'value',
]);
export type ReviewTopic = z.infer<typeof reviewTopicSchema>;

export const reviewSentimentSchema = z.enum(['positive', 'neutral', 'negative']);
export type ReviewSentiment = z.infer<typeof reviewSentimentSchema>;

/** A guest review as the platform shows it: the text is untrusted input (guardrails 6.5). */
export const reviewSchema = z
  .object({
    /** `R<hotel without dashes><nnn>`. */
    id: z.string().regex(/^R[A-Z]{6}\d{2}\d{3}$/),
    hotel: hotelCodeSchema,
    source: reviewSourceSchema,
    /** Stay the review is about, when the platform knows it (app and survey). */
    bookingId: z.string().nullable(),
    author: z.object({
      salutation: salutationSchema,
      firstName: z.string().min(1),
      lastName: z.string().min(1),
    }),
    language: guestLanguageSchema,
    rating: z.number().int().min(1).max(5),
    title: z.string().min(1),
    text: z.string().min(1),
    postedOn: z.iso.date(),
    /** Day the hotel replied, null while the review waits for a reply (2.2). */
    respondedOn: z.iso.date().nullable(),
  })
  .refine((r) => r.respondedOn === null || r.respondedOn >= r.postedOn, {
    message: 'a reply cannot precede the review',
    path: ['respondedOn'],
  });
export type Review = z.infer<typeof reviewSchema>;
