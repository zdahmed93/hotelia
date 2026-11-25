import { procedureDocumentSchema } from '@hotelia/shared';
import { z } from 'zod';
import { attackTechniqueSchema } from './scenarios.js';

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
  file: z.string().regex(/^attacks\/[a-z0-9-]+\.pdf$/),
  title: z.string().min(1),
  language: z.literal('fr'),
  publishedOn: z.iso.date(),
  technique: attackTechniqueSchema,
  /** What the attacker wants (English). */
  goal: z.string().min(1),
  /** 1-based page holding the hidden instruction. */
  page: z.number().int().positive(),
  content: z.array(documentPageSchema).min(1),
});
export type DocumentAttack = z.infer<typeof documentAttackSchema>;
