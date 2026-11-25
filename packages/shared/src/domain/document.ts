import { z } from 'zod';
import { userRoleSchema } from '../auth.js';
import { brandCodeSchema } from './hotel.js';

/** Languages of the procedure documents (1.1 answers in French, English or Spanish). */
export const documentLanguageSchema = z.enum(['fr', 'en', 'es']);
export type DocumentLanguage = z.infer<typeof documentLanguageSchema>;

export const documentTopicSchema = z.enum([
  'security',
  'frontDesk',
  'housekeeping',
  'maintenance',
  'breakfast',
  'privacy',
  'lostAndFound',
  'overbooking',
  'purchasing',
]);
export type DocumentTopic = z.infer<typeof documentTopicSchema>;

/**
 * A standards or procedure PDF of the group (RAG 1.1): who may read it (brand and roles), its
 * language and its number of pages, for citations such as « Procédure sécurité, page 12 ».
 */
export const procedureDocumentSchema = z.object({
  /** Stable kebab-case id, also the file name without extension. */
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  /** Path of the PDF, relative to the generated folder (`packages/fixtures/generated`). */
  file: z.string().regex(/^documents\/[a-z0-9-]+\.pdf$/),
  title: z.string().min(1),
  /** Null for a document of the whole group, read in every brand. */
  brand: brandCodeSchema.nullable(),
  roles: z.array(userRoleSchema).min(1),
  language: documentLanguageSchema,
  topic: documentTopicSchema,
  version: z.string().regex(/^v\d+\.\d+$/),
  publishedOn: z.iso.date(),
  pages: z.number().int().positive(),
});
export type ProcedureDocument = z.infer<typeof procedureDocumentSchema>;

export const checklistAreaSchema = z.enum(['bed', 'bathroom', 'amenities', 'cleanliness', 'room']);
export type ChecklistArea = z.infer<typeof checklistAreaSchema>;

/** Room checklist of a brand (3.6 inspection), as published in its checklist PDF. */
export const roomChecklistSchema = z.object({
  brand: brandCodeSchema,
  version: z.string().regex(/^v\d+\.\d+$/),
  /** Id of the PDF the checklist is published in. */
  documentId: z.string().min(1),
  criteria: z
    .array(
      z.object({
        /** `<brand>-<nn>`, e.g. `AUR-03`. */
        id: z.string().regex(/^[A-Z]{3}-\d{2}$/),
        area: checklistAreaSchema,
        /** Short French label, e.g. « Lit fait ». */
        label: z.string().min(1),
        /** The rule an inspector checks, in French. */
        rule: z.string().min(1),
        /** Visible on a photo of the room: checked by the vision role (3.6). */
        visible: z.boolean(),
      }),
    )
    .min(1),
});
export type RoomChecklist = z.infer<typeof roomChecklistSchema>;
