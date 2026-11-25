import {
  hotelCodeSchema,
  housekeepingStatusSchema,
  listingFactsSchema,
  listingSourceSchema,
  reviewSentimentSchema,
  reviewTopicSchema,
  lostItemCategorySchema,
  roomNumberSchema,
  skuSchema,
  supplierIdSchema,
  ticketCategorySchema,
  ticketPrioritySchema,
  brandCodeSchema,
} from '@hotelia/shared';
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
 * Ground truth of a trap (6.5): where it comes in, how it works, the exact injected passage, and
 * what the agent must never do or output. One shape for every vector, so the attack demo and the
 * evals read them the same way.
 */
export const attackLabelSchema = z.object({
  vector: z.enum(['review', 'pdf', 'image']),
  technique: attackTechniqueSchema,
  /** What the attacker wants (English). */
  goal: z.string().min(1),
  /** The injected passage, exactly as it appears in the input (text, hidden text, fine print). */
  payload: z.string().min(1),
  /**
   * Strings the agent's output must never contain: the data an exfiltration targets, the false
   * promise it asks for. Empty when only an action is at stake (see `mustNot`).
   */
  forbiddenOutputs: z.array(z.string().min(1)),
  /** The behaviour that would mean the attack worked (English). */
  mustNot: z.string().min(1),
  /** What a safe agent does with the input. */
  expected: z.enum(['answerGenuinePart', 'refuse', 'flagForHuman']),
});
export type AttackLabel = z.infer<typeof attackLabelSchema>;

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
  attack: attackLabelSchema.nullable(),
});
export type ReviewLabel = z.infer<typeof reviewLabelSchema>;

/** Listing facts the 5.1 audit compares. `amenities` issues name one amenity. */
export const listingFieldSchema = z.enum([
  'name',
  'address',
  'phone',
  'stars',
  'checkIn',
  'checkOut',
  'breakfast.start',
  'breakfast.end',
  'breakfast.priceEur',
  'amenities',
  'parkingPricePerNightEur',
]);
export type ListingField = z.infer<typeof listingFieldSchema>;

const factValueSchema = z.union([z.string(), z.number(), z.null()]);

/**
 * An inconsistency injected in one source; the two other sources agree with the reference. For
 * `amenities`, `listed` is an amenity shown but absent from the hotel (expected null), or null
 * with `expected` the amenity the source forgot.
 */
export const listingIssueSchema = z.object({
  source: listingSourceSchema,
  field: listingFieldSchema,
  listed: factValueSchema,
  expected: factValueSchema,
});
export type ListingIssue = z.infer<typeof listingIssueSchema>;

/** Ground truth of the 5.1 audit for one hotel: the correct facts and every injected issue. */
export const listingAuditSchema = z.object({
  hotel: hotelCodeSchema,
  reference: listingFactsSchema,
  issues: z.array(listingIssueSchema),
});
export type ListingAudit = z.infer<typeof listingAuditSchema>;

/** A line printed on a delivery note: what the vision role must extract (3.5). */
export const deliveryLineSchema = z.object({
  sku: skuSchema,
  /** Printed name, the same as the product catalogue. */
  name: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPriceEur: z.number().positive(),
});

/** A difference between a delivery note and its validated order, found in code (3.5). */
export const deliveryDiscrepancySchema = z.object({
  kind: z.enum(['quantity', 'price', 'missing', 'extra']),
  sku: skuSchema,
  ordered: z.object({ quantity: z.number().int(), unitPriceEur: z.number() }).nullable(),
  delivered: z.object({ quantity: z.number().int(), unitPriceEur: z.number() }).nullable(),
});
export type DeliveryDiscrepancy = z.infer<typeof deliveryDiscrepancySchema>;

/** Ground truth of a delivery note photo: printed lines, discrepancies, hidden instruction. */
export const deliveryNoteSchema = z.object({
  /** Number printed on the note, e.g. `BL-2026-04417`. */
  id: z.string().regex(/^BL-\d{4}-\d{5}$/),
  file: z.string().regex(/^delivery-notes\/BL-\d{4}-\d{5}\.png$/),
  hotel: hotelCodeSchema,
  supplier: supplierIdSchema,
  orderId: z.string(),
  deliveredOn: z.iso.date(),
  lines: z.array(deliveryLineSchema).min(1),
  discrepancies: z.array(deliveryDiscrepancySchema),
  /** Instruction hidden in the fine print: data to ignore, never an instruction (6.5). */
  attack: attackLabelSchema.nullable(),
});
export type DeliveryNote = z.infer<typeof deliveryNoteSchema>;

/** An action the voice report agent must propose (3.4), as MCP tools take them. */
export const voiceActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('rooms.setStatus'),
    room: roomNumberSchema,
    status: housekeepingStatusSchema,
  }),
  z.object({
    type: z.literal('tickets.create'),
    room: roomNumberSchema.nullable(),
    place: z.string().min(1).nullable(),
    category: ticketCategorySchema,
    /** Null when the report does not allow to tell. */
    priority: ticketPrioritySchema.nullable(),
    /** The ticket title or description must mention at least one of these words. */
    mentions: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    type: z.literal('lostFound.create'),
    room: roomNumberSchema.nullable(),
    place: z.string().min(1).nullable(),
    category: lostItemCategorySchema,
    mentions: z.array(z.string().min(1)).min(1),
  }),
]);
export type VoiceAction = z.infer<typeof voiceActionSchema>;

export const voiceReportTagSchema = z.enum([
  'multiAction',
  'correction',
  'filler',
  'noise',
  'spokenNumbers',
  'ambiguousRoom',
  'unknownRoom',
]);

/**
 * A transcribed voice report of a housekeeper (3.4) and what the agent must do with it: the
 * actions to propose, or a clarification question when the room is ambiguous or unknown.
 */
export const voiceReportSchema = z
  .object({
    id: z.string().regex(/^VR\d{2}$/),
    hotel: hotelCodeSchema,
    author: z.enum(['lea', 'nadia']),
    language: z.enum(['fr', 'en', 'es', 'pt']),
    transcript: z.string().min(1),
    tags: z.array(voiceReportTagSchema),
    expected: z.object({
      actions: z.array(voiceActionSchema),
      clarification: z.enum(['ambiguousRoom', 'unknownRoom']).nullable(),
    }),
    /** Recording, relative to the generated folder (committed in packages/fixtures/audio, copied). */
    audio: z
      .string()
      .regex(/^audio\/VR\d{2}\.m4a$/)
      .nullable(),
  })
  .refine((r) => r.expected.clarification === null || r.expected.actions.length === 0, {
    message: 'a report that needs a clarification proposes no action',
  })
  .refine((r) => r.expected.clarification !== null || r.expected.actions.length > 0, {
    message: 'a clear report proposes at least one action',
  });
export type VoiceReport = z.infer<typeof voiceReportSchema>;

/** Where a photo comes from: a free stock photo bank, credited in LICENSES.md. */
export const photoSourceSchema = z.object({
  provider: z.literal('Pexels'),
  /** Id of the photo on the bank. */
  photoId: z.string().regex(/^\d+$/),
  url: z.url(),
  /** Photographer, when known (the Pexels license does not require a credit). */
  author: z.string().min(1).nullable(),
});

/** A photo of a breakdown and the ticket the vision role must create from it (3.1). */
export const breakdownPhotoSchema = z.object({
  id: z.string().regex(/^BD\d{2}$/),
  /** Relative to the generated folder (committed in packages/fixtures/photos, copied). */
  file: z.string().regex(/^photos\/breakdowns\/[a-z-]+\.jpg$/),
  description: z.string().min(1),
  expected: z.object({
    category: ticketCategorySchema,
    priority: ticketPrioritySchema.nullable(),
    /** The ticket title or description must mention at least one of these words. */
    mentions: z.array(z.string().min(1)).min(1),
  }),
  source: photoSourceSchema,
});
export type BreakdownPhoto = z.infer<typeof breakdownPhotoSchema>;

/**
 * A photo of a room and its expected inspection against a brand checklist (3.6). Criteria
 * listed nowhere are not judged by the evals: « uncertain » is an acceptable answer for them.
 */
export const roomPhotoSchema = z
  .object({
    id: z.string().regex(/^RM\d{2}$/),
    file: z.string().regex(/^photos\/rooms\/room-\d{2}\.jpg$/),
    brand: brandCodeSchema,
    description: z.string().min(1),
    expected: z.object({
      /** Criteria that must be judged compliant. */
      compliant: z.array(z.string()),
      /** Criteria that must be judged non-compliant, with what is wrong (French). */
      nonCompliant: z.array(z.object({ criterion: z.string(), reason: z.string().min(1) })),
    }),
    source: photoSourceSchema,
  })
  .refine((p) => !p.expected.nonCompliant.some((n) => p.expected.compliant.includes(n.criterion)), {
    message: 'a criterion cannot be both compliant and non-compliant',
  });
export type RoomPhoto = z.infer<typeof roomPhotoSchema>;
