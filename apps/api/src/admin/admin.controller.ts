import { users, type Database } from '@hotelia/db';
import type { AuthUser } from '@hotelia/shared';
import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { asc } from 'drizzle-orm';
import { toAuthUser } from '../auth/auth.service.js';
import { Roles } from '../auth/decorators.js';
import { ApiErrorResponses, ApiJsonResponse, ApiProtected } from '../common/openapi.js';
import { DATABASE } from '../tokens.js';

@ApiTags('admin')
@ApiProtected()
@ApiErrorResponses(403)
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  @Get('users')
  @ApiOperation({ operationId: 'listUsers', summary: 'All accounts (admin only)' })
  @ApiJsonResponse(200, 'AdminUserListResponse', 'Accounts, without password hashes')
  async users(): Promise<AuthUser[]> {
    const rows = await this.database.db.select().from(users).orderBy(asc(users.email));
    return rows.map(toAuthUser);
  }
}
