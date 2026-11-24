import type { HotelSummary, MeResponse } from '@hotelia/shared';
import { users, type Database } from '@hotelia/db';
import { Controller, Get, Inject, UnauthorizedException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { eq } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth-context.js';
import { toAuthUser } from '../auth/auth.service.js';
import { CurrentUser } from '../auth/decorators.js';
import { ApiJsonResponse, ApiProtected } from '../common/openapi.js';
import { DATABASE } from '../tokens.js';
import { HotelAccessService } from './hotel-access.service.js';

@ApiTags('account')
@ApiProtected()
@Controller()
export class HotelsController {
  constructor(
    @Inject(DATABASE) private readonly database: Database,
    @Inject(HotelAccessService) private readonly access: HotelAccessService,
  ) {}

  @Get('me')
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user and their hotels' })
  @ApiJsonResponse(200, 'MeResponse', 'Current user')
  async me(@CurrentUser() caller: AuthContext): Promise<MeResponse> {
    const [user] = await this.database.db.select().from(users).where(eq(users.id, caller.id));
    if (!user || user.disabledAt) throw new UnauthorizedException('Account not available');
    // Role and hotel from the database, not from the (up to 15 min old) token.
    const current = { id: user.id, role: user.role, hotelId: user.hotelId };
    return { ...toAuthUser(user), hotels: await this.access.visibleHotels(current) };
  }

  @Get('hotels')
  @ApiOperation({ operationId: 'listHotels', summary: 'Hotels visible to the caller' })
  @ApiJsonResponse(200, 'HotelListResponse', 'Own hotel, owner portfolio, or all (admin)')
  hotels(@CurrentUser() caller: AuthContext): Promise<HotelSummary[]> {
    return this.access.visibleHotels(caller);
  }
}
