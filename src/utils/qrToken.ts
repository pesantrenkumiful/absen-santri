/**
 * Generates a cryptographically strong, opaque QR code token for santri cards.
 * Never embeds NIS, student name, ID, or class inside the QR code.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function generateRandomQrToken(length = 24): string {
  const randomBytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randomBytes);
  } else {
    throw new Error('Secure random generator is unavailable in this environment.');
  }

  let token = 'SPK_';
  for (let i = 0; i < length; i++) {
    token += ALPHABET[randomBytes[i] % ALPHABET.length];
  }
  return token;
}

export function isOpaqueQrToken(value: string): boolean {
  return /^SPK_[A-Za-z0-9]{16,48}$/.test(value.trim());
}
