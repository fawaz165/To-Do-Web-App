import dotenv from 'dotenv';
dotenv.config();

// The key that signs login tokens. It must never be written in the code.
export const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  console.error('JWT_SECRET is not set. Add it to your .env file or your hosting environment variables.');
  process.exit(1);
}
