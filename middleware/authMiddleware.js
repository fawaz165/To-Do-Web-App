import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { getClearCookieOptions, getJwtSecret } from '../config/env.js';

export function wantsJson(req) {
  const accept = req.headers.accept || '';
  return req.xhr || accept.includes('application/json');
}

export function noCache(req, res, next) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.jwt;

  if (!token || typeof token !== 'string') {
    if (wantsJson(req)) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    return res.redirect('/login');
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (!decoded || typeof decoded !== 'object' || !decoded.id) {
      res.clearCookie('jwt', getClearCookieOptions());
      if (wantsJson(req)) {
        return res.status(401).json({ success: false, message: 'Invalid authentication token.' });
      }
      return res.redirect('/login');
    }

    const user = await User.findById(decoded.id).select('_id name email');
    if (!user) {
      res.clearCookie('jwt', getClearCookieOptions());
      if (wantsJson(req)) {
        return res.status(401).json({ success: false, message: 'Account no longer exists.' });
      }
      return res.redirect('/login');
    }

    req.user = user;
    req.userId = user._id;
    res.locals.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    };

    return next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
      res.clearCookie('jwt', getClearCookieOptions());
      if (wantsJson(req)) {
        return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
      }
      return res.redirect('/login');
    }
    return next(err);
  }
}

export default requireAuth;
