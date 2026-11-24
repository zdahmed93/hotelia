/** Error types of the LLM layer. Messages are meant to be read by a developer at startup. */

export class LlmConfigError extends Error {
  override readonly name = 'LlmConfigError';
}

/** The resolved model lacks a capability required by its role. */
export class CapabilityError extends LlmConfigError {}

/** The primary provider of a role has no credentials. */
export class MissingKeyError extends LlmConfigError {}

/** A planned but not yet implemented option was selected (e.g. LLM_RERANK=local). */
export class NotImplementedYetError extends LlmConfigError {}

/** The daily quota of a provider is used up: the chain moves to the next model. */
export class QuotaExhaustedError extends Error {
  override readonly name = 'QuotaExhaustedError';
}

/** The prompt does not fit the token budget of a provider: the chain skips it. */
export class TokenBudgetError extends Error {
  override readonly name = 'TokenBudgetError';
}

/** LLM_RECORD_MODE=replay and no recording matches the request: never falls back to the network. */
export class ReplayMissError extends Error {
  override readonly name = 'ReplayMissError';
}

/** The model output does not match the expected Zod schema. */
export class StructuredOutputError extends Error {
  override readonly name = 'StructuredOutputError';
  constructor(
    message: string,
    readonly raw: unknown,
    readonly issues: readonly string[],
  ) {
    super(message);
  }
}

export interface AttemptFailure {
  spec: string;
  error: unknown;
}

/** Every model of the role's chain failed (or was skipped). */
export class AllModelsFailedError extends Error {
  override readonly name = 'AllModelsFailedError';
  constructor(
    readonly role: string,
    readonly failures: readonly AttemptFailure[],
  ) {
    const detail = failures.map((f) => `${f.spec}: ${errorMessage(f.error)}`).join('; ');
    super(`All models failed for role "${role}" (${detail || 'no candidate'})`);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error.message !== '') return error.message;
    // e.g. AggregateError from a refused connection on both IPv4 and IPv6.
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? `${error.name} ${code}` : error.name;
  }
  return String(error);
}
