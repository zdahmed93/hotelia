import type { ChatBedrockConverse } from '@langchain/aws';
import { MULTIMODAL_CHAT } from '../capabilities.js';
import { LlmConfigError } from '../errors.js';
import type { ProviderDefinition } from '../provider.js';

/**
 * Amazon Bedrock (Claude), optional: only for the `mixed` / `bedrock` profiles. The AWS SDK is
 * imported lazily, when a bedrock model is actually created, so that nothing AWS is loaded or
 * required otherwise.
 *
 * Aliases: `claude` → BEDROCK_CLAUDE_MODEL_ID, `claude-fast` → BEDROCK_CLAUDE_FAST_MODEL_ID; any
 * other value is used as the Bedrock model id.
 */

const ALIASES = {
  claude: 'BEDROCK_CLAUDE_MODEL_ID',
  'claude-fast': 'BEDROCK_CLAUDE_FAST_MODEL_ID',
} as const;

function isAlias(model: string): model is keyof typeof ALIASES {
  return model in ALIASES;
}

export const bedrockProvider: ProviderDefinition = {
  id: 'bedrock',
  credentialHint: 'AWS_REGION + AWS_PROFILE (or AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY)',
  hasCredentials: (config) =>
    config.AWS_REGION !== undefined &&
    (config.AWS_PROFILE !== undefined ||
      (config.AWS_ACCESS_KEY_ID !== undefined && config.AWS_SECRET_ACCESS_KEY !== undefined)),
  resolveModel: (model, config) => {
    if (!isAlias(model)) return model;
    const variable = ALIASES[model];
    const id = config[variable];
    if (id === undefined) {
      throw new LlmConfigError(
        `bedrock:${model} is selected but ${variable} is not set (Bedrock model id enabled in your region)`,
      );
    }
    return id;
  },
  capabilities: () => MULTIMODAL_CHAT,
  limits: () => ({}),
  limitScope: 'model',
  quotaSource: 'none',
  createChatModel: async (model, context) => {
    const { config } = context;
    const { ChatBedrockConverse: Chat }: { ChatBedrockConverse: typeof ChatBedrockConverse } =
      await import('@langchain/aws');
    const credentials =
      config.AWS_ACCESS_KEY_ID !== undefined && config.AWS_SECRET_ACCESS_KEY !== undefined
        ? {
            credentials: {
              accessKeyId: config.AWS_ACCESS_KEY_ID,
              secretAccessKey: config.AWS_SECRET_ACCESS_KEY,
              ...(config.AWS_SESSION_TOKEN ? { sessionToken: config.AWS_SESSION_TOKEN } : {}),
            },
          }
        : {};
    return new Chat({
      model,
      ...(config.AWS_REGION ? { region: config.AWS_REGION } : {}),
      maxRetries: 0,
      ...credentials,
    });
  },
};
