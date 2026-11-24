// @ts-check
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Architecture boundaries (CLAUDE.md, ADR 0001):
 * - provider SDKs only in packages/llm/src/providers/;
 * - Langfuse / OpenTelemetry only in packages/llm/src/tracing.ts;
 * - no LLM layer in the client apps (no provider key may ever reach web or mobile).
 */
const providerSdks = {
  group: [
    '@langchain/mistralai',
    '@langchain/groq',
    '@langchain/google-genai',
    '@langchain/google-*',
    '@langchain/openai',
    '@langchain/ollama',
    '@langchain/aws',
    '@mistralai/*',
    'groq-sdk',
    '@google/genai',
    '@google/generative-ai',
    'openai',
    'ollama',
    '@aws-sdk/*',
  ],
  message:
    'Provider SDKs are only allowed in packages/llm/src/providers/. Ask for a model by role through @hotelia/llm.',
};

const tracingLibs = {
  group: ['langfuse', 'langfuse-*', '@langfuse/*', '@opentelemetry/*'],
  message:
    'Tracing is configured only in packages/llm/src/tracing.ts. Call initTracing() from @hotelia/llm at startup.',
};

const llmLayer = {
  group: ['@hotelia/llm', '@hotelia/llm/*'],
  message:
    'Client apps never call an LLM: every AI call goes through the API (@hotelia/api-client).',
};

/**
 * Static imports (no-restricted-imports) and dynamic `import('…')` (no-restricted-syntax) with
 * the same patterns, so a lazy import cannot slip past a boundary.
 * @param {...{ group: string[]; message: string }} patterns
 */
const restrict = (...patterns) => ['error', { patterns }];

/** @param {string} glob */
const globToRegex = (glob) =>
  glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\//g, '\\/'))
    .join('.*');

/** @param {...{ group: string[]; message: string }} patterns */
const restrictDynamic = (...patterns) => [
  'error',
  ...patterns.map(({ group, message }) => ({
    selector: `ImportExpression[source.value=/^(${group.map(globToRegex).join('|')})(\\/.*)?$/]`,
    message,
  })),
];

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    '**/coverage/',
    '**/.next/',
    '**/.turbo/',
    '**/.expo/',
    '**/next-env.d.ts',
    'packages/api-client/src/generated/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-restricted-imports': restrict(providerSdks, tracingLibs),
      'no-restricted-syntax': restrictDynamic(providerSdks, tracingLibs),
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    languageOptions: { globals: { ...globals.browser } },
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
  {
    files: ['packages/llm/src/providers/**'],
    rules: {
      'no-restricted-imports': restrict(tracingLibs),
      'no-restricted-syntax': restrictDynamic(tracingLibs),
    },
  },
  {
    files: ['packages/llm/src/tracing.ts'],
    rules: {
      'no-restricted-imports': restrict(providerSdks),
      'no-restricted-syntax': restrictDynamic(providerSdks),
    },
  },
  {
    files: ['apps/web/**', 'apps/mobile/**'],
    rules: {
      'no-restricted-imports': restrict(providerSdks, tracingLibs, llmLayer),
      'no-restricted-syntax': restrictDynamic(providerSdks, tracingLibs, llmLayer),
    },
  },
  prettier,
);
