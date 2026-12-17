import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AccessTokenGuard, JWT_VERIFIER, RolesGuard } from './auth/guards.js';
import type { JwtVerifier } from './auth/verifier.js';
import { HttpExceptionFilter } from './errors.js';
import {
  HEALTH_CHECKS,
  HealthController,
  SERVICE_NAME,
  type HealthChecks,
} from './health.controller.js';

export interface ServiceKitOptions {
  service: string;
  verifier: JwtVerifier;
  /** Dependencies checked by GET /health (database, kafka, qdrant…). */
  healthChecks: HealthChecks;
}

/**
 * Common wiring of every service (spec 001, research R2): global access token and role guards,
 * the shared error format and GET /health. Import it once, in the service's root module.
 */
@Module({})
export class ServiceKitModule {
  static forRoot(options: ServiceKitOptions): DynamicModule {
    return {
      module: ServiceKitModule,
      global: true,
      controllers: [HealthController],
      providers: [
        { provide: SERVICE_NAME, useValue: options.service },
        { provide: HEALTH_CHECKS, useValue: options.healthChecks },
        { provide: JWT_VERIFIER, useValue: options.verifier },
        { provide: APP_GUARD, useClass: AccessTokenGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
      ],
      exports: [JWT_VERIFIER],
    };
  }
}
