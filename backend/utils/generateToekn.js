import { createHash, randomBytes } from 'node:crypto';
import { AuthError } from '../middleware/errorMiddleware.js';
import jwt from 'jsonwebtoken';
import RefreshToken from '../model/refreshTokenModel.js';

const ACCESS_SECONDS = 15 * 60;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

function cookieOptions(path) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'strict',
    path,
  };
}

export function clearAuthCookies(res) {
  res.clearCookie('jwt', cookieOptions('/'));
  res.clearCookie('refreshToken', cookieOptions('/api/users'));
}

export function hashToken(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

export async function findActiveSession(raw) {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
  return RefreshToken.findOne({
    tokenHash: hashToken(raw),
    expiresAt: { $gt: new Date() },
  });
}

export function setAccessCookie(res, session) {
  const iat = Math.floor(Date.now() / 1000);
  const exp = Math.min(iat + ACCESS_SECONDS, Math.floor(session.expiresAt.getTime() / 1000));
  if (exp <= iat) {
    throw new AuthError('REFRESH_TOKEN_INVALID', 'Session has expired');
  }

  const token = jwt.sign(
    { userId: session.userId, sid: session._id, iat, exp },
    process.env.JWT_SECRET
  );
  res.cookie('jwt', token, { ...cookieOptions('/'), maxAge: (exp - iat) * 1000 });
}

export async function createSession(res, userId) {
  const raw = randomBytes(32).toString('base64url');
  const createdAt = new Date();
  const session = await RefreshToken.create({
    userId,
    tokenHash: hashToken(raw),
    createdAt,
    expiresAt: new Date(createdAt.getTime() + SESSION_MS),
  });

  setAccessCookie(res, session);
  res.cookie('refreshToken', raw, { ...cookieOptions('/api/users'), maxAge: SESSION_MS });
  return session;
}
