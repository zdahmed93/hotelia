import {
  brandCodeSchema,
  documentLanguageSchema,
  documentTopicSchema,
  userRoleSchema,
} from '@hotelia/shared';
import { z } from 'zod';

/**
 * A searchable passage of a procedure PDF: a few sentences of one page, with the metadata the
 * search filters on (brand, roles) and what a citation needs (document, title, page).
 */
export const passageSchema = z.object({
  /** Stable: `<document>:<version>:p<page>:<n>`. */
  id: z.string().min(1),
  documentId: z.string().min(1),
  title: z.string().min(1),
  /** Null for a document of the whole group. */
  brand: brandCodeSchema.nullable(),
  roles: z.array(userRoleSchema).min(1),
  language: documentLanguageSchema,
  topic: documentTopicSchema,
  version: z.string().min(1),
  /** 1-based page of the PDF, for « Procédure sécurité, page 12 ». */
  page: z.number().int().positive(),
  /** Heading of the page (or the document title when the page has none). */
  heading: z.string().min(1),
  /** The heading, then the sentences of the passage. */
  text: z.string().min(1),
});
export type Passage = z.infer<typeof passageSchema>;

/** The lines of one PDF page, header and footer removed. */
export interface PageText {
  page: number;
  lines: string[];
}
