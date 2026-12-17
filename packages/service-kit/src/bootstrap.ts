import 'reflect-metadata';
import { Logger, type DynamicModule, type Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

export interface BootstrapOptions {
  service: string;
  module: Type | DynamicModule;
  port: number;
  /** Extra setup before listening (cookie parser, OpenAPI…). */
  configure?: (app: NestExpressApplication) => void | Promise<void>;
}

/**
 * Creates and starts a service (spec 001, research R2). Start the tracing first, in main.ts,
 * before importing the application (see `startTracing` in @hotelia/service-kit/tracing).
 * Run with `node --import tsx/esm`, never the `tsx` CLI (it loads @nestjs/core twice).
 */
export async function bootstrapService(options: BootstrapOptions): Promise<NestExpressApplication> {
  const app = await createServiceApp(options);
  await app.listen(options.port);
  new Logger('Bootstrap').log(`${options.service} on http://localhost:${options.port}`);
  return app;
}

/** Builds the configured application without listening (main.ts and the tests). */
export async function createServiceApp(
  options: Omit<BootstrapOptions, 'port'> & { logger?: false },
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(options.module, {
    // JSON bodies only: no urlencoded parser (no form posted from another site).
    bodyParser: false,
    ...(options.logger === false ? { logger: false } : {}),
  });
  app.useBodyParser('json', { limit: '100kb' });
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  await options.configure?.(app);
  return app;
}
