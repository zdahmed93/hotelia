import { createDatabase, type Database } from '@hotelia/db';
import { Inject, Module, type DynamicModule, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdminController } from './admin/admin.controller.js';
import { AccessTokenService } from './auth/access-token.service.js';
import {
  AuthController,
  LOGIN_IP_THROTTLER,
  LOGIN_THROTTLER,
  SESSION_THROTTLER,
} from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { AccessTokenGuard, RolesGuard } from './auth/guards.js';
import { RefreshTokenService } from './auth/refresh-token.service.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import type { ApiConfig } from './config.js';
import { HealthController } from './health/health.controller.js';
import { HotelAccessService } from './hotels/hotel-access.service.js';
import { HotelsController } from './hotels/hotels.controller.js';
import { API_CONFIG, DATABASE } from './tokens.js';

const MINUTE = 60_000;

/** Client IP as resolved by Express "trust proxy" (see API_TRUST_PROXY). */
const clientIp = (req: Record<string, unknown>): string => String(req.ip ?? 'unknown');

/** Normalised e-mail of a login attempt (case changes must not open a new bucket). */
const loginEmail = (req: Record<string, unknown>): string => {
  const body = req.body as { email?: unknown } | undefined;
  return typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
};

@Module({})
export class AppModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  static forRoot(config: ApiConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        // In-memory counters: fine for one API instance (the demo VM). Several instances
        // would need the Redis storage.
        ThrottlerModule.forRoot({
          throttlers: [
            {
              name: LOGIN_THROTTLER,
              ttl: MINUTE,
              limit: config.rateLimits.loginPerMinute,
              getTracker: (req) => `${clientIp(req)}|${loginEmail(req)}`,
            },
            {
              name: LOGIN_IP_THROTTLER,
              ttl: MINUTE,
              limit: config.rateLimits.loginIpPerMinute,
              getTracker: clientIp,
            },
            {
              name: SESSION_THROTTLER,
              ttl: MINUTE,
              limit: config.rateLimits.sessionPerMinute,
              getTracker: clientIp,
            },
          ],
          errorMessage: 'Too many attempts, try again later',
        }),
      ],
      controllers: [HealthController, AuthController, HotelsController, AdminController],
      providers: [
        { provide: API_CONFIG, useValue: config },
        { provide: DATABASE, useFactory: () => createDatabase(config.databaseUrl) },
        AccessTokenService,
        RefreshTokenService,
        AuthService,
        HotelAccessService,
        // Order matters: authenticate first, then check the role.
        { provide: APP_GUARD, useClass: AccessTokenGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
      ],
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.database.close();
  }
}
