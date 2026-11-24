import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { UserRole } from '@hotelia/shared';
import type { AuthenticatedRequest, AuthContext } from './auth-context.js';

export const IS_PUBLIC = 'hotelia:isPublic';
export const ROLES = 'hotelia:roles';

/** The route needs no access token (health, login, refresh, logout). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles may call the route (403 otherwise). Without it, any signed-in user may. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

/** The authenticated caller, set by the global AccessTokenGuard. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (!user) throw new Error('CurrentUser used on a public route');
  return user satisfies AuthContext;
});
