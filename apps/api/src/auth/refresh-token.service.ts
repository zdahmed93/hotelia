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

/** Who presents a token: its IP and User-Agent, kept only as an HMAC fingerprint. */
export interface Requester {
  ip: string;
  userAgent: string;
}

export type RotationResult =
  | { status: 'rotated'; userId: string; client: ClientType; next: IssuedRefreshToken }
  /** The same client presented a token it rotated a moment ago (two tabs): not a theft. */
  | { status: 'duplicate' }
  | { status: 'invalid' };

/**
 * Opaque refresh tokens (256 random bits). Only an HMAC-SHA256 of the token, keyed with
 * JWT_REFRESH_SECRET, is stored: a database leak alone does not yield usable tokens.
 * Rotation: each refresh consumes the token and issues a new one in the same family; a token
 * presented again after rotation means it was stolen, and the whole family is revoked. Only
 * exception: within AUTH_REFRESH_REUSE_GRACE_SECONDS, the very client that rotated it (same
 * IP and User-Agent fingerprint) may present it again (concurrent tabs): refused, session kept.
 */
@Injectable()
export class RefreshTokenService {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DATABASE) private readonly database: Database,
  ) {}

  /** Starts a new session (token family) at login. */
  issue(
    userId: string,
    client: ClientType,
    requester: Requester,
  ): Promise<IssuedRefreshToken & { id: string }> {
    return this.issueIn(this.database.db, userId, client, randomUUID(), requester);
  }

  async rotate(token: string, requester: Requester): Promise<RotationResult> {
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
        if (!known) return { status: 'invalid' } as const;
        if (await this.isConcurrentDuplicate(tx, known, requester)) {
          return { status: 'duplicate' } as const;
        }
        // Replay after rotation by anyone else (or later): theft, revoke the whole session.
        await this.revokeFamilyIn(tx, known.familyId);
        return { status: 'invalid' } as const;
      }
      if (claimed.expiresAt.getTime() <= Date.now()) return { status: 'invalid' } as const;

      const next = await this.issueIn(
        tx,
        claimed.userId,
        claimed.client,
        claimed.familyId,
        requester,
      );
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
    requester: Requester,
  ): Promise<IssuedRefreshToken & { id: string }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlSeconds * 1000);
    const [row] = await tx
      .insert(refreshTokens)
      .values({
        userId,
        familyId,
        client,
        tokenHash: this.hash(token),
        expiresAt,
        clientFingerprint: this.fingerprint(requester),
      })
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

  /**
   * True when the token was rotated less than the grace period ago, by the same client that is
   * presenting it now (the successor token carries the fingerprint of whoever rotated it).
   */
  private async isConcurrentDuplicate(
    tx: Pick<Database['db'], 'select'>,
    token: { revokedAt: Date | null; replacedById: string | null },
    requester: Requester,
  ): Promise<boolean> {
    if (!token.revokedAt || !token.replacedById) return false;
    const age = Date.now() - token.revokedAt.getTime();
    if (age >= this.config.refreshReuseGraceSeconds * 1000) return false;
    const [successor] = await tx
      .select({ fingerprint: refreshTokens.clientFingerprint })
      .from(refreshTokens)
      .where(eq(refreshTokens.id, token.replacedById));
    return successor?.fingerprint === this.fingerprint(requester);
  }

  private fingerprint(requester: Requester): string {
    return createHmac('sha256', this.config.refreshTokenSecret)
      .update(`fingerprint|${requester.ip}|${requester.userAgent}`)
      .digest('hex');
  }

  private hash(token: string): string {
    return createHmac('sha256', this.config.refreshTokenSecret).update(token).digest('hex');
  }
}
