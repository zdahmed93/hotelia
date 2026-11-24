/**
 * pnpm llm:check — pings every role of the current profile (ADR 0001, ROADMAP phase 0):
 * resolved provider:model, key present, capabilities, one real test call, latency, remaining
 * quota with its source, fallback chain after removing keyless providers.
 *
 * About 7 real calls (one per role). Record mode is forced to `off`: this checks the providers,
 * not the recordings. Run through dotenv-cli, which loads the root .env. Never prints key values.
 */
import { performance } from 'node:perf_hooks';
import { deflateSync, crc32 } from 'node:zlib';
import { HumanMessage } from '@langchain/core/messages';
import { ROLES, ROLE_REQUIREMENTS, isChatRole, type Role } from '../capabilities.js';
import { answerInfo } from '../chat-model.js';
import { loadConfig, type Env } from '../config.js';
import { errorMessage } from '../errors.js';
import { createLlmClient, type LlmClient, type QuotaStatus } from '../models.js';
import { loadPrompt } from '../prompts.js';
import type { ResolvedRole } from '../registry.js';
import { FallbackQuotaStore } from '../ratelimit.js';
import { initTracing, isTracingEnabled, shutdownTracing } from '../tracing.js';
import { consoleLogger } from '../logger.js';

const FEATURE = 'llm-check';

type Status = 'OK' | 'WARN' | 'FAIL';

interface Row {
  role: Role;
  model: string;
  key: string;
  caps: string;
  status: Status;
  call: string;
  latency: string;
  quota: string;
  source: string;
}

/** 1 s of a 440 Hz tone, 16 kHz mono 16-bit PCM WAV. */
export function toneWav(seconds = 1, frequency = 440, sampleRate = 16_000): Uint8Array {
  const samples = Math.round(seconds * sampleRate);
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) {
    const value = Math.round(Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.3 * 32_767);
    buffer.writeInt16LE(value, 44 + i * 2);
  }
  return new Uint8Array(buffer);
}

/** Solid-colour 16x16 PNG, as a data URL (vision ping). */
export function solidPngDataUrl(size = 16, rgb: [number, number, number] = [200, 30, 30]): string {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.writeUInt8(8, 8); // bit depth
  header.writeUInt8(2, 9); // truecolour
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array.from({ length: size }, () => rgb).flat()),
  ]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: size }, () => row)));
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

function shorten(text: string, max = 40): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function formatQuota(status: QuotaStatus): string {
  if (status.source === 'none') return 'no quota';
  if (status.entries.length === 0) return `${status.usedToday} used today, no daily limit known`;
  return status.entries
    .map((e) => `${e.remaining}${e.limit === undefined ? '' : `/${e.limit}`} ${e.label}`)
    .join(', ');
}

/** One real call for the role; returns a short description of the answer and who answered. */
async function ping(
  client: LlmClient,
  role: Role,
): Promise<{ answer: string; answeredBy?: string; fallback: boolean }> {
  const tags = { feature: FEATURE };
  if (role === 'embedding') {
    const vector = await client.getEmbeddings(tags).embedQuery('Hotelia health check');
    return { answer: `${vector.length} dimensions`, fallback: false };
  }
  if (role === 'stt') {
    const result = await client
      .getTranscriber(tags)
      .transcribe(
        { data: toneWav(), filename: 'tone.wav', mimeType: 'audio/wav' },
        { language: 'en' },
      );
    return { answer: `transcript "${shorten(result.text, 24)}"`, fallback: false };
  }
  if (role === 'rerank') {
    const reranker = client.getReranker(tags);
    const ranked = await reranker.rerank('lost room key card', [
      { id: 'breakfast', text: 'Breakfast is served from 7 to 10 am.' },
      { id: 'key', text: 'Lost key card: check the guest identity, then encode a new card.' },
      { id: 'parking', text: 'Parking costs 15 euros per night.' },
    ]);
    return {
      answer: `order ${ranked.map((p) => p.id).join(' > ') || '(none relevant)'}`,
      fallback: false,
    };
  }
  if (!isChatRole(role)) throw new Error(`unexpected role ${role}`);
  const text = loadPrompt('llm-check.v1');
  const message =
    role === 'vision'
      ? new HumanMessage({
          content: [
            { type: 'text', text },
            { type: 'image_url', image_url: { url: solidPngDataUrl() } },
          ],
        })
      : new HumanMessage(text);
  const answer = await client.getChatModel(role, tags).invoke([message]);
  const info = answerInfo(answer);
  return {
    answer: `"${shorten(answer.text, 20)}"`,
    ...(info ? { answeredBy: `${info.provider}:${info.model}` } : {}),
    fallback: info?.fallback === true,
  };
}

function keyLabel(resolved: ResolvedRole, client: LlmClient): string {
  const provider = resolved.primary?.provider;
  if (provider === undefined) return '-';
  if (provider.credentialHint === undefined) return 'n/a';
  return provider.hasCredentials(client.config) ? 'set' : 'MISSING';
}

function capsLabel(resolved: ResolvedRole): string {
  if (resolved.errors.some((e) => e.kind === 'capability')) return 'MISSING';
  if (resolved.primary === undefined) return '-';
  return 'ok';
}

function table(rows: Row[]): string {
  const headers = [
    'ROLE',
    'MODEL',
    'KEY',
    'CAPS',
    'STATUS',
    'TEST CALL',
    'LATENCY',
    'QUOTA LEFT',
    'QUOTA SOURCE',
  ];
  const cells = rows.map((r) => [
    r.role,
    r.model,
    r.key,
    r.caps,
    r.status,
    r.call,
    r.latency,
    r.quota,
    r.source,
  ]);
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...cells.map((c) => (c[i] ?? '').length)),
  );
  const line = (values: string[]): string =>
    values
      .map((v, i) => v.padEnd(widths[i] ?? 0))
      .join('  ')
      .trimEnd();
  return [line(headers), line(widths.map((w) => '-'.repeat(w))), ...cells.map(line)].join('\n');
}

/**
 * Every exit path closes the quota store (its Redis socket keeps the process alive) and flushes
 * tracing, so the script exits once done, with code 1 on any failure.
 */
async function main(): Promise<number> {
  const env: Env = { ...process.env, LLM_RECORD_MODE: 'off' };
  let quotaStore: FallbackQuotaStore | undefined;
  let client: LlmClient | undefined;
  try {
    initTracing(env);
    quotaStore = new FallbackQuotaStore(loadConfig(env).REDIS_URL, consoleLogger);
    const backend = await quotaStore.ready();
    client = createLlmClient({ env, quotaStore });
    return await check(client, backend);
  } finally {
    // client.close() closes the quota store; close the store directly if the client never existed.
    await (client?.close() ?? quotaStore?.close())?.catch(() => undefined);
    await shutdownTracing().catch(() => undefined);
  }
}

async function check(client: LlmClient, backend: string): Promise<number> {
  const { setup } = client;

  console.log(
    `LLM check · profile ${setup.profile} · record mode off (forced) · quota counter ${backend} · tracing ${isTracingEnabled() ? 'on (Langfuse)' : 'off (no Langfuse keys)'}\n`,
  );

  const rows: Row[] = [];
  const details: string[] = [];
  for (const role of ROLES) {
    const resolved = setup.roles[role];
    const model = resolved.primary?.spec ?? resolved.setting;
    const row: Row = {
      role,
      model,
      key: keyLabel(resolved, client),
      caps: capsLabel(resolved),
      status: 'OK',
      call: '-',
      latency: '-',
      quota: '-',
      source: '-',
    };
    rows.push(row);
    if (resolved.mode === 'none') {
      row.call = 'disabled (none)';
      continue;
    }
    if (resolved.errors.length > 0) {
      row.status = 'FAIL';
      row.call = 'not called';
      for (const error of resolved.errors) details.push(`FAIL ${role}: ${error.message}`);
      continue;
    }
    const started = performance.now();
    try {
      const result = await ping(client, role);
      row.latency = `${Math.round(performance.now() - started)} ms`;
      row.call = result.answer;
      if (result.fallback) {
        row.status = 'WARN';
        details.push(
          `WARN ${role}: primary ${model} failed, answered by fallback ${result.answeredBy ?? '?'}`,
        );
      }
    } catch (error) {
      row.latency = `${Math.round(performance.now() - started)} ms`;
      row.status = 'FAIL';
      row.call = 'error';
      details.push(`FAIL ${role}: ${errorMessage(error)}`);
    }
    if (resolved.primary !== undefined) {
      const status = await client.quotaStatus(resolved.primary);
      row.quota = formatQuota(status);
      row.source = status.source;
    }
  }

  console.log(table(rows));

  console.log('\nRequired capabilities and fallback chains (keyless providers removed):');
  for (const role of ROLES) {
    const resolved = setup.roles[role];
    const chain = isChatRole(role)
      ? [resolved.primary?.spec ?? resolved.setting, ...resolved.fallbacks.map((m) => m.spec)].join(
          ' → ',
        )
      : `${resolved.primary?.spec ?? resolved.setting} (no fallback)`;
    console.log(`  ${role.padEnd(9)} [${ROLE_REQUIREMENTS[role].join(', ')}]  ${chain}`);
  }

  const warnings = [...setup.warnings];
  if (warnings.length > 0 || details.length > 0) {
    console.log('\nWarnings and errors:');
    for (const warning of warnings) console.log(`  WARN ${warning}`);
    for (const detail of details) console.log(`  ${detail}`);
  }

  const failed = rows.filter((r) => r.status === 'FAIL').length;
  console.log(
    `\n${failed === 0 ? 'All' : `${rows.length - failed}/${rows.length}`} roles OK${failed === 0 ? '' : ` — ${failed} failing`}.`,
  );
  return failed === 0 ? 0 : 1;
}

let settled = false;
// Safety net: if the event loop empties while main() is still pending (a pending I/O that no
// longer holds the process), never let it pass for a success.
process.once('beforeExit', () => {
  if (settled) return;
  console.error('llm:check stopped before finishing (pending I/O released the event loop)');
  process.exitCode = 1;
});

main().then(
  (code) => {
    settled = true;
    process.exitCode = code;
  },
  (error: unknown) => {
    settled = true;
    console.error(`llm:check crashed: ${errorMessage(error)}`);
    process.exitCode = 1;
  },
);
