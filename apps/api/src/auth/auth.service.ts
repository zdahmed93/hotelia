import { hashPassword, users, verifyPassword, type Database, type User } from '@hotelia/db';
import type { AuthUser, ClientType } from '@hotelia/shared';
import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { ApiConfig } from '../config.js';
import { API_CONFIG, DATABASE } from '../tokens.js';
import { AccessTokenService } from './access-token.service.js';
import { RefreshTokenService, type IssuedRefreshToken } from './refresh-token.service.js';

export interface Session {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
  refresh: IssuedRefreshToken;
  client: ClientType;
}

const INVALID_CREDENTIALS = 'Invalid e-mail or password';
const INVALID_SESSION = 'Session expired, please sign in again';

export function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    hotelId: user.hotelId,
  };
}

@Injectable()
export class AuthService {
  /** Hash checked when the account does not exist, so both cases take the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(DATABASE) private readonly database: Database,
    @Inject(AccessTokenService) private readonly accessTokens: AccessTokenService,
    @Inject(RefreshTokenService) private readonly refreshTokens: RefreshTokenService,
  ) {}

  async login(email: string, password: string, client: ClientType): Promise<Session> {
    const [user] = await this.database.db.select().from(users).where(eq(users.email, email));
    const hash = user?.passwordHash ?? (await (this.dummyHash ??= hashPassword(randomPassword())));
    const valid = await verifyPassword(hash, password);
    if (!user || !valid || user.disabledAt) throw new UnauthorizedException(INVALID_CREDENTIALS);
    return this.openSession(user, client, await this.refreshTokens.issue(user.id, client));
  }

  async refresh(token: string): Promise<Session> {
    const rotation = await this.refreshTokens.rotate(token);
    if (rotation.status !== 'rotated') throw new UnauthorizedException(INVALID_SESSION);
    const [user] = await this.database.db.select().from(users).where(eq(users.id, rotation.userId));
    if (!user || user.disabledAt) {
      await this.refreshTokens.revokeSession(rotation.next.token);
      throw new UnauthorizedException(INVALID_SESSION);
    }
    return this.openSession(user, rotation.client, rotation.next);
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.refreshTokens.revokeSession(token);
  }

  private openSession(user: User, client: ClientType, refresh: IssuedRefreshToken): Session {
    const authUser = toAuthUser(user);
    return {
      accessToken: this.accessTokens.sign({
        id: authUser.id,
        role: authUser.role,
        hotelId: authUser.hotelId,
      }),
      expiresIn: this.config.accessTokenTtlSeconds,
      user: authUser,
      refresh,
      client,
    };
  }
}

function randomPassword(): string {
  return crypto.randomUUID();
}
