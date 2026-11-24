import { ChatOllama, OllamaEmbeddings } from '@langchain/ollama';
import { EMBEDDINGS_ONLY, NO_CAPABILITIES, TEXT_CHAT } from '../capabilities.js';
import type { ProviderDefinition } from '../provider.js';

/**
 * Ollama, the native macOS install at OLLAMA_BASE_URL (Docker on macOS has no Metal GPU access).
 * No key, no quota: the only limit is the machine.
 */

// Vision models without tool calling: structured output goes through JSON text (structured.ts).
const VISION_ONLY = /llava|bakllava|moondream/;
const VISION_AND_TOOLS = /qwen2\.5vl|qwen3-vl|gemma3|llama3\.2-vision|mistral-small3/;

export const ollamaProvider: ProviderDefinition = {
  id: 'ollama',
  credentialHint: undefined,
  hasCredentials: () => true,
  capabilities: (model) => {
    if (model.includes('embed')) return EMBEDDINGS_ONLY;
    if (VISION_ONLY.test(model)) {
      return { ...NO_CAPABILITIES, vision: true, structuredOutput: true, streaming: true };
    }
    if (VISION_AND_TOOLS.test(model)) return { ...TEXT_CHAT, vision: true };
    return TEXT_CHAT;
  },
  limits: () => ({}),
  limitScope: 'model',
  quotaSource: 'none',
  createChatModel: (model, context) =>
    Promise.resolve(
      new ChatOllama({ model, baseUrl: context.config.OLLAMA_BASE_URL, maxRetries: 0 }),
    ),
  createEmbeddings: (model, context) =>
    Promise.resolve(
      new OllamaEmbeddings({ model, baseUrl: context.config.OLLAMA_BASE_URL, maxRetries: 0 }),
    ),
};
