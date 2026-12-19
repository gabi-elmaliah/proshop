import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import asyncHandler from './asyncHandler.js';
import { AuthError } from './errorMiddleware.js';
import User from '../model/userModel.js';

function invalidToken() {
  return new AuthError('TOKEN_INVALID', 'Not authorized, token failed');
}

const protect = asyncHandler(async (req, res, next) => {
  const token = req.cookies.jwt;
  if (!token) throw new AuthError('TOKEN_MISSING', 'Not authorized, no token');
  if (!process.env.JWT_SECRET) throw new Error('JWT secret is not configured');

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AuthError('TOKEN_EXPIRED', 'Access token expired');
    }
    if (error instanceof jwt.JsonWebTokenError) throw invalidToken();
    throw error;
  }

  if (!mongoose.isObjectIdOrHexString(decoded.userId) ||
      !mongoose.isObjectIdOrHexString(decoded.sid) ||
      !Number.isInteger(decoded.exp) || !Number.isInteger(decoded.iat) ||
      decoded.exp <= decoded.iat) {
    throw invalidToken();
  }

  // Database failures must reach the error handler as server errors.
  req.user = await User.findById(decoded.userId).select('-password');
  if (!req.user) throw invalidToken();
  req.sessionId = decoded.sid;
  next();
});

function admin(req, res, next) {
  if (!req.user?.isAdmin) throw new AuthError('FORBIDDEN', 'Not authorized as an admin');
  next();
}

export { protect, admin };
