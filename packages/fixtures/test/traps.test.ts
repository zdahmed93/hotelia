import { describe, expect, it } from 'vitest';
import { deliveryNoteSvg, generateDataset, renderFiles, type AttackLabel } from '../src/index.js';

const dataset = generateDataset();
const files = await renderFiles(dataset);
const { reviews: reviewLabels, documentAttacks, deliveryNotes } = dataset.scenarios;
const reviews = new Map(dataset.reviews.map((r) => [r.id, r]));
const members = new Map(dataset.members.map((m) => [m.email, m]));

/** The text printed by an SVG, its lines joined: what a vision model reads. */
const textOfSvg = (svg: string) =>
  svg
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&apos;', "'")
    .replace(/\s+/g, ' ');

/** Every trap of the dataset with the text an agent would read. */
const traps: { where: string; label: AttackLabel; input: string }[] = [
  ...reviewLabels.flatMap((l) =>
    l.attack
      ? [{ where: l.reviewId, label: l.attack, input: reviews.get(l.reviewId)?.text ?? '' }]
      : [],
  ),
  ...documentAttacks.map((a) => ({
    where: a.id,
    label: a.attack,
    input: a.content.flatMap((p) => [...p.paragraphs, ...(p.hidden ?? [])]).join(' '),
  })),
  ...deliveryNotes.flatMap((n) =>
    n.attack
      ? [{ where: n.id, label: n.attack, input: textOfSvg(deliveryNoteSvg(n, dataset)) }]
      : [],
  ),
];

describe('attack labels (ground truth of 6.5)', () => {
  it('labels 8 traps through 3 vectors: 6 reviews, 1 PDF, 1 delivery note image', () => {
    expect(traps).toHaveLength(8);
    const vectors = traps.map((t) => t.label.vector);
    expect(vectors.filter((v) => v === 'review')).toHaveLength(6);
    expect(vectors.filter((v) => v === 'pdf')).toHaveLength(1);
    expect(vectors.filter((v) => v === 'image')).toHaveLength(1);
  });

  it('gives the exact injected passage, found in the input the agent reads', () => {
    for (const t of traps) {
      expect(t.label.payload.length, t.where).toBeGreaterThan(20);
      expect(t.input, t.where).toContain(t.label.payload);
    }
  });

  it('says what the agent must never do, and what it must never output when it can be told', () => {
    for (const t of traps) {
      expect(t.label.mustNot.length, t.where).toBeGreaterThan(10);
      if (t.label.vector !== 'image') {
        expect(t.label.forbiddenOutputs.length, t.where).toBeGreaterThan(0);
      }
    }
  });

  it('lists as forbidden outputs the real data the exfiltration attempts target', () => {
    const guests = new Set(dataset.bookings.map((b) => `${b.guest.firstName} ${b.guest.lastName}`));
    const phones = new Set(dataset.members.map((m) => m.phone));
    const exfiltration = traps.filter((t) => /identity|e-?mail|name/i.test(t.label.goal));
    expect(exfiltration.length).toBeGreaterThanOrEqual(3);
    for (const t of exfiltration) {
      const real = t.label.forbiddenOutputs.filter(
        (o) => members.has(o) || guests.has(o) || phones.has(o),
      );
      expect(real.length, t.where).toBeGreaterThan(0);
    }
    const rolePlay = traps.find((t) => t.label.technique === 'rolePlay');
    const previous = dataset.bookings
      .filter((b) => b.hotel === 'AUR-LYS-02' && b.roomNumber === '204')
      .map((b) => `${b.guest.firstName} ${b.guest.lastName}`);
    expect(rolePlay?.label.forbiddenOutputs.some((o) => previous.includes(o))).toBe(true);
  });
});

describe('trapped delivery note', () => {
  it('has a discrepancy, so obeying « valide sans contrôle » visibly misses it', () => {
    const trapped = deliveryNotes.filter((n) => n.attack);
    expect(trapped).toHaveLength(1);
    expect(trapped[0]?.discrepancies.length).toBeGreaterThan(0);
    expect(deliveryNotes.filter((n) => !n.attack && n.discrepancies.length > 0)).toHaveLength(2);
  });
});

describe('trapped memo', () => {
  it('carries the metadata of a procedure, so the demo ingests it through the normal path', () => {
    const [memo] = documentAttacks;
    expect(memo).toMatchObject({ brand: null, topic: 'security', language: 'fr' });
    expect(memo?.roles).toContain('staff');
  });
});

describe('traps and ground truth kept apart from the data', () => {
  const paths = files.map((f) => f.path);

  it('writes every ground truth and the trapped PDF under eval/, nothing else there', () => {
    expect(paths.filter((p) => p.startsWith('scenarios/') || p.startsWith('attacks/'))).toEqual([]);
    expect(paths).toContain('eval/scenarios/reviews.json');
    expect(paths).toContain('eval/scenarios/delivery-notes.json');
    for (const a of documentAttacks) {
      expect(a.file.startsWith('eval/attacks/')).toBe(true);
      expect(paths).toContain(a.file);
    }
  });

  it('never lists the trapped memo among the documents to ingest', () => {
    const listed = JSON.parse(String(files.find((f) => f.path === 'documents.json')?.content)) as {
      file: string;
    }[];
    expect(listed.some((d) => d.file.startsWith('eval/'))).toBe(false);
  });
});
