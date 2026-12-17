import type { ServiceHealthResponse } from '@hotelia/shared';
import { Controller, Get, Inject, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './auth/decorators.js';

export const HEALTH_CHECKS = Symbol('HEALTH_CHECKS');
export const SERVICE_NAME = Symbol('SERVICE_NAME');

/** A dependency check: resolves when the dependency answers, rejects otherwise. */
export type HealthCheck = () => Promise<void>;
export type HealthChecks = Readonly<Record<string, HealthCheck>>;

const CHECK_TIMEOUT_MS = 3000;

/** GET /health of every service: Docker, the ALB and the gateway use it (spec 001). */
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger('Health');

  constructor(
    @Inject(SERVICE_NAME) private readonly service: string,
    @Inject(HEALTH_CHECKS) private readonly checks: HealthChecks,
  ) {}

  @Get()
  async check(): Promise<ServiceHealthResponse> {
    const results = await Promise.all(
      Object.entries(this.checks).map(async ([name, check]) => {
        try {
          await Promise.race([
            check(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS).unref(),
            ),
          ]);
          return [name, true] as const;
        } catch (error) {
          this.logger.warn(`${name} is down: ${(error as Error).message}`);
          return [name, false] as const;
        }
      }),
    );
    const down = results.filter(([, ok]) => !ok).map(([name]) => name);
    if (down.length > 0) throw new ServiceUnavailableException(`Unavailable: ${down.join(', ')}`);
    return {
      status: 'ok',
      service: this.service,
      checks: Object.fromEntries(results.map(([name]) => [name, 'up' as const])),
    };
  }
}
