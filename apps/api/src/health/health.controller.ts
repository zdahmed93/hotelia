import type { Database } from '@hotelia/db';
import type { HealthResponse } from '@hotelia/shared';
import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { Public } from '../auth/decorators.js';
import { ApiJsonResponse } from '../common/openapi.js';
import { DATABASE } from '../tokens.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  /** Used by Docker, Caddy and the mobile "Diagnostic" screen. */
  @Get()
  @ApiOperation({ operationId: 'getHealth', summary: 'API and database health' })
  @ApiJsonResponse(200, 'HealthResponse', 'API and database are up')
  @ApiResponse({ status: 503, description: 'Database unreachable' })
  async check(): Promise<HealthResponse> {
    try {
      await this.database.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException('Database unreachable');
    }
    return { status: 'ok', database: 'up' };
  }
}
