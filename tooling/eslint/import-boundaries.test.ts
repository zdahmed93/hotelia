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

const providerImport = "import { ChatMistralAI } from '@langchain/mistralai';\n";
const tracingImport = "import { LangfuseSpanProcessor } from '@langfuse/otel';\n";
const llmImport = "import { getChatModel } from '@hotelia/llm';\n";

describe('provider SDK boundary', () => {
  it('rejects a provider SDK outside packages/llm/src/providers', async () => {
    expect(await restrictedImports(providerImport, 'packages/agents/src/review.ts')).toHaveLength(
      1,
    );
    expect(await restrictedImports(providerImport, 'packages/llm/src/models.ts')).toHaveLength(1);
  });

  it('rejects sub-paths and other provider SDKs', async () => {
    const code = [
      "import { ChatOpenAI } from '@langchain/openai';",
      "import { Mistral } from '@mistralai/mistralai';",
      "import Groq from 'groq-sdk';",
      "import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';",
      '',
    ].join('\n');
    expect(await restrictedImports(code, 'apps/api/src/main.ts')).toHaveLength(4);
  });

  it('allows a provider SDK inside packages/llm/src/providers', async () => {
    expect(
      await restrictedImports(providerImport, 'packages/llm/src/providers/mistral.ts'),
    ).toEqual([]);
  });
});

describe('dynamic imports', () => {
  it('rejects a dynamic import of a provider SDK or tracing library outside their file', async () => {
    const code = "export const load = () => import('@langchain/aws');\n";
    const [result] = await eslint.lintText(code, {
      filePath: path.join(repoRoot, 'packages/agents/src/review.ts'),
    });
    expect(result?.messages.map((m) => m.ruleId)).toContain('no-restricted-syntax');
  });

  it('allows it inside packages/llm/src/providers', async () => {
    const code = "export const load = () => import('@langchain/aws');\n";
    const [result] = await eslint.lintText(code, {
      filePath: path.join(repoRoot, 'packages/llm/src/providers/bedrock.ts'),
    });
    expect(result?.messages.map((m) => m.ruleId)).not.toContain('no-restricted-syntax');
  });
});

describe('tracing boundary', () => {
  it('rejects Langfuse and OpenTelemetry outside packages/llm/src/tracing.ts', async () => {
    expect(await restrictedImports(tracingImport, 'apps/api/src/main.ts')).toHaveLength(1);
    expect(
      await restrictedImports(tracingImport, 'packages/llm/src/providers/mistral.ts'),
    ).toHaveLength(1);
  });

  it('allows them in packages/llm/src/tracing.ts', async () => {
    expect(await restrictedImports(tracingImport, 'packages/llm/src/tracing.ts')).toEqual([]);
  });
});

describe('client apps boundary', () => {
  it('rejects @hotelia/llm in the web and mobile apps', async () => {
    expect(await restrictedImports(llmImport, 'apps/web/src/app/page.tsx')).toHaveLength(1);
    expect(await restrictedImports(llmImport, 'apps/mobile/app/index.tsx')).toHaveLength(1);
  });

  it('allows @hotelia/llm on the server side', async () => {
    expect(await restrictedImports(llmImport, 'apps/api/src/main.ts')).toEqual([]);
  });
});

describe('fixtures boundary (ground truth never reaches an agent)', () => {
  const generator = "import { generateDataset } from '@hotelia/fixtures';\n";
  const catalog = "import { HOTELS } from '@hotelia/fixtures/catalog';\n";

  it('rejects the generator and its ground truth in agents and servers', async () => {
    for (const file of [
      'packages/agents/src/guests/review.ts',
      'apps/api/src/main.ts',
      'apps/worker/src/main.ts',
      'apps/mcp-server/src/main.ts',
    ]) {
      expect(await restrictedImports(generator, file), file).toHaveLength(1);
    }
  });

  it('rejects a dynamic import of the generator', async () => {
    const code = "export const load = () => import('@hotelia/fixtures');\n";
    const [result] = await eslint.lintText(code, {
      filePath: path.join(repoRoot, 'packages/agents/src/guests/review.ts'),
    });
    expect(result?.messages.map((m) => m.ruleId)).toContain('no-restricted-syntax');
  });

  it('allows the light catalogue there, and the generator in evals, the seed and tests', async () => {
    expect(await restrictedImports(catalog, 'apps/api/src/main.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'packages/evals/src/run.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'packages/db/src/seed.ts')).toEqual([]);
    expect(await restrictedImports(generator, 'apps/api/test/fixtures.test.ts')).toEqual([]);
  });
});
