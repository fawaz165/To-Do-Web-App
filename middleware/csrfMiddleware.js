import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getJwtSecret, isProduction } from '../config/env.js';
import { wantsJson } from './authMiddleware.js';

const CSRF_COOKIE_NAME = '_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const HEX_64_RE = /^[a-f0-9]{64}$/;

function getCsrfCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
  };
}

function getSessionBindingId(req) {
  const token = req.cookies?.jwt;
  if (!token || typeof token !== 'string') {
    return 'anon';
  }
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (decoded && typeof decoded === 'object') {
      return String(decoded.sid || decoded.id || 'anon');
    }
  } catch {
    return 'anon';
  }
  return 'anon';
}

function signCsrfSecret(cookieSecret, sessionBinding = 'anon') {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`csrf:${cookieSecret}:${sessionBinding}`)
    .digest('hex');
}

function timingSafeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function rotateCsrfToken(res, sessionBinding = 'anon') {
  const newSecret = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, newSecret, getCsrfCookieOptions());
  const token = signCsrfSecret(newSecret, sessionBinding);
  res.locals.csrfToken = token;
  return token;
}

export function csrfProtection(req, res, next) {
  let cookieSecret = req.cookies?.[CSRF_COOKIE_NAME];
  const hadValidCookie = Boolean(cookieSecret && HEX_64_RE.test(cookieSecret));

  if (!hadValidCookie) {
    cookieSecret = crypto.randomBytes(32).toString('hex');
    res.cookie(CSRF_COOKIE_NAME, cookieSecret, getCsrfCookieOptions());
  }

  const sessionBinding = getSessionBindingId(req);
  const expectedToken = signCsrfSecret(cookieSecret, sessionBinding);
  res.locals.csrfToken = expectedToken;

  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const submittedToken =
    req.get('x-csrf-token') ||
    (req.body && typeof req.body._csrf === 'string' ? req.body._csrf : '') ||
    (req.query && typeof req.query._csrf === 'string' ? req.query._csrf : '');

  if (!hadValidCookie || !timingSafeMatch(submittedToken, expectedToken)) {
    if (wantsJson(req)) {
      return res.status(403).json({
        success: false,
        message: 'Invalid or missing CSRF token. Please refresh the page and try again.',
      });
    }
    return res.status(403).render('error', {
      title: 'Security Check Failed',
      statusCode: 403,
      message: 'Invalid or expired security token. Please refresh the page and try again.',
      backUrl: '/',
    });
  }

  return next();
}
