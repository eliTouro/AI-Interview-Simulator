import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose';
import type { Role } from '../../shared/types';
import { config, isLocalDev } from './config';
import { HttpError } from './http';
import { getUser, saveUser, type StoredUser } from './store';

const COOKIE = 'ais_session';
const SESSION_DAYS = 7;
const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

function secretKey() {
  const s = config.sessionSecret();
  if (!s || s.length < 16) {
    throw new HttpError(500, 'The server is missing its SESSION_SECRET setting. Tell the site owner.', 'config');
  }
  return new TextEncoder().encode(s);
}

export function roleFor(email: string): Role {
  const e = email.toLowerCase();
  if (config.instructorEmails().includes(e)) return 'instructor';
  if (config.teamEmails().includes(e)) return 'team';
  return 'user';
}

export const isStaff = (u: { role: Role }) => u.role === 'team' || u.role === 'instructor';

/** Verify a Google Identity Services ID token. */
export async function verifyGoogleCredential(credential: string) {
  const clientId = config.googleClientId();
  if (!clientId) throw new HttpError(500, 'Google sign-in is not configured on the server yet.', 'config');
  try {
    const { payload } = await jwtVerify(credential, googleJwks, {
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      audience: clientId,
    });
    if (!payload.sub || typeof payload.email !== 'string') throw new Error('missing claims');
    if (payload.email_verified === false) throw new HttpError(403, 'Your Google email address is not verified.');
    return {
      sub: `google:${payload.sub}`,
      googleSub: String(payload.sub),
      email: payload.email.toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name : payload.email,
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(401, 'Google sign-in could not be verified. Please try again.');
  }
}

/** Create or update the account record on sign-in. Role is recomputed every time (A6). */
export async function upsertUser(id: { sub: string; googleSub: string; email: string; name: string; picture?: string }) {
  const now = new Date().toISOString();
  const existing = await getUser(id.sub);
  const user: StoredUser = {
    ...(existing ?? { firstSignInAt: now }),
    sub: id.sub,
    googleSub: id.googleSub,
    email: id.email,
    name: id.name,
    picture: id.picture,
    role: roleFor(id.email),
    lastSignInAt: now,
  } as StoredUser;
  await saveUser(user);
  return user;
}

export async function sessionCookie(sub: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secretKey());
  return cookie(token, SESSION_DAYS * 86400);
}

export const clearCookie = () => cookie('', 0);

function cookie(value: string, maxAge: number) {
  const secure = isLocalDev() ? '' : ' Secure;';
  return `${COOKIE}=${value}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}`;
}

function readCookie(req: Request) {
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return '';
}

/** Returns the signed-in user or throws 401. Role is refreshed from env on each request. */
export async function requireUser(req: Request): Promise<StoredUser> {
  const token = readCookie(req);
  if (!token) throw new HttpError(401, 'Please sign in to continue.', 'signed_out');
  let sub: string | undefined;
  try {
    ({ payload: { sub } } = await jwtVerify(token, secretKey()));
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again.', 'signed_out');
  }
  const user = sub ? await getUser(sub) : null;
  if (!user) throw new HttpError(401, 'Please sign in to continue.', 'signed_out');
  const role = roleFor(user.email);
  if (role !== user.role) {
    user.role = role;
    await saveUser(user);
  }
  return user;
}

export async function requireAcceptedUser(req: Request) {
  const user = await requireUser(req);
  if (!user.noticeAcceptedAt) {
    throw new HttpError(403, 'Please read and accept the recording notice first.', 'notice_required');
  }
  return user;
}

export async function requireStaff(req: Request) {
  const user = await requireAcceptedUser(req);
  if (!isStaff(user)) throw new HttpError(404, 'Page not found.', 'not_found');
  return user;
}
