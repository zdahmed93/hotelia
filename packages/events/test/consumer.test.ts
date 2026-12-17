import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createEnvelope, defineEvent, EventDispatcher, parseEventMessage } from '../src/index.js';

const documentIndexed = defineEvent({
  type: 'knowledge.document.indexed',
  version: 1,
  source: 'knowledge',
  payload: z.object({ documentId: z.string() }),
});

const envelope = createEnvelope(documentIndexed, {
  hotelId: null,
  payload: { documentId: 'procedure-securite' },
});

describe('parseEventMessage', () => {
  it('parses a JSON envelope', () => {
    const result = parseEventMessage(Buffer.from(JSON.stringify(envelope)));
    expect(result).toEqual({ ok: true, envelope });
  });

  it('rejects an empty value, invalid JSON and an invalid envelope without throwing', () => {
    expect(parseEventMessage(null)).toMatchObject({ ok: false });
    expect(parseEventMessage(Buffer.from('{not json'))).toMatchObject({ ok: false });
    expect(parseEventMessage(Buffer.from('{"type":"x"}'))).toMatchObject({ ok: false });
  });
});

describe('EventDispatcher', () => {
  it('calls the handler of the type and version with the typed payload', async () => {
    const handle = vi.fn();
    const dispatcher = new EventDispatcher().on(documentIndexed, handle);
    expect(await dispatcher.dispatch(envelope)).toBe('handled');
    expect(handle).toHaveBeenCalledWith({ documentId: 'procedure-securite' }, envelope);
  });

  it('ignores a type or a version it does not know (logged by the caller)', async () => {
    const dispatcher = new EventDispatcher().on(documentIndexed, vi.fn());
    expect(await dispatcher.dispatch({ ...envelope, type: 'knowledge.document.removed' })).toBe(
      'ignored',
    );
    expect(await dispatcher.dispatch({ ...envelope, version: 2 })).toBe('ignored');
  });

  it('rejects a payload that does not match the event schema', async () => {
    const dispatcher = new EventDispatcher().on(documentIndexed, vi.fn());
    await expect(
      dispatcher.dispatch({ ...envelope, payload: { documentId: 42 } }),
    ).rejects.toThrow();
  });

  it('refuses two handlers for the same type and version', () => {
    const dispatcher = new EventDispatcher().on(documentIndexed, vi.fn());
    expect(() => dispatcher.on(documentIndexed, vi.fn())).toThrow();
  });
});
