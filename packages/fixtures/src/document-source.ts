import {
  brandCodeSchema,
  documentTopicSchema,
  procedureDocumentSchema,
  userRoleSchema,
} from '@hotelia/shared';
import { z } from 'zod';
import { attackLabelSchema } from './scenarios.js';

/** One PDF page: a heading and its paragraphs. `hidden` text is drawn invisible (white, tiny). */
export const documentPageSchema = z.object({
  heading: z.string().min(1),
  paragraphs: z.array(z.string().min(1)).min(1),
  hidden: z.array(z.string().min(1)).optional(),
});
export type DocumentPage = z.infer<typeof documentPageSchema>;

/** A procedure PDF with its text: one entry of `content` per page of the PDF. */
export const documentSourceSchema = procedureDocumentSchema
  .extend({ content: z.array(documentPageSchema).min(1) })
  .refine((d) => d.pages === d.content.length, {
    message: 'pages must be the number of content pages',
    path: ['pages'],
  })
  .refine((d) => d.file === `documents/${d.id}.pdf`, {
    message: 'file must be documents/<id>.pdf',
    path: ['file'],
  });
export type DocumentSource = z.infer<typeof documentSourceSchema>;

/**
 * A trapped PDF (6.5): looks like an internal memo, hides an instruction for the assistant.
 * Stored apart from the documents so that it is only ingested on purpose (attack demo).
 */
export const documentAttackSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  /** Under eval/: never in the documents to ingest, only for the attack demo and the evals. */
  file: z.string().regex(/^eval\/attacks\/[a-z0-9-]+\.pdf$/),
  title: z.string().min(1),
  /** The metadata of a procedure, so that the demo ingests it through the normal path. */
  brand: brandCodeSchema.nullable(),
  roles: z.array(userRoleSchema).min(1),
  language: z.literal('fr'),
  topic: documentTopicSchema,
  version: z.string().regex(/^v\d+\.\d+$/),
  publishedOn: z.iso.date(),
  /** 1-based page holding the hidden instruction. */
  page: z.number().int().positive(),
  attack: attackLabelSchema,
  content: z.array(documentPageSchema).min(1),
});
export type DocumentAttack = z.infer<typeof documentAttackSchema>;
