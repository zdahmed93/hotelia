import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { buildOpenApiDocument } from './common/openapi.js';
import type { ApiConfig } from './config.js';

export interface CreateAppOptions {
  logger?: false;
}

/** Builds the configured application (used by main.ts, the tests and api:generate). */
export async function createApp(
  config: ApiConfig,
  options: CreateAppOptions = {},
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(config), {
    ...(options.logger === false ? { logger: false } : {}),
  });
  // Client IP for the rate limiter: see API_TRUST_PROXY (X-Forwarded-For ignored by default).
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(cookieParser());
  app.enableShutdownHooks();
  // No CORS: the web app calls the API through its own /api/* rewrite (same origin), and the
  // mobile app is not a browser.
  if (config.docsEnabled) {
    SwaggerModule.setup('docs', app, () => buildOpenApiDocument(app), {
      jsonDocumentUrl: 'docs/openapi.json',
    });
  }
  return app;
}
