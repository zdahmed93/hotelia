import type { AuthContext, UserRole } from '@hotelia/shared';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export const IS_PUBLIC = 'hotelia:isPublic';
export const ROLES = 'hotelia:roles';

/** What the guards add to the request. */
export type AuthenticatedRequest = Request & {
  user?: AuthContext;
  /** The caller's raw access token, forwarded as is on calls to other services. */
  accessToken?: string;
};

/** The route needs no access token (health, login, refresh, logout, JWKS). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles may call the route (403 otherwise). Without it, any signed-in user may. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

/** The authenticated caller, set by the global AccessTokenGuard. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (!user) throw new Error('CurrentUser used on a public route');
  return user;
});

/** The caller's raw access token, to forward to another service. */
export const AccessToken = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const token = context.switchToHttp().getRequest<AuthenticatedRequest>().accessToken;
  if (!token) throw new Error('AccessToken used on a public route');
  return token;
});
