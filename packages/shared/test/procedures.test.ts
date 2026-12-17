import { describe, expect, it } from 'vitest';
import {
  askProcedureRequestSchema,
  citationSchema,
  documentLinkSchema,
  procedureStreamEventSchema,
} from '../src/index.js';

/** data-model.md (AskProcedureRequest, Citation, DocumentLink) and contracts/procedures-sse.md. */
describe('AskProcedureRequest.question', () => {
  it('trims the question and accepts 1 to 500 characters', () => {
    expect(askProcedureRequestSchema.parse({ question: '  Carte perdue ?  ' }).question).toBe(
      'Carte perdue ?',
    );
    expect(askProcedureRequestSchema.safeParse({ question: 'x'.repeat(500) }).success).toBe(true);
  });

  it('rejects an empty or blank question and one of 501 characters', () => {
    expect(askProcedureRequestSchema.safeParse({ question: '' }).success).toBe(false);
    expect(askProcedureRequestSchema.safeParse({ question: '   ' }).success).toBe(false);
    expect(askProcedureRequestSchema.safeParse({ question: 'x'.repeat(501) }).success).toBe(false);
    expect(askProcedureRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('Citation', () => {
  const citation = {
    marker: 1,
    documentId: 'procedure-securite',
    title: 'Procédure sécurité des hôtels du groupe',
    page: 12,
  };

  it('accepts a citation of the procedure page', () => {
    expect(citationSchema.parse(citation)).toEqual(citation);
  });

  it('limits the marker to 1-5, the page to a positive integer and the id to a slug', () => {
    expect(citationSchema.safeParse({ ...citation, marker: 0 }).success).toBe(false);
    expect(citationSchema.safeParse({ ...citation, marker: 6 }).success).toBe(false);
    expect(citationSchema.safeParse({ ...citation, page: 0 }).success).toBe(false);
    expect(citationSchema.safeParse({ ...citation, page: 1.5 }).success).toBe(false);
    expect(citationSchema.safeParse({ ...citation, documentId: '../etc/passwd' }).success).toBe(
      false,
    );
  });
});

describe('DocumentLink', () => {
  it('accepts a relative document URL and an ISO expiry', () => {
    expect(
      documentLinkSchema.safeParse({
        url: '/api/documents/procedure-securite/file?token=abc',
        expiresAt: '2026-12-17T10:05:00.000Z',
      }).success,
    ).toBe(true);
  });

  it('rejects an absolute URL (no open redirect) and a missing expiry', () => {
    expect(
      documentLinkSchema.safeParse({
        url: 'https://evil.example/x',
        expiresAt: '2026-12-17T10:05:00.000Z',
      }).success,
    ).toBe(false);
    expect(documentLinkSchema.safeParse({ url: '/api/documents/x/file?token=a' }).success).toBe(
      false,
    );
  });
});

describe('procedure stream events', () => {
  it('parses each event type of the SSE contract', () => {
    const events = [
      { type: 'token', text: 'Désactivez la carte [1].' },
      {
        type: 'citations',
        citations: [{ marker: 1, documentId: 'procedure-securite', title: 'Sécurité', page: 12 }],
      },
      { type: 'refusal', reason: 'no_source', message: 'Je ne trouve pas la réponse.' },
      { type: 'error', code: 'model_unavailable', message: 'Service indisponible.' },
      { type: 'done', traceId: '4bf92f3577b34da6a3ce929d0e0e4736' },
    ];
    for (const event of events) {
      expect(procedureStreamEventSchema.safeParse(event).success, event.type).toBe(true);
    }
  });

  it('rejects an unknown type, an unknown refusal reason and empty citations', () => {
    expect(procedureStreamEventSchema.safeParse({ type: 'debug', text: 'x' }).success).toBe(false);
    expect(
      procedureStreamEventSchema.safeParse({ type: 'refusal', reason: 'other', message: 'x' })
        .success,
    ).toBe(false);
    expect(procedureStreamEventSchema.safeParse({ type: 'citations', citations: [] }).success).toBe(
      false,
    );
  });
});
