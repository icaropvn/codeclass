import type { Request } from 'express';

export const cookieName = 'codeclass_session';

export function sessionToken(req: Request): string | undefined {
  const matches = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookieName}=`));
  if (matches.length !== 1) return undefined;
  return matches[0].slice(cookieName.length + 1);
}
