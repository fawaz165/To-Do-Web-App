import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export const JWT_MAX_AGE_SECONDS = 3 * 24 * 60 * 60;
export const MIN_JWT_SECRET_BYTES = 32;

const WEAK_SECRET_PATTERNS = [
  /^replace[-_ ]?with/i,
  /^your[-_ ]?jwt[-_ ]?secret/i,
  /^a[-_ ]?long[-_ ]?random/i,
  /^changeme/i,
  /^secret/i,
  /^password/i,
  /^(.)\1+$/,
];

export function getJwtSecret() {
  const raw = process.env.JWT_SECRET;
  if (!raw || typeof raw !== 'string') {
    throw new Error(
      `JWT_SECRET environment variable must be set and at least ${MIN_JWT_SECRET_BYTES} bytes.`
    );
  }
  const secret = raw.trim();
  if (Buffer.byteLength(secret, 'utf8') < MIN_JWT_SECRET_BYTES) {
    throw new Error(
      `JWT_SECRET environment variable must be set and at least ${MIN_JWT_SECRET_BYTES} bytes.`
    );
  }
  if (WEAK_SECRET_PATTERNS.some((pattern) => pattern.test(secret))) {
    throw new Error('JWT_SECRET must be a cryptographically random value, not a placeholder.');
  }
  return secret;
}

export function getMongoUri() {
  return process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/todoDB';
}

export function isProduction() {
  return process.env.NODE_ENV === 'production';
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
    maxAge: JWT_MAX_AGE_SECONDS * 1000,
  };
}

export function getClearCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction(),
    path: '/',
  };
}
