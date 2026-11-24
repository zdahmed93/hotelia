import type { ChatRole, Role } from './capabilities.js';
import type { ProfileName } from './config.js';

/**
 * Ready-made profiles (ADR 0001, point 4). Model ids and free-tier availability change: they
 * were checked in November 2026 and must be re-checked in each console. They live here and
 * nowhere else; a single role is overridden with LLM_<ROLE>=provider:model.
 *
 * Special values: `local` (rerank, stt) is a planned slot that fails with a clear error;
 * `none` (rerank) disables reranking. `bedrock:claude` / `bedrock:claude-fast` are aliases for
 * BEDROCK_CLAUDE_MODEL_ID / BEDROCK_CLAUDE_FAST_MODEL_ID.
 */
export interface Profile {
  roles: Record<Role, string>;
  /** Fallback chains, tried in order after the primary model of the role. */
  fallbacks: Partial<Record<ChatRole, readonly string[]>>;
}

const GEMINI_FLASH = 'google:gemini-3.8-flash';
const GEMINI_FLASH_LITE = 'google:gemini-3.5-flash-lite';
const GROQ_GPT_OSS = 'groq:openai/gpt-oss-120b';
const GROQ_WHISPER = 'groq:whisper-large-v3';
// Mistral's free plan (no pay-as-you-go, ~10 USD of API usage per month) has no access to
// mistral-large (403 tier_not_allowed) and 0 req/min on mistral-small/medium: only ministral
// models (2 req/min measured) and mistral-embed (60 req/min) are usable, November 2026.
const MINISTRAL_8B = 'mistral:ministral-8b-latest';
const MISTRAL_EMBED = 'mistral:mistral-embed';
const OPENROUTER_GEMMA = 'openrouter:google/gemma-4-31b-it:free';

export const PROFILE_DEFINITIONS: Record<ProfileName, Profile> = {
  free: {
    roles: {
      router: GROQ_GPT_OSS,
      // Long RAG prompts: Groq (8k tokens/min) cannot be the primary. Flash-Lite has its own
      // per-model Google quota, separate from gemini-3.8-flash (5 req/min, 20 req/day measured).
      agent: GEMINI_FLASH_LITE,
      vision: GEMINI_FLASH,
      // Different provider from agent (ADR point 3); judge prompts are short enough for Groq.
      judge: GROQ_GPT_OSS,
      embedding: MISTRAL_EMBED,
      rerank: GEMINI_FLASH_LITE,
      stt: GROQ_WHISPER,
    },
    fallbacks: {
      // Groq is only tried when the prompt fits GROQ_MAX_PROMPT_TOKENS (see ratelimit.ts).
      agent: [GEMINI_FLASH, MINISTRAL_8B, GROQ_GPT_OSS, OPENROUTER_GEMMA],
      router: [GEMINI_FLASH_LITE, MINISTRAL_8B],
    },
  },
  local: {
    roles: {
      router: 'ollama:qwen3',
      agent: 'ollama:qwen3',
      vision: 'ollama:llava',
      judge: 'ollama:qwen3',
      embedding: 'ollama:nomic-embed-text',
      rerank: 'local',
      stt: 'local',
    },
    fallbacks: {},
  },
  mixed: {
    roles: {
      router: GROQ_GPT_OSS,
      agent: 'bedrock:claude',
      vision: 'bedrock:claude',
      judge: GROQ_GPT_OSS,
      embedding: MISTRAL_EMBED,
      rerank: GEMINI_FLASH_LITE,
      stt: GROQ_WHISPER,
    },
    fallbacks: {
      agent: [GEMINI_FLASH_LITE, GROQ_GPT_OSS],
      router: [GEMINI_FLASH_LITE],
    },
  },
  bedrock: {
    roles: {
      router: 'bedrock:claude-fast',
      agent: 'bedrock:claude',
      vision: 'bedrock:claude',
      judge: GROQ_GPT_OSS,
      embedding: MISTRAL_EMBED,
      rerank: GEMINI_FLASH_LITE,
      stt: GROQ_WHISPER,
    },
    fallbacks: {
      agent: [GEMINI_FLASH_LITE],
      router: [GROQ_GPT_OSS],
    },
  },
};
