import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildVoiceReports, spokenText } from '../voice-reports.js';

/**
 * Records the voice reports marked as recorded with the macOS speech synthesizer (`say`), then
 * converts them to AAC (`afconvert`). The files are committed: they are not part of the
 * deterministic generation, since the voices change with macOS versions. `audio/manifest.json`
 * keeps the sha256 of the text each file reads: a test fails when a transcript changes and its
 * recording was not redone.
 */
const run = promisify(execFile);
if (process.platform !== 'darwin') {
  throw new Error('pnpm fixtures:audio needs macOS (say and afconvert).');
}

const LOCALES = { fr: 'fr_FR', en: 'en_GB', es: 'es_ES', pt: 'pt_PT' } as const;
/** Female voices tried first (Léa and Nadia); otherwise the first voice of the locale. */
const PREFERRED = ['Flo', 'Joana', 'Amélie', 'Mónica', 'Samantha'];

const { stdout } = await run('say', ['-v', '?']);
const voices = stdout
  .split('\n')
  // « Flo (French (France))   fr_FR    # Bonjour… »: names may contain spaces.
  .map((line) => line.match(/^(.+?)\s+([a-z]{2}_[A-Z]{2})\s+#/))
  .filter((m): m is RegExpMatchArray => m !== null)
  .map((m) => ({ name: (m[1] ?? '').trim(), locale: m[2] ?? '' }));

const voiceFor = (locale: string): string => {
  const own = voices.filter((v) => v.locale === locale);
  const chosen =
    PREFERRED.map((p) => own.find((v) => v.name.startsWith(p))).find((v) => v) ?? own[0];
  if (!chosen) throw new Error(`No ${locale} voice installed (System Settings > Accessibility).`);
  return chosen.name;
};

const out = fileURLToPath(new URL('../../audio', import.meta.url));
await mkdir(out, { recursive: true });
const work = await mkdtemp(join(tmpdir(), 'hotelia-audio-'));
const manifest: { id: string; file: string; voice: string; textSha256: string }[] = [];
try {
  for (const report of buildVoiceReports().filter((r) => r.audio)) {
    const voice = voiceFor(LOCALES[report.language]);
    // Stage directions of the transcript (« [bruit] ») are not read aloud.
    const text = spokenText(report.transcript);
    const aiff = join(work, `${report.id}.aiff`);
    await run('say', ['-v', voice, '-r', '175', '-o', aiff, text]);
    await run('afconvert', ['-f', 'm4af', '-d', 'aac', aiff, join(out, `${report.id}.m4a`)]);
    manifest.push({
      id: report.id,
      file: `audio/${report.id}.m4a`,
      voice,
      textSha256: createHash('sha256').update(text).digest('hex'),
    });
    console.log(`${report.id} (${report.language}, ${voice}) → audio/${report.id}.m4a`);
  }
  await writeFile(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
} finally {
  await rm(work, { recursive: true, force: true });
}
