/**
 * Everything derived from the PGP fingerprint.
 *
 * The fingerprint itself is data, so it lives in `src/data/socials.yml` next to
 * the other identity values. What is here is only the derivation: `/pgp-key/`
 * and the home page's contact section both quote the key, and the `.asc`
 * filename is the fingerprint, so computing those in one place is what keeps
 * them from drifting apart.
 */
import { createHash } from 'node:crypto';
import { socials } from './data.ts';

export const FINGERPRINT = socials.pgp_fingerprint;

/** Grouped into the conventional 4-character blocks. */
export const fingerprintGrouped = FINGERPRINT.match(/.{1,4}/g)!.join(' ');

/** Long key id — the last 16 hex digits, the form you hand a keyserver. */
export const keyId = `0x${FINGERPRINT.slice(-16)}`;

/** Served from `public/`, so the path doubles as the on-disk location. */
export const ascPath = `/assets/pgp-key/${FINGERPRINT}.asc`;

/** The key as binary OpenPGP packets: the armored body, base64-decoded. */
export function dearmor(armored: string): Buffer {
  const body = armored
    .split(/\r?\n\r?\n/, 2)[1]
    .split('\n')
    .filter((line) => line && !line.startsWith('=') && !line.startsWith('-----'))
    .join('');
  return Buffer.from(body, 'base64');
}

/** The e-mail addresses of the key's user IDs (packet tag 13). */
export function userIdEmails(key: Buffer): string[] {
  const emails: string[] = [];
  let offset = 0;
  while (offset < key.length) {
    const header = key[offset++];
    let tag: number;
    let length: number;
    if (header & 0x40) {
      // New-format header; the key exports here carry no partial lengths.
      tag = header & 0x3f;
      const first = key[offset++];
      if (first < 192) length = first;
      else if (first < 224) length = ((first - 192) << 8) + key[offset++] + 192;
      else {
        length = key.readUInt32BE(offset);
        offset += 4;
      }
    } else {
      tag = (header >> 2) & 0x0f;
      const lengthBytes = [1, 2, 4][header & 0x03];
      length = key.readUIntBE(offset, lengthBytes);
      offset += lengthBytes;
    }
    if (tag === 13) {
      const email = key
        .subarray(offset, offset + length)
        .toString('utf8')
        .match(/<([^>]+)>/)?.[1];
      if (email) emails.push(email);
    }
    offset += length;
  }
  return emails;
}

/** WKD hash of a local part: z-base-32 of the SHA-1 of its lowercase form. */
export function wkdHash(localPart: string): string {
  const alphabet = 'ybndrfg8ejkmcpqxot1uwisza345h769';
  const digest = createHash('sha1').update(localPart.toLowerCase()).digest();
  let bits = '';
  for (const byte of digest) bits += byte.toString(2).padStart(8, '0');
  return bits
    .match(/.{5}/g)!
    .map((chunk) => alphabet[parseInt(chunk, 2)])
    .join('');
}
