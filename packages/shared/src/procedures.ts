import { z } from 'zod';

/**
 * Procedures assistant (1.1): request, citations, document links and the SSE stream events of
 * POST /procedures/ask (spec 001: data-model.md, contracts/procedures-sse.md). Used by the
 * gateway, the knowledge service and `streamProcedureAnswer()` of the API client (web, mobile).
 */

/** Maximum length of a question (spec 001, FR-013 and Assumptions). */
export const PROCEDURE_QUESTION_MAX_CHARS = 500;

/** Number of passages given to the model, hence of possible citation markers [1]…[5]. */
export const PROCEDURE_MAX_PASSAGES = 5;

/** data-model.md, AskProcedureRequest.question: trimmed, 1 to 500 characters. */
export const askProcedureRequestSchema = z.object({
  question: z.string().trim().min(1).max(PROCEDURE_QUESTION_MAX_CHARS),
});
export type AskProcedureRequest = z.input<typeof askProcedureRequestSchema>;

/** Kebab-case id of a procedure document (same rule as the fixtures). */
export const documentIdSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** data-model.md, Citation: a marker of the answer and the document page it points to. */
export const citationSchema = z.object({
  marker: z.number().int().min(1).max(PROCEDURE_MAX_PASSAGES),
  documentId: documentIdSchema,
  title: z.string().min(1),
  page: z.number().int().positive(),
});
export type Citation = z.infer<typeof citationSchema>;

/** data-model.md, DocumentLink: a short-lived signed URL, relative to the web origin. */
export const documentLinkSchema = z.object({
  url: z.string().regex(/^\/api\/documents\/[a-z0-9-]+\/file\?token=[A-Za-z0-9._~-]+$/, {
    message: 'url must be a relative /api/documents/<id>/file?token=… URL',
  }),
  expiresAt: z.iso.datetime(),
});
export type DocumentLink = z.infer<typeof documentLinkSchema>;

export const refusalReasonSchema = z.enum(['no_source', 'no_valid_citation', 'out_of_scope']);
export type RefusalReason = z.infer<typeof refusalReasonSchema>;

export const streamErrorCodeSchema = z.enum(['model_unavailable', 'timeout', 'internal']);
export type StreamErrorCode = z.infer<typeof streamErrorCodeSchema>;

/**
 * One event of the answer stream. Order: token* then exactly one of citations | refusal | error,
 * then done (contracts/procedures-sse.md).
 */
export const procedureStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('token'), text: z.string() }),
  z.object({ type: z.literal('citations'), citations: z.array(citationSchema).min(1) }),
  z.object({ type: z.literal('refusal'), reason: refusalReasonSchema, message: z.string().min(1) }),
  z.object({ type: z.literal('error'), code: streamErrorCodeSchema, message: z.string().min(1) }),
  z.object({ type: z.literal('done'), traceId: z.string() }),
]);
export type ProcedureStreamEvent = z.infer<typeof procedureStreamEventSchema>;
export type ProcedureStreamEventType = ProcedureStreamEvent['type'];
