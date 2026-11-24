import {
  ROLES,
  ROLE_REQUIREMENTS,
  isChatRole,
  missingCapabilities,
  type Capabilities,
  type ChatRole,
  type Role,
} from './capabilities.js';
import {
  formatSpec,
  parseModelSpec,
  parseSpecList,
  type LlmConfig,
  type ModelSpec,
  type ProviderId,
} from './config.js';
import {
  CapabilityError,
  LlmConfigError,
  MissingKeyError,
  NotImplementedYetError,
  errorMessage,
} from './errors.js';
import { PROFILE_DEFINITIONS } from './profiles.js';
import type { ProviderDefinition } from './provider.js';
import { bedrockProvider } from './providers/bedrock.js';
import { fakeProvider } from './providers/fake.js';
import { googleProvider } from './providers/google.js';
import { groqProvider } from './providers/groq.js';
import { mistralProvider } from './providers/mistral.js';
import { ollamaProvider } from './providers/ollama.js';
import { openrouterProvider } from './providers/openrouter.js';

/** Provider id → definition (factories, capabilities, default limits). */
export const PROVIDERS: Record<ProviderId, ProviderDefinition> = {
  mistral: mistralProvider,
  groq: groqProvider,
  google: googleProvider,
  openrouter: openrouterProvider,
  ollama: ollamaProvider,
  bedrock: bedrockProvider,
  fake: fakeProvider,
};

export type ProviderRegistry = Readonly<Record<ProviderId, ProviderDefinition>>;

export interface ResolvedModel {
  /** "provider:model" as configured (aliases not expanded), used in logs, tags and recordings. */
  spec: string;
  provider: ProviderDefinition;
  /** Model id sent to the provider (aliases expanded). */
  model: string;
  capabilities: Capabilities;
}

export type RoleErrorKind = 'config' | 'missing-key' | 'capability' | 'not-implemented';

export interface RoleError {
  kind: RoleErrorKind;
  message: string;
}

export interface ResolvedRole {
  role: Role;
  /** Raw setting: "provider:model", "local" or "none". */
  setting: string;
  source: 'profile' | 'env';
  /** `model` = served by a model; `none` = rerank disabled; `local` = planned local slot. */
  mode: 'model' | 'none' | 'local';
  primary?: ResolvedModel;
  /** Usable fallbacks, in order (keyless or incapable ones removed). */
  fallbacks: ResolvedModel[];
  removed: { spec: string; reason: string }[];
  errors: RoleError[];
  warnings: string[];
}

export interface ResolvedSetup {
  profile: LlmConfig['LLM_PROFILE'];
  roles: Record<Role, ResolvedRole>;
  warnings: string[];
}

const ROLE_ENV: Record<Role, keyof LlmConfig> = {
  router: 'LLM_ROUTER',
  agent: 'LLM_AGENT',
  vision: 'LLM_VISION',
  judge: 'LLM_JUDGE',
  embedding: 'LLM_EMBEDDING',
  rerank: 'LLM_RERANK',
  stt: 'LLM_STT',
};

const FALLBACK_ENV: Record<ChatRole, keyof LlmConfig> = {
  router: 'LLM_ROUTER_FALLBACKS',
  agent: 'LLM_AGENT_FALLBACKS',
  vision: 'LLM_VISION_FALLBACKS',
  judge: 'LLM_JUDGE_FALLBACKS',
  rerank: 'LLM_RERANK_FALLBACKS',
};

export function roleEnvVariable(role: Role): string {
  return ROLE_ENV[role];
}

const PLANNED_LOCAL: Partial<Record<Role, string>> = {
  rerank:
    'LLM_RERANK=local (cross-encoder with transformers.js) is not implemented yet, planned for phase 2; use LLM_RERANK=none or LLM_RERANK=google:gemini-3.5-flash-lite',
  stt: 'LLM_STT=local (whisper.cpp) is not implemented yet; use LLM_STT=groq:whisper-large-v3',
};

function stringSetting(config: LlmConfig, key: keyof LlmConfig): string | undefined {
  const value = config[key];
  return typeof value === 'string' ? value : undefined;
}

function toResolved(
  spec: ModelSpec,
  config: LlmConfig,
  providers: ProviderRegistry,
): ResolvedModel {
  const provider = providers[spec.provider];
  const model = provider.resolveModel ? provider.resolveModel(spec.model, config) : spec.model;
  return { spec: formatSpec(spec), provider, model, capabilities: provider.capabilities(model) };
}

function capabilityProblem(role: Role, model: ResolvedModel): string | undefined {
  const missing = missingCapabilities(role, model.capabilities);
  if (missing.length === 0) return undefined;
  return `model ${model.spec} lacks ${missing.join(', ')}`;
}

function keyProblem(model: ResolvedModel, config: LlmConfig): string | undefined {
  if (model.provider.hasCredentials(config)) return undefined;
  return `${model.provider.credentialHint ?? 'credentials'} is not set`;
}

function resolveRole(role: Role, config: LlmConfig, providers: ProviderRegistry): ResolvedRole {
  const profile = PROFILE_DEFINITIONS[config.LLM_PROFILE];
  const envKey = ROLE_ENV[role];
  const override = stringSetting(config, envKey);
  const setting = override ?? profile.roles[role];
  const resolved: ResolvedRole = {
    role,
    setting,
    source: override === undefined ? 'profile' : 'env',
    mode: 'model',
    fallbacks: [],
    removed: [],
    errors: [],
    warnings: [],
  };
  const replay = config.LLM_RECORD_MODE === 'replay';

  if (setting === 'local' && PLANNED_LOCAL[role] !== undefined) {
    resolved.mode = 'local';
    resolved.errors.push({ kind: 'not-implemented', message: PLANNED_LOCAL[role] });
    return resolved;
  }
  if (setting === 'none') {
    if (role === 'rerank') {
      resolved.mode = 'none';
      return resolved;
    }
    resolved.errors.push({ kind: 'config', message: `${envKey}=none is only allowed for rerank` });
    return resolved;
  }

  try {
    resolved.primary = toResolved(parseModelSpec(setting, envKey), config, providers);
  } catch (error) {
    resolved.errors.push({ kind: 'config', message: errorMessage(error) });
    return resolved;
  }
  const primary = resolved.primary;
  const capability = capabilityProblem(role, primary);
  if (capability !== undefined) {
    resolved.errors.push({
      kind: 'capability',
      message: `role "${role}" requires ${ROLE_REQUIREMENTS[role].join(', ')} but ${capability}. Choose another model with ${envKey}=provider:model`,
    });
  }
  const key = keyProblem(primary, config);
  if (key !== undefined && !replay) {
    resolved.errors.push({
      kind: 'missing-key',
      message: `role "${role}" uses ${primary.spec} but ${key}. Set it in the root .env, or choose another model with ${envKey}=provider:model`,
    });
  }

  if (isChatRole(role)) resolveFallbacks(role, resolved, config, providers);
  return resolved;
}

function resolveFallbacks(
  role: ChatRole,
  resolved: ResolvedRole,
  config: LlmConfig,
  providers: ProviderRegistry,
): void {
  const envKey = FALLBACK_ENV[role];
  const override = stringSetting(config, envKey);
  let specs: ModelSpec[];
  try {
    specs =
      override === undefined
        ? (PROFILE_DEFINITIONS[config.LLM_PROFILE].fallbacks[role] ?? []).map((s) =>
            parseModelSpec(s, 'profile'),
          )
        : parseSpecList(override, envKey);
  } catch (error) {
    resolved.errors.push({ kind: 'config', message: errorMessage(error) });
    return;
  }
  const seen = new Set(resolved.primary ? [resolved.primary.spec] : []);
  for (const spec of specs) {
    const text = formatSpec(spec);
    if (seen.has(text)) continue;
    seen.add(text);
    let model: ResolvedModel;
    try {
      model = toResolved(spec, config, providers);
    } catch (error) {
      resolved.removed.push({ spec: text, reason: errorMessage(error) });
      continue;
    }
    const reason = keyProblem(model, config) ?? capabilityProblem(role, model);
    if (reason !== undefined) {
      resolved.removed.push({ spec: text, reason });
      continue;
    }
    resolved.fallbacks.push(model);
  }
  for (const { spec, reason } of resolved.removed) {
    resolved.warnings.push(`fallback ${spec} removed from role "${role}": ${reason}`);
  }
}

/** Resolves every role of the current profile + overrides. Never throws: errors are per role. */
export function resolveSetup(
  config: LlmConfig,
  providers: ProviderRegistry = PROVIDERS,
): ResolvedSetup {
  const roles = Object.fromEntries(
    ROLES.map((role) => [role, resolveRole(role, config, providers)]),
  ) as Record<Role, ResolvedRole>;
  const warnings = ROLES.flatMap((role) => roles[role].warnings);
  const judge = roles.judge.primary;
  const agent = roles.agent.primary;
  if (judge !== undefined && agent !== undefined && judge.provider.id === agent.provider.id) {
    warnings.push(
      `judge and agent use the same provider (${judge.provider.id}): prefer a different judge provider (ADR 0001, point 3)`,
    );
  }
  return { profile: config.LLM_PROFILE, roles, warnings };
}

/** Throws the role's first error, with the matching error class. */
export function assertRoleUsable(resolved: ResolvedRole): void {
  const [first, ...rest] = resolved.errors;
  if (first === undefined) return;
  const message = [first, ...rest].map((e) => e.message).join('; ');
  const ErrorClass = {
    config: LlmConfigError,
    'missing-key': MissingKeyError,
    capability: CapabilityError,
    'not-implemented': NotImplementedYetError,
  }[first.kind];
  throw new ErrorClass(message);
}
