import type { UserRole } from '@hotelia/shared';
import type { Request } from 'express';

/** What the API knows about the caller, from the verified access token. */
export interface AuthContext {
  id: string;
  role: UserRole;
  hotelId: string | null;
}

export type AuthenticatedRequest = Request & { user?: AuthContext };
