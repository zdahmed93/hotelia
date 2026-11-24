// Writes the OpenAPI document to packages/api-client/openapi.json (pnpm api:generate).
// No database and no .env: building the document only reads route metadata, and postgres.js
// connects lazily, so placeholder settings are enough (they never reach a real service).
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../app.factory.js';
import { buildOpenApiDocument } from '../common/openapi.js';
import { loadApiConfig } from '../config.js';

const PLACEHOLDER_SECRET = 'openapi-export-placeholder-secret-not-used-0000';

const app = await createApp(
  loadApiConfig({
    DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused',
    JWT_ACCESS_SECRET: `${PLACEHOLDER_SECRET}-access`,
    JWT_REFRESH_SECRET: `${PLACEHOLDER_SECRET}-refresh`,
    API_DOCS_ENABLED: 'false',
  }),
  { logger: false },
);
await app.init();
const document = buildOpenApiDocument(app);
await app.close();

const target = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/api-client/openapi.json',
);
writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`OpenAPI document written to ${path.relative(process.cwd(), target)}`);
