/**
 * Roles and capabilities (ADR 0001, point 3). Application code only knows roles; each role
 * requires a set of capabilities that the resolved model must provide.
 */

export const ROLES = ['router', 'agent', 'vision', 'judge', 'embedding', 'rerank', 'stt'] as const;
export type Role = (typeof ROLES)[number];

/** Roles served by a chat model (rerank uses a chat model with structured output). */
export const CHAT_ROLES = ['router', 'agent', 'vision', 'judge', 'rerank'] as const;
export type ChatRole = (typeof CHAT_ROLES)[number];

export const CAPABILITY_NAMES = [
  'toolCalling',
  'structuredOutput',
  'streaming',
  'vision',
  'embeddings',
  'audio',
] as const;
export type CapabilityName = (typeof CAPABILITY_NAMES)[number];

export interface Capabilities {
  toolCalling: boolean;
  structuredOutput: boolean;
  streaming: boolean;
  vision: boolean;
  embeddings: boolean;
  audio: boolean;
  /** Context window in tokens, when known. Informational. */
  contextWindow?: number;
  /** Low-latency model, preferred for the router role. Informational, not enforced. */
  fast?: boolean;
}

export const NO_CAPABILITIES: Capabilities = {
  toolCalling: false,
  structuredOutput: false,
  streaming: false,
  vision: false,
  embeddings: false,
  audio: false,
};

/** Chat model that supports tools, structured output and streaming (text only). */
export const TEXT_CHAT: Capabilities = {
  ...NO_CAPABILITIES,
  toolCalling: true,
  structuredOutput: true,
  streaming: true,
};

export const MULTIMODAL_CHAT: Capabilities = { ...TEXT_CHAT, vision: true };
export const EMBEDDINGS_ONLY: Capabilities = { ...NO_CAPABILITIES, embeddings: true };
export const AUDIO_ONLY: Capabilities = { ...NO_CAPABILITIES, audio: true };

export const ROLE_REQUIREMENTS: Record<Role, readonly CapabilityName[]> = {
  router: ['toolCalling'],
  agent: ['toolCalling', 'structuredOutput', 'streaming'],
  vision: ['vision', 'structuredOutput'],
  judge: ['structuredOutput'],
  embedding: ['embeddings'],
  rerank: ['structuredOutput'],
  stt: ['audio'],
};

export function missingCapabilities(role: Role, capabilities: Capabilities): CapabilityName[] {
  return ROLE_REQUIREMENTS[role].filter((name) => !capabilities[name]);
}

export function isChatRole(role: Role): role is ChatRole {
  return (CHAT_ROLES as readonly string[]).includes(role);
}
