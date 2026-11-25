import { extractText } from 'unpdf';
import type { PageText } from './passage.js';

/**
 * The text of each page of a PDF, as lines. The lines repeated on most pages (running header,
 * « page 3 / 14 » footer) are removed: they would match every query.
 */
export async function extractPages(pdf: Uint8Array): Promise<PageText[]> {
  // unpdf may transfer the buffer to PDF.js: give it a copy, the caller keeps its bytes.
  const { text } = await extractText(new Uint8Array(pdf));
  const pages = text.map((page) =>
    page
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 0),
  );
  return stripRepeatedLines(pages).map((lines, i) => ({ page: i + 1, lines }));
}

/**
 * Removes the lines found on at least 2 pages and on half of them or more, comparing them with
 * their digits masked (« page 3 / 14 » and « page 4 / 14 » are the same footer).
 */
export function stripRepeatedLines(pages: readonly (readonly string[])[]): string[][] {
  if (pages.length < 2) return pages.map((p) => [...p]);
  const mask = (line: string) => line.replace(/\d+/g, '#');
  const counts = new Map<string, number>();
  for (const page of pages) {
    for (const key of new Set(page.map(mask))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const repeated = (line: string) => {
    const count = counts.get(mask(line)) ?? 0;
    return count >= 2 && count * 2 >= pages.length;
  };
  return pages.map((page) => page.filter((line) => !repeated(line)));
}
