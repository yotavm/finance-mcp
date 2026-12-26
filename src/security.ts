import { createHash, timingSafeEqual } from 'node:crypto';

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function matchesSecret(value: unknown, expectedHash: string): boolean {
  return (
    typeof value === 'string' &&
    value.length <= 512 &&
    timingSafeEqual(
      Buffer.from(hashSecret(value), 'hex'),
      Buffer.from(expectedHash, 'hex'),
    )
  );
}

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );
}
