// @ts-check
/**
 * Pre-commit checks run by lefthook (lefthook.yml): refuses a staged .env file, a staged API key,
 * and an AGENTS.md larger than Antigravity reads. Reads the staged content, not the working tree.
 */
import { execFileSync } from 'node:child_process';
import { AGENTS_MD_MAX_BYTES, findSecrets, isForbiddenEnvFile } from './secrets.mjs';

const git = (/** @type {string[]} */ ...args) =>
  execFileSync('git', args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });

const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
  .toString('utf8')
  .split('\0')
  .filter(Boolean);

const problems = [];
for (const path of staged) {
  if (isForbiddenEnvFile(path)) {
    problems.push(`${path}: .env files are never committed (only .env.example).`);
    continue;
  }
  const blob = git('show', `:${path}`);
  if (path === 'AGENTS.md' && blob.length > AGENTS_MD_MAX_BYTES) {
    problems.push(
      `AGENTS.md: ${blob.length} bytes, Antigravity truncates beyond ${AGENTS_MD_MAX_BYTES}. Move details to docs/.`,
    );
  }
  if (blob.includes(0) || blob.length > 2 * 1024 * 1024) continue; // binary or huge: skipped
  const found = findSecrets(blob.toString('utf8'));
  if (found.length > 0) problems.push(`${path}: looks like ${found.join(', ')}.`);
}

if (problems.length > 0) {
  console.error(['Commit refused:', ...problems.map((p) => `  - ${p}`)].join('\n'));
  process.exit(1);
}
