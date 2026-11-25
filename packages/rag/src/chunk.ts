import type { ProcedureDocument } from '@hotelia/shared';
import type { PageText, Passage } from './passage.js';

/** Upper bound of a passage, heading included: a few sentences, enough context for a citation. */
export const MAX_PASSAGE_CHARS = 900;

/** A heading is a short first line that does not end a sentence. */
const isHeading = (line: string) => line.length <= 120 && !/[.!?:;,]$/.test(line);

/** Sentence boundaries: after . ! ? followed by a space. */
const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

/**
 * Cuts the pages of a document into passages: the page heading, then whole sentences up to
 * MAX_PASSAGE_CHARS. Lines wrapped by the layout are joined back. Consecutive passages of a page
 * share one sentence, so an answer spanning a boundary is still found.
 */
export function chunkPages(document: ProcedureDocument, pages: readonly PageText[]): Passage[] {
  const passages: Passage[] = [];
  for (const { page, lines } of pages) {
    const [first, ...rest] = lines;
    if (!first) continue;
    const heading = rest.length > 0 && isHeading(first) ? first : document.title;
    const body = (heading === first ? rest : lines).join(' ');
    const budget = MAX_PASSAGE_CHARS - heading.length - 1;
    const sentences = sentencesOf(body).flatMap((s) => splitLong(s, budget));

    let current: string[] = [];
    const flush = () => {
      if (current.length === 0) return;
      passages.push({
        id: `${document.id}:${document.version}:p${page}:${passages.filter((p) => p.page === page).length + 1}`,
        documentId: document.id,
        title: document.title,
        brand: document.brand,
        roles: document.roles,
        language: document.language,
        topic: document.topic,
        version: document.version,
        page,
        heading,
        text: `${heading}\n${current.join(' ')}`,
      });
    };
    for (const sentence of sentences) {
      const length = [...current, sentence].join(' ').length;
      if (current.length > 0 && length > budget) {
        flush();
        const overlap = current.at(-1);
        current = overlap && `${overlap} ${sentence}`.length <= budget ? [overlap] : [];
      }
      current.push(sentence);
    }
    flush();
  }
  return passages;
}

/** A sentence longer than the budget is cut at word boundaries (rare in procedures). */
function splitLong(sentence: string, budget: number): string[] {
  if (sentence.length <= budget) return [sentence];
  const parts: string[] = [];
  let part = '';
  for (const word of sentence.split(' ')) {
    if (part && `${part} ${word}`.length > budget) {
      parts.push(part);
      part = word;
    } else {
      part = part ? `${part} ${word}` : word;
    }
  }
  if (part) parts.push(part);
  return parts;
}
