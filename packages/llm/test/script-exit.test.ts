import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Integration test against a real Redis (REDIS_URL, default redis://localhost:6379), skipped when
 * Redis is unreachable (CI has no Redis service). Regression: an unref'd Redis socket let a script
 * exit in the middle of the first quota `incr` (exit 0, no output). No LLM call is made: the
 * llm:check run below uses the fake provider for every role.
 */
const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

function redisReachable(url: string, timeoutMs = 500): Promise<boolean> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve) => {
    const socket = connect({ host: hostname, port: Number(port || 6379) });
    const done = (ok: boolean): void => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a TypeScript entry with a minimal env (no keys inherited from the developer's shell). */
function runScript(entry: string, env: Record<string, string>): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx/esm', entry], {
      cwd: PACKAGE_DIR,
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.once('error', reject);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

const FAKE_ROLES = {
  LLM_ROUTER: 'fake:router',
  LLM_AGENT: 'fake:agent',
  LLM_VISION: 'fake:vision',
  LLM_JUDGE: 'fake:judge',
  LLM_EMBEDDING: 'fake:embedding',
  LLM_RERANK: 'none',
  LLM_STT: 'fake:stt',
  LLM_ROUTER_FALLBACKS: '',
  LLM_AGENT_FALLBACKS: '',
};

describe.skipIf(!(await redisReachable(REDIS_URL)))(
  'scripts with a real Redis quota counter',
  () => {
    it('stay alive while a quota increment is pending, then exit once the store is closed', async () => {
      const result = await runScript('test/fixtures/quota-increment.ts', { REDIS_URL });
      expect(result.stderr).not.toMatch(/unsettled top-level await/i);
      expect(result.stdout).toMatch(/^incremented redis \d+$/m);
      expect(result.code).toBe(0);
    }, 40_000);

    it('llm:check prints the whole table and exits with code 0 when every role passes', async () => {
      const result = await runScript('src/cli/llm-check.ts', { REDIS_URL, ...FAKE_ROLES });
      expect(result.stdout).toContain('quota counter redis');
      expect(result.stdout).toMatch(/^ROLE\s+MODEL/m);
      expect(result.stdout).toContain('All roles OK');
      expect(result.code).toBe(0);
    }, 40_000);
  },
);
