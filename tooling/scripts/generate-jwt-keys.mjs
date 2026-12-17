#!/usr/bin/env node
/**
 * Generates the ES256 key pair that signs the access tokens (service identity; spec 001,
 * research R3). Writes PEM files into .keys/ (ignored by git). Refuses to overwrite an existing
 * key unless --force is given: replacing the key invalidates every access token in circulation.
 *
 * Usage: pnpm keys:generate [--force]
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = '.keys';
const privatePath = join(dir, 'jwt-es256-private.pem');
const publicPath = join(dir, 'jwt-es256-public.pem');
const force = process.argv.includes('--force');

if (existsSync(privatePath) && !force) {
  console.log(`${privatePath} already exists: kept (use --force to replace it).`);
  process.exit(0);
}

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
writeFileSync(publicPath, publicKey.export({ type: 'spki', format: 'pem' }), { mode: 0o644 });
console.log(`ES256 key pair written to ${privatePath} and ${publicPath}.`);
