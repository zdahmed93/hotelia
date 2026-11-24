import { z } from 'zod';
import { LlmConfigError } from './errors.js';

/**
 * LLM configuration, parsed with Zod from an env object (default `process.env`).
 * Library code never loads `.env` itself: processes and scripts load the root `.env`
 * (dotenv-cli, Next.js, Expo) before importing this package.
 */

export const PROVIDER_IDS = [
  'mistral',
  'groq',
  'google',
  'openrouter',
  'ollama',
  'bedrock',
  'fake',
] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PROFILES = ['free', 'local', 'mixed', 'bedrock'] as const;
export type ProfileName = (typeof PROFILES)[number];

export const RECORD_MODES = ['off', 'record', 'replay'] as const;
export type RecordMode = (typeof RECORD_MODES)[number];

export type Env = Readonly<Record<string, string | undefined>>;

const optionalString = z.string().optional();
const positiveInt = z.coerce.number().int().positive();

const envSchema = z.object({
  LLM_PROFILE: z.enum(PROFILES).default('free'),

  LLM_ROUTER: optionalString,
  LLM_AGENT: optionalString,
  LLM_VISION: optionalString,
  LLM_JUDGE: optionalString,
  LLM_EMBEDDING: optionalString,
  LLM_RERANK: optionalString,
  LLM_STT: optionalString,

  LLM_ROUTER_FALLBACKS: optionalString,
  LLM_AGENT_FALLBACKS: optionalString,
  LLM_VISION_FALLBACKS: optionalString,
  LLM_JUDGE_FALLBACKS: optionalString,
  LLM_RERANK_FALLBACKS: optionalString,

  LLM_RECORD_MODE: z.enum(RECORD_MODES).default('off'),
  LLM_RECORDINGS_DIR: z.string().default('.llm-recordings'),

  RATE_LIMIT_MISTRAL_RPM: positiveInt.optional(),
  RATE_LIMIT_GROQ_RPM: positiveInt.optional(),
  RATE_LIMIT_GOOGLE_RPM: positiveInt.optional(),
  RATE_LIMIT_OPENROUTER_RPM: positiveInt.optional(),
  GROQ_MAX_PROMPT_TOKENS: positiveInt.default(6000),

  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  LLM_TIMEOUT_MS: positiveInt.default(60_000),

  MISTRAL_API_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  GOOGLE_API_KEY: optionalString,
  OPENROUTER_API_KEY: optionalString,
  OLLAMA_BASE_URL: z.url().default('http://localhost:11434'),

  // Optional: only read when a bedrock model is selected (profiles mixed / bedrock).
  AWS_REGION: optionalString,
  AWS_PROFILE: optionalString,
  AWS_ACCESS_KEY_ID: optionalString,
  AWS_SECRET_ACCESS_KEY: optionalString,
  AWS_SESSION_TOKEN: optionalString,
  BEDROCK_CLAUDE_MODEL_ID: optionalString,
  BEDROCK_CLAUDE_FAST_MODEL_ID: optionalString,

  REDIS_URL: optionalString,

  LANGFUSE_HOST: z.url().default('https://cloud.langfuse.com'),
  LANGFUSE_PUBLIC_KEY: optionalString,
  LANGFUSE_SECRET_KEY: optionalString,
  LANGFUSE_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(1),
});

export type LlmConfig = z.infer<typeof envSchema>;

/** Trims every value and treats empty strings as unset. */
function normalizeEnv(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const trimmed = value.trim();
    if (trimmed !== '') out[key] = trimmed;
  }
  return out;
}

export function loadConfig(env: Env = process.env): LlmConfig {
  const result = envSchema.safeParse(normalizeEnv(env));
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new LlmConfigError(`Invalid LLM configuration in the environment: ${details}`);
  }
  return result.data;
}

export interface ModelSpec {
  provider: ProviderId;
  /** Model id as the provider knows it; may contain ':' and '/' (e.g. google/gemma-4-31b-it:free). */
  model: string;
}

export function formatSpec(spec: ModelSpec): string {
  return `${spec.provider}:${spec.model}`;
}

function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/**
 * Parses "provider:model". Only the FIRST colon separates the provider: the model id keeps any
 * further ':' or '/' (OpenRouter ids such as `google/gemma-4-31b-it:free`).
 */
export function parseModelSpec(value: string, source = 'model spec'): ModelSpec {
  const text = value.trim();
  const index = text.indexOf(':');
  if (index <= 0 || index === text.length - 1) {
    throw new LlmConfigError(
      `${source}: "${value}" is not a valid "provider:model" spec (providers: ${PROVIDER_IDS.join(', ')})`,
    );
  }
  const provider = text.slice(0, index);
  const model = text.slice(index + 1);
  if (!isProviderId(provider)) {
    throw new LlmConfigError(
      `${source}: unknown provider "${provider}" in "${value}" (providers: ${PROVIDER_IDS.join(', ')})`,
    );
  }
  return { provider, model };
}

/** Parses a comma-separated fallback list. "none" disables the chain. */
export function parseSpecList(value: string, source: string): ModelSpec[] {
  if (value.trim().toLowerCase() === 'none') return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
    .map((item) => parseModelSpec(item, source));
}
