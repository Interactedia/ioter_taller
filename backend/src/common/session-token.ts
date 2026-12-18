import { createHash, randomBytes } from 'node:crypto';

export const SESSION_TOKEN_BYTES = 32; // 256 bits (ADR-08)

/** Token opaco aleatorio de 256 bits entregado al cliente. */
export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

/** Solo el hash SHA-256 del token se persiste en PostgreSQL. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
