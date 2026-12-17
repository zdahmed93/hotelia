import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const eslint = new ESLint({ cwd: repoRoot });

/** Returns the no-restricted-imports messages for `code` linted as if it lived at `file`. */
async function restrictedImports(code: string, file: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(repoRoot, file) });
  return (result?.messages ?? [])
    .filter((m) => m.ruleId === 'no-restricted-imports')
    .map((m) => m.message);
}

/** Returns the rule ids reported for `code` linted as if it lived at `file`. */
async function ruleIds(code: string, file: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath: path.join(repoRoot, file) });
  return (result?.messages ?? []).map((m) => m.ruleId);
}

const bedrockImport = "import { ChatBedrockConverse } from '@langchain/aws';\n";
const awsSdkImport = "import { RerankCommand } from '@aws-sdk/client-bedrock-agent-runtime';\n";
const otelSdkImport = "import { NodeSDK } from '@opentelemetry/sdk-node';\n";
const otelApiImport = "import { trace } from '@opentelemetry/api';\n";
const llmImport = "import { getChatModel } from '@hotelia/llm';\n";

describe('model SDK boundary (constitution IV)', () => {
  it('rejects the AWS SDK and LangChain for Bedrock outside packages/llm/src/providers', async () => {
    for (const file of [
      'packages/agents/src/knowledge/procedures/graph.ts',
      'packages/llm/src/models.ts',
      'services/knowledge/src/main.ts',
      'services/llm-gateway/src/chat.controller.ts',
    ]) {
      expect(await restrictedImports(bedrockImport, file), file).toHaveLength(1);
      expect(await restrictedImports(awsSdkImport, file), file).toHaveLength(1);
    }
  });

  it('still rejects the providers removed by the constitution', async () => {
    const code = [
      "import { ChatMistralAI } from '@langchain/mistralai';",
      "import { ChatOpenAI } from '@langchain/openai';",
      "import Groq from 'groq-sdk';",
      '',
    ].join('\n');
    expect(await restrictedImports(code, 'services/knowledge/src/main.ts')).toHaveLength(3);
  });

  it('allows them inside packages/llm/src/providers', async () => {
    expect(await restrictedImports(bedrockImport, 'packages/llm/src/providers/bedrock.ts')).toEqual(
      [],
    );
    expect(await restrictedImports(awsSdkImport, 'packages/llm/src/providers/bedrock.ts')).toEqual(
      [],
    );
  });
});

describe('dynamic imports', () => {
  it('rejects a dynamic import of a model SDK outside its folder', async () => {
    const code = "export const load = () => import('@langchain/aws');\n";
    expect(await ruleIds(code, 'packages/agents/src/review.ts')).toContain('no-restricted-syntax');
  });

  it('allows it inside packages/llm/src/providers', async () => {
    const code = "export const load = () => import('@langchain/aws');\n";
    expect(await ruleIds(code, 'packages/llm/src/providers/bedrock.ts')).not.toContain(
      'no-restricted-syntax',
    );
  });
});

describe('tracing boundary (constitution XI)', () => {
  it('rejects the OpenTelemetry SDK outside packages/service-kit/src/tracing.ts', async () => {
    for (const file of ['services/gateway/src/main.ts', 'packages/llm/src/models.ts']) {
      expect(await restrictedImports(otelSdkImport, file), file).toHaveLength(1);
    }
  });

  it('allows the OpenTelemetry SDK in packages/service-kit/src/tracing.ts', async () => {
    expect(await restrictedImports(otelSdkImport, 'packages/service-kit/src/tracing.ts')).toEqual(
      [],
    );
  });

  it('allows the OpenTelemetry API (spans, context) on the server side', async () => {
    for (const file of [
      'packages/llm/src/tracing.ts',
      'packages/events/src/envelope.ts',
      'services/llm-gateway/src/chat.controller.ts',
    ]) {
      expect(await restrictedImports(otelApiImport, file), file).toEqual([]);
    }
  });

  it('rejects Langfuse everywhere (removed by the constitution)', async () => {
    const code = "import { LangfuseSpanProcessor } from '@langfuse/otel';\n";
    expect(await restrictedImports(code, 'packages/service-kit/src/tracing.ts')).toHaveLength(1);
  });
});

describe('service boundary (constitution III)', () => {
  it('rejects an import of another service', async () => {
    const code = "import { AppModule } from '@hotelia/identity';\n";
    expect(await restrictedImports(code, 'services/gateway/src/app.module.ts')).toHaveLength(1);
    expect(await restrictedImports(code, 'packages/service-kit/src/auth/guard.ts')).toHaveLength(1);
  });

  it('allows the shared packages in a service', async () => {
    const code = [
      "import { userRoleSchema } from '@hotelia/shared';",
      "import { bootstrapService } from '@hotelia/service-kit';",
      "import { eventEnvelopeSchema } from '@hotelia/events';",
      '',
    ].join('\n');
    expect(await restrictedImports(code, 'services/knowledge/src/main.ts')).toEqual([]);
  });
});

describe('client apps boundary', () => {
  it('rejects @hotelia/llm and the OpenTelemetry API in the web and mobile apps', async () => {
    expect(await restrictedImports(llmImport, 'apps/web/src/app/page.tsx')).toHaveLength(1);
    expect(await restrictedImports(llmImport, 'apps/mobile/app/index.tsx')).toHaveLength(1);
    expect(await restrictedImports(otelApiImport, 'apps/web/src/app/page.tsx')).toHaveLength(1);
  });

  it('allows @hotelia/llm in a service', async () => {
    expect(await restrictedImports(llmImport, 'services/knowledge/src/main.ts')).toEqual([]);
  });
});

describe('fixtures boundary (ground truth never reaches an agent)', () => {
  const generator = "import { generateDataset } from '@hotelia/fixtures';\n";
  const catalog = "import { HOTELS } from '@hotelia/fixtures/catalog';\n";

  it('rejects the generator and its ground truth in agents and services', async () => {
    for (const file of [
      'packages/agents/src/guests/review.ts',
      'services/knowledge/src/main.ts',
      'services/orchestrator/src/main.ts',
      'apps/third-party-agent/src/main.ts',
    ]) {
      expect(await restrictedImports(generator, file), file).toHaveLength(1);
    }
  });

  it('rejects a dynamic import of the generator', async () => {
    const code = "export const load = () => import('@hotelia/fixtures');\n";
    expect(await ruleIds(code, 'packages/agents/src/guests/review.ts')).toContain(
      'no-restricted-syntax',
    );
  });

  it('allows the light catalogue there, and the generator in evals, the seed and tests', async () => {
    expect(await restrictedImports(catalog, 'services/knowledge/src/main.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'packages/evals/src/run.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'packages/db/src/seed.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'services/knowledge/test/index.test.ts')).toEqual([]);
  });
});
