import {
  loginRequestSchema,
  refreshRequestSchema,
  type AuthResponse,
  type ClientType,
} from '@hotelia/shared';
import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { ApiErrorResponses, ApiJsonBody, ApiJsonResponse } from '../common/openapi.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { ApiConfig } from '../config.js';
import { API_CONFIG } from '../tokens.js';
import { AuthService, type Session } from './auth.service.js';
import type { Requester } from './refresh-token.service.js';
import { Public } from './decorators.js';

/** Login attempts per account + client IP (repeated guesses on one account). */
export const LOGIN_THROTTLER = 'auth-login';
/** Login attempts per client IP (spraying many accounts). */
export const LOGIN_IP_THROTTLER = 'auth-login-ip';
/** Refresh and logout, per client IP and per route. */
export const SESSION_THROTTLER = 'auth-session';

function requester(req: Request): Requester {
  return { ip: req.ip ?? 'unknown', userAgent: req.get('user-agent') ?? '' };
}

/**
 * /auth/*: public, rate limited per client IP (named throttlers: login attempts on one side,
 * refresh and logout on the other). Web clients keep the refresh token in an httpOnly cookie;
 * mobile clients send it in the body.
 */
@ApiTags('auth')
@Public()
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(API_CONFIG) private readonly config: ApiConfig,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle({ [SESSION_THROTTLER]: true })
  @ApiOperation({ operationId: 'login', summary: 'Sign in with e-mail and password' })
  @ApiJsonBody('LoginRequest')
  @ApiJsonResponse(200, 'AuthResponse', 'Signed in; web clients also receive the refresh cookie')
  @ApiErrorResponses(400, 401, 429)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: z.output<typeof loginRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const session = await this.auth.login(body.email, body.password, body.client, requester(req));
    return this.respond(session, res);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @SkipThrottle({ [LOGIN_THROTTLER]: true, [LOGIN_IP_THROTTLER]: true })
  @ApiOperation({
    operationId: 'refresh',
    summary: 'Rotate the refresh token and get a new access token',
  })
  @ApiJsonBody('RefreshRequest')
  @ApiJsonResponse(200, 'AuthResponse', 'New access token; the refresh token is rotated')
  @ApiErrorResponses(400, 401, 409, 429)
  async refresh(
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: z.output<typeof refreshRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const token = this.presentedToken(body.client, body.refreshToken, req);
    if (!token) throw new UnauthorizedException('Session expired, please sign in again');
    try {
      return this.respond(await this.auth.refresh(token, requester(req)), res);
    } catch (error) {
      // A 409 (same client refreshed a moment ago, e.g. another tab) must keep the cookie the
      // winning request just set; any other failure ends the web session.
      if (body.client === 'web' && !(error instanceof ConflictException)) this.clearCookie(res);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle({ [LOGIN_THROTTLER]: true, [LOGIN_IP_THROTTLER]: true })
  @ApiOperation({ operationId: 'logout', summary: 'Revoke the current session' })
  @ApiJsonBody('RefreshRequest')
  @ApiResponse({ status: 204, description: 'Session revoked (idempotent)' })
  @ApiErrorResponses(400, 429)
  async logout(
    // An empty body is valid: the web client is the default and its token is the cookie.
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: z.output<typeof refreshRequestSchema>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(this.presentedToken(body.client, body.refreshToken, req));
    if (body.client === 'web') this.clearCookie(res);
  }

  private presentedToken(
    client: ClientType,
    bodyToken: string | undefined,
    req: Request,
  ): string | undefined {
    if (client === 'mobile') return bodyToken;
    const cookies = req.cookies as Record<string, string | undefined> | undefined;
    return cookies?.[this.config.refreshCookie.name];
  }

  private respond(session: Session, res: Response): AuthResponse {
    const response: AuthResponse = {
      accessToken: session.accessToken,
      tokenType: 'Bearer',
      expiresIn: session.expiresIn,
      user: session.user,
    };
    if (session.client === 'mobile') return { ...response, refreshToken: session.refresh.token };
    res.cookie(this.config.refreshCookie.name, session.refresh.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.refreshCookie.secure,
      path: this.config.refreshCookie.path,
      maxAge: this.config.refreshTokenTtlSeconds * 1000,
    });
    return response;
  }

  private clearCookie(res: Response): void {
    res.clearCookie(this.config.refreshCookie.name, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.refreshCookie.secure,
      path: this.config.refreshCookie.path,
    });
  }
}
