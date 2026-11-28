import { createHash } from 'crypto';

/** Redis key under which a logged-out access token is remembered until it expires. */
export const tokenDenylistKey = (token: string) =>
  `auth:denylist:${createHash('sha256').update(token).digest('hex')}`;