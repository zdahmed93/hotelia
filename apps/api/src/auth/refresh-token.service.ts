import { refreshTokens, type ClientType, type Database } from '@hotelia/db';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { ApiConfig } from '../config.js';
import { API_CONFIG, DATABASE } from '../tokens.js';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export type RotationResult =
  | { status: 'rotated'; userId: string; client: ClientType; next: IssuedRefreshToken }
  | { status: 'invalid' };

/**
 * Opaque refresh tokens (256 random bits). Only an HMAC-SHA256 of the token, keyed with
 * JWT_REFRESH_SECRET, is stored: a database leak alone does not yield usable tokens.
 * Rotation: each refresh consumes the token and issues a new one in the same family; a token
 * presented again after rotation means it was stolen, and the whole family is revoked.
 */
@Injectable()
export class RefreshTokenService {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DATABASE) private readonly database: Database,
  ) {}

  /** Starts a new session (token family) at login. */
  issue(userId: string, client: ClientType): Promise<IssuedRefreshToken & { id: string }> {
    return this.issueIn(this.database.db, userId, client, randomUUID());
  }

  async rotate(token: string): Promise<RotationResult> {
    return this.database.db.transaction(async (tx) => {
      // Atomic claim: of two concurrent refreshes with the same token, only one gets the row.
      const [claimed] = await tx
        .update(refreshTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(refreshTokens.tokenHash, this.hash(token)), isNull(refreshTokens.revokedAt)))
        .returning();

      if (!claimed) {
        const [known] = await tx
          .select({
            familyId: refreshTokens.familyId,
            revokedAt: refreshTokens.revokedAt,
            replacedById: refreshTokens.replacedById,
          })
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, this.hash(token)));
        // A known but already revoked token: replay after rotation → revoke the family,
        // unless it was rotated a moment ago (concurrent refresh from the same client).
        if (known && !this.isConcurrentDuplicate(known)) {
          await this.revokeFamilyIn(tx, known.familyId);
        }
        return { status: 'invalid' } as const;
      }
      if (claimed.expiresAt.getTime() <= Date.now()) return { status: 'invalid' } as const;

      const next = await this.issueIn(tx, claimed.userId, claimed.client, claimed.familyId);
      await tx
        .update(refreshTokens)
        .set({ replacedById: next.id })
        .where(eq(refreshTokens.id, claimed.id));
      return {
        status: 'rotated',
        userId: claimed.userId,
        client: claimed.client,
        next: { token: next.token, expiresAt: next.expiresAt },
      } as const;
    });
  }

  /** Logout: revokes every token of the session (family) the token belongs to. */
  async revokeSession(token: string): Promise<void> {
    const [row] = await this.database.db
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, this.hash(token)));
    if (row) await this.revokeFamilyIn(this.database.db, row.familyId);
  }

  private async issueIn(
    tx: Pick<Database['db'], 'insert'>,
    userId: string,
    client: ClientType,
    familyId: string,
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1000);
    const [row] = await tx
      .insert(refreshTokens)
      .values({ userId, familyId, client, tokenHash: this.hash(token), expiresAt })
      .returning({ id: refreshTokens.id });
    if (!row) throw new Error('Refresh token not stored');
    return { id: row.id, token, expiresAt };
  }

  private async revokeFamilyIn(
    tx: Pick<Database['db'], 'update'>,
    familyId: string,
  ): Promise<void> {
    await tx
      .update(refreshTokens)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }

  private isConcurrentDuplicate(token: { revokedAt: Date | null; replacedById: string | null }) {
    if (!token.revokedAt || !token.replacedById) return false;
    return Date.now() - token.revokedAt.getTime() < this.config.refreshReuseGraceSeconds * 1000;
  }

  private hash(token: string): string {
    return createHmac('sha256', this.config.refreshTokenSecret).update(token).digest('hex');
  }
}
