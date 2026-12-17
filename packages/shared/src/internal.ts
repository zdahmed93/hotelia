import { z } from 'zod';

/**
 * Contracts of the internal APIs between services (spec 001, contracts/internal-apis.md). Never
 * exposed to the web or the mobile app: only the gateway's public contract is.
 */

/** Feature number of docs/FONCTIONNALITES.md (1.1, 2.3…), used to tag every model call. */
export const featureIdSchema = z.string().regex(/^[1-6]\.\d$/);

// ---- llm-gateway --------------------------------------------------------------------------

/** Chat roles served by /v1/chat (embedding, rerank and stt have their own routes). */
export const chatRoleSchema = z.enum(['router', 'agent', 'vision', 'judge']);
export type ChatRoleName = z.infer<typeof chatRoleSchema>;

export const internalToolCallSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  args: z.record(z.string(), z.unknown()),
});

export const internalChatMessageSchema = z.discriminatedUnion('role', [
  z.object({ role: z.literal('system'), content: z.string() }),
  z.object({ role: z.literal('user'), content: z.string() }),
  z.object({
    role: z.literal('assistant'),
    content: z.string(),
    toolCalls: z.array(internalToolCallSchema).optional(),
  }),
  z.object({ role: z.literal('tool'), content: z.string(), toolCallId: z.string().min(1) }),
]);
export type InternalChatMessage = z.infer<typeof internalChatMessageSchema>;

export const internalToolSchema = z.object({
  name: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  description: z.string().min(1),
  /** JSON Schema of the arguments (z.toJSONSchema of the tool's Zod schema). */
  parameters: z.record(z.string(), z.unknown()),
});

export const chatRequestSchema = z.object({
  role: chatRoleSchema,
  messages: z.array(internalChatMessageSchema).min(1),
  tools: z.array(internalToolSchema).optional(),
  feature: featureIdSchema,
  stream: z.boolean().default(false),
  maxTokens: z.number().int().positive().max(8192).optional(),
});
export type ChatRequest = z.input<typeof chatRequestSchema>;

export const usageSchema = z.object({
  model: z.string().min(1),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  /** True when the answer came from the recordings (LLM_RECORD_MODE=replay). */
  replayed: z.boolean(),
});
export type Usage = z.infer<typeof usageSchema>;

export const chatResponseSchema = z.object({
  message: z.object({
    role: z.literal('assistant'),
    content: z.string(),
    toolCalls: z.array(internalToolCallSchema).optional(),
  }),
  usage: usageSchema,
});
export type ChatResponse = z.infer<typeof chatResponseSchema>;

/** Events of POST /v1/chat with stream: true. */
export const chatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chunk'), text: z.string() }),
  z.object({ type: z.literal('usage'), usage: usageSchema }),
  z.object({
    type: z.literal('error'),
    code: z.enum(['model_unavailable', 'timeout', 'replay_miss', 'internal']),
    message: z.string().min(1),
  }),
  z.object({ type: z.literal('done') }),
]);
export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;

export const embeddingsRequestSchema = z.object({
  inputs: z.array(z.string().min(1)).min(1).max(64),
  inputType: z.enum(['document', 'query']),
  feature: featureIdSchema,
});
export type EmbeddingsRequest = z.infer<typeof embeddingsRequestSchema>;

export const embeddingsResponseSchema = z.object({
  model: z.string().min(1),
  dimensions: z.number().int().positive(),
  vectors: z.array(z.array(z.number())),
});
export type EmbeddingsResponse = z.infer<typeof embeddingsResponseSchema>;

export const rerankRequestSchema = z.object({
  query: z.string().min(1),
  documents: z.array(z.string().min(1)).min(1).max(50),
  topN: z.number().int().positive().max(50),
  feature: featureIdSchema,
});
export type RerankRequest = z.infer<typeof rerankRequestSchema>;

export const rerankResponseSchema = z.object({
  model: z.string().min(1),
  results: z.array(z.object({ index: z.number().int().nonnegative(), score: z.number() })),
});
export type RerankResponse = z.infer<typeof rerankResponseSchema>;

export const roleStatusSchema = z.object({
  role: z.string().min(1),
  model: z.string().nullable(),
  fallbacks: z.array(z.string()),
  capabilities: z.array(z.string()),
  status: z.enum(['ready', 'not_configured', 'missing_capability']),
  detail: z.string().optional(),
});
export const rolesResponseSchema = z.object({
  recordMode: z.enum(['off', 'record', 'replay']),
  roles: z.array(roleStatusSchema),
});
export type RolesResponse = z.infer<typeof rolesResponseSchema>;

// ---- knowledge ----------------------------------------------------------------------------

export const reindexResultSchema = z.object({
  indexed: z.number().int().nonnegative(),
  replaced: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
});
export type ReindexResult = z.infer<typeof reindexResultSchema>;
