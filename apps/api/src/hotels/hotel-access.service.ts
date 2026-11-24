import { hotels, ownerHotels, type Database } from '@hotelia/db';
import type { HotelSummary } from '@hotelia/shared';
import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth-context.js';
import { DATABASE } from '../tokens.js';

const summary = {
  id: hotels.id,
  code: hotels.code,
  name: hotels.name,
  brand: hotels.brand,
  city: hotels.city,
};

/**
 * The single place that decides which hotels a caller can see. Every hotel-scoped feature
 * (reviews, text-to-SQL views, MCP tokens…) must go through it: a GM never reads another hotel.
 */
@Injectable()
export class HotelAccessService {
  constructor(@Inject(DATABASE) private readonly database: Database) {}

  async visibleHotels(user: AuthContext): Promise<HotelSummary[]> {
    const db = this.database.db;
    switch (user.role) {
      case 'admin':
        return db.select(summary).from(hotels).orderBy(asc(hotels.code));
      case 'owner':
        return db
          .select(summary)
          .from(ownerHotels)
          .innerJoin(hotels, eq(hotels.id, ownerHotels.hotelId))
          .where(eq(ownerHotels.ownerId, user.id))
          .orderBy(asc(hotels.code));
      case 'staff':
      case 'gm':
        return user.hotelId
          ? db.select(summary).from(hotels).where(eq(hotels.id, user.hotelId))
          : [];
    }
  }
}
