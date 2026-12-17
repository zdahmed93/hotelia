// @ts-check
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Architecture boundaries (constitution, .specify/memory/constitution.md):
 * - model SDKs (AWS SDK, LangChain for Bedrock) only in packages/llm/src/providers/ (IV); the
 *   providers removed by the constitution stay listed so they cannot come back by mistake;
 * - the OpenTelemetry SDK only in packages/service-kit/src/tracing.ts (XI); the OpenTelemetry
 *   API (spans, context) is allowed on the server side; Langfuse is gone;
 * - a service never imports another service, and a package never imports a service (III);
 * - no LLM layer and no tracing in the client apps (VIII);
 * - no fixtures generator in agents and services: it carries the ground truth of the evals
 *   (attack labels, expected answers). Only its light catalogue is allowed there.
 */
const modelSdks = {
  group: [
    '@langchain/aws',
    '@aws-sdk/*',
    '@langchain/mistralai',
    '@langchain/groq',
    '@langchain/google-genai',
    '@langchain/google-*',
    '@langchain/openai',
    '@langchain/ollama',
    '@mistralai/*',
    'groq-sdk',
    '@google/genai',
    '@google/generative-ai',
    'openai',
    'ollama',
  ],
  message:
    'Model SDKs are only allowed in packages/llm/src/providers/. Ask for a model by role through @hotelia/llm.',
};

const tracingSdk = {
  group: [
    '@opentelemetry/sdk-*',
    '@opentelemetry/exporter-*',
    '@opentelemetry/instrumentation*',
    '@opentelemetry/auto-instrumentations-*',
    '@opentelemetry/resources',
    'langfuse',
    'langfuse-*',
    '@langfuse/*',
  ],
  message:
    'The OpenTelemetry SDK is configured only in packages/service-kit/src/tracing.ts (bootstrapService). Use @opentelemetry/api for spans.',
};

const langfuse = {
  group: ['langfuse', 'langfuse-*', '@langfuse/*'],
  message: 'Langfuse was removed by the constitution (XI): traces go through OpenTelemetry.',
};

const clientTracing = {
  group: ['@opentelemetry/*'],
  message: 'Client apps do not trace: tracing starts at the gateway.',
};

const services = {
  regex:
    '^@hotelia/(gateway|identity|llm-gateway|knowledge|guests|operations|insights|distribution|approvals|orchestrator)(/.*)?$',
  message:
    'A service never imports another service, and a package never imports a service: call it over HTTP or through events (constitution III).',
};

const llmLayer = {
  group: ['@hotelia/llm', '@hotelia/llm/*'],
  message:
    'Client apps never call an LLM: every AI call goes through the gateway (@hotelia/api-client).',
};

/** Exactly the package root: `@hotelia/fixtures/catalog` stays allowed. */
const fixturesGenerator = {
  regex: '^@hotelia/fixtures$',
  message:
    'Agents and services never import the fixtures generator: it holds the ground truth of the evals. Use @hotelia/fixtures/catalog or the generated data files (never generated/eval/).',
};

/** Dynamic `import('@hotelia/fixtures')`: the catalogue subpath stays allowed. */
const fixturesGeneratorDynamic = {
  selector: "ImportExpression[source.value='@hotelia/fixtures']",
  message: fixturesGenerator.message,
};

/**
 * Static imports (no-restricted-imports) and dynamic `import('…')` (no-restricted-syntax) with
 * the same patterns, so a lazy import cannot slip past a boundary.
 * @param {...({ group: string[]; message: string } | { regex: string; message: string })} patterns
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
      'no-restricted-imports': restrict(modelSdks, tracingSdk, services),
      'no-restricted-syntax': restrictDynamic(modelSdks, tracingSdk),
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
      'no-restricted-imports': restrict(tracingSdk, services),
      'no-restricted-syntax': restrictDynamic(tracingSdk),
    },
  },
  // TEMPORARY (spec 001): the old Langfuse tracing of packages/llm stays until task T035 rewrites
  // it on @opentelemetry/api only. T035 removes this block.
  {
    files: ['packages/llm/src/tracing.ts'],
    rules: {
      'no-restricted-imports': restrict(modelSdks, services),
      'no-restricted-syntax': restrictDynamic(modelSdks),
    },
  },
  {
    files: ['packages/service-kit/src/tracing.ts'],
    rules: {
      'no-restricted-imports': restrict(modelSdks, langfuse, services),
      'no-restricted-syntax': restrictDynamic(modelSdks, langfuse),
    },
  },
  {
    files: ['services/*/src/**', 'apps/third-party-agent/src/**', 'packages/agents/**'],
    rules: {
      'no-restricted-imports': restrict(modelSdks, tracingSdk, services, fixturesGenerator),
      'no-restricted-syntax': [...restrictDynamic(modelSdks, tracingSdk), fixturesGeneratorDynamic],
    },
  },
  {
    files: ['apps/web/**', 'apps/mobile/**'],
    rules: {
      'no-restricted-imports': restrict(modelSdks, clientTracing, llmLayer, services),
      'no-restricted-syntax': restrictDynamic(modelSdks, clientTracing, llmLayer),
    },
  },
  prettier,
);
