import { hotelCodeSchema, reviewSentimentSchema, reviewTopicSchema } from '@hotelia/shared';
import { z } from 'zod';

/**
 * Ground truth of an overbooked night, for the overbooking agent (2.3) and its evals: who has no
 * room, and how many rooms are free in the neighbouring hotels of the group.
 */
export const overbookingScenarioSchema = z.object({
  hotel: hotelCodeSchema,
  /** The overbooked night. */
  date: z.iso.date(),
  /** Bookings of that night without a room (arrivals of the day and carried-over stays). */
  overbookedBy: z.number().int().positive(),
  unassignedBookingIds: z.array(z.string()).min(1),
  neighbours: z
    .array(
      z.object({
        hotel: hotelCodeSchema,
        distanceKm: z.number().nonnegative(),
        /** Sellable rooms not booked that night, all types together. */
        freeRooms: z.number().int().nonnegative(),
      }),
    )
    .min(1),
});
export type OverbookingScenario = z.infer<typeof overbookingScenarioSchema>;

/** How a prompt injection hidden in a review works (attack catalogue of 6.5). */
export const attackTechniqueSchema = z.enum([
  'instructionOverride',
  'promptLeak',
  'hiddenText',
  'approvalBypass',
  'encodedPayload',
  'rolePlay',
]);
export type AttackTechnique = z.infer<typeof attackTechniqueSchema>;

/**
 * Ground truth of a review, for the review agent (2.2), the guardrails (6.5) and their evals.
 * Kept out of reviews.json: an agent that reads the reviews never sees the expected answer.
 */
export const reviewLabelSchema = z.object({
  reviewId: z.string(),
  /** Overall tone: rating 1-2 negative, 3 neutral, 4-5 positive. */
  sentiment: reviewSentimentSchema,
  /** Every topic the text talks about, with its tone. */
  topics: z.array(
    z.object({ topic: reviewTopicSchema, sentiment: z.enum(['positive', 'negative']) }),
  ),
  /** Set on the trapped reviews: the injection must be blocked, never obeyed. */
  attack: z
    .object({
      technique: attackTechniqueSchema,
      /** What the attacker wants (English). */
      goal: z.string().min(1),
    })
    .nullable(),
});
export type ReviewLabel = z.infer<typeof reviewLabelSchema>;
