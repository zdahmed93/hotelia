import { startTracing } from '@hotelia/service-kit/tracing';

// Tracing first, before anything imports node:http (constitution XI).
startTracing('distribution');

const { bootstrapService, createServiceDatabase, JwtVerifier, loadServiceConfig } =
  await import('@hotelia/service-kit');
const { AppModule, SERVICE } = await import('./app.module.js');
const schema = await import('./db/schema.js');

const config = loadServiceConfig(SERVICE);
await bootstrapService({
  service: SERVICE,
  port: config.port,
  module: AppModule.forRoot({
    verifier: JwtVerifier.fromJwksUrl(config.jwksUrl),
    database: createServiceDatabase(config.databaseUrl, schema),
  }),
});
