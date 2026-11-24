/**
 * @hotelia/llm — multi-provider LLM layer (ADR 0001). Application code asks for a model by ROLE
 * and never imports a provider SDK.
 */
export {
  createLlmClient,
  getChatModel,
  getEmbeddings,
  getLlmClient,
  getReranker,
  getStructuredModel,
  getTranscriber,
  resetLlmClient,
  HoteliaEmbeddings,
  LlmClient,
  type LlmClientOptions,
  type Passage,
  type QuotaSourceLabel,
  type QuotaStatus,
  type RerankOptions,
  type Reranker,
  type Transcriber,
} from './models.js';
export { HoteliaChatModel, answerInfo, type AnswerInfo, type CallTags } from './chat-model.js';
export {
  invokeStructured,
  parseStructured,
  withStructuredOutput,
  type StructuredOptions,
} from './structured.js';
export { initTracing, isTracingEnabled, shutdownTracing } from './tracing.js';
export {
  CHAT_ROLES,
  ROLES,
  ROLE_REQUIREMENTS,
  type Capabilities,
  type CapabilityName,
  type ChatRole,
  type Role,
} from './capabilities.js';
export {
  PROFILES,
  PROVIDER_IDS,
  formatSpec,
  loadConfig,
  parseModelSpec,
  type LlmConfig,
  type ModelSpec,
  type ProfileName,
  type ProviderId,
} from './config.js';
export {
  AllModelsFailedError,
  CapabilityError,
  LlmConfigError,
  MissingKeyError,
  NotImplementedYetError,
  QuotaExhaustedError,
  ReplayMissError,
  StructuredOutputError,
  TokenBudgetError,
} from './errors.js';
export type { AudioInput, TranscribeOptions, Transcription } from './provider.js';
export type { ResolvedModel, ResolvedRole, ResolvedSetup } from './registry.js';
