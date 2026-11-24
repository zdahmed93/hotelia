// Run with `node --import tsx/esm` (see package.json), not the `tsx` CLI: the CLI also hooks
// require(), which loads the ESM-only @nestjs/core a second time for CommonJS add-ons such as
// @nestjs/throttler (two Reflector classes → "Nest can't resolve dependencies").
import { Logger } from '@nestjs/common';
import { createApp } from './app.factory.js';
import { loadApiConfig } from './config.js';

const config = loadApiConfig();
const app = await createApp(config);
await app.listen(config.port);
new Logger('Bootstrap').log(
  `API on http://localhost:${config.port}${config.docsEnabled ? ` (docs: /docs)` : ''}`,
);
