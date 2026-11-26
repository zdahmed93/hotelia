// @ts-check
/**
 * Pure checks of the pre-commit hook (lefthook): no .env file and no API key may be committed.
 * Kept free of git calls so that they can be tested (secrets.test.mjs).
 */

/** Antigravity truncates a rule file, AGENTS.md included, beyond 24,000 bytes. */
export const AGENTS_MD_MAX_BYTES = 24_000;

/** `.env`, `.env.local`, `apps/web/.env.production`… but not `.env.example`. */
export function isForbiddenEnvFile(path) {
  const name = path.split('/').at(-1) ?? '';
  if (name === '.env.example') return false;
  return /^\.env(\..+)?$/.test(name) || /^\.envrc(\..+)?$/.test(name);
}

/**
 * Key formats of the providers the project uses (and a few common ones). Mistral keys have no
 * prefix: they are caught when assigned to MISTRAL_API_KEY.
 */
export const SECRET_PATTERNS = [
  { name: 'Google API key', regex: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'Groq API key', regex: /gsk_[A-Za-z0-9]{40,}/ },
  { name: 'OpenRouter API key', regex: /sk-or-v1-[0-9a-f]{64}/ },
  { name: 'Anthropic API key', regex: /sk-ant-[A-Za-z0-9_-]{40,}/ },
  { name: 'OpenAI API key', regex: /sk-(?:proj-)?[A-Za-z0-9_-]{40,}/ },
  { name: 'Langfuse secret key', regex: /sk-lf-[0-9a-f-]{30,}/ },
  { name: 'AWS access key id', regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  {
    name: 'GitHub token',
    regex: /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}\b|github_pat_[A-Za-z0-9_]{60,}/,
  },
  { name: 'private key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  {
    // Provider key variables only: JWT test secrets and local dev secrets are not API keys.
    name: 'API key assigned in clear',
    regex:
      /\b(?:MISTRAL|GROQ|GOOGLE|GEMINI|OPENROUTER|ANTHROPIC|OPENAI|LANGFUSE)_(?:API_|SECRET_)?KEY\s*[=:]\s*["']?[A-Za-z0-9_\-/+]{24,}|\bAWS_SECRET_ACCESS_KEY\s*[=:]\s*["']?[A-Za-z0-9/+]{30,}/,
  },
];

/** Names of the secret formats found in a text (empty when clean). */
export function findSecrets(text) {
  return SECRET_PATTERNS.filter((p) => p.regex.test(text)).map((p) => p.name);
}
