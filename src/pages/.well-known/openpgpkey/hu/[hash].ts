import type { APIRoute, GetStaticPaths } from 'astro';
import { readFileSync } from 'node:fs';
import { ascPath, dearmor, userIdEmails, wkdHash } from '../../../../lib/pgp.ts';

// Web Key Directory, direct method: /.well-known/openpgpkey/hu/<hash> serves the
// binary key for every fuchss.org address among its user IDs, so
// `gpg --locate-keys dominik@fuchss.org` finds it without a keyserver.
const key = dearmor(readFileSync(`public${ascPath}`, 'utf8'));

export const getStaticPaths = (() =>
  userIdEmails(key)
    .filter((email) => email.toLowerCase().endsWith('@fuchss.org'))
    .map((email) => ({ params: { hash: wkdHash(email.split('@')[0]) } }))) satisfies GetStaticPaths;

export const GET: APIRoute = () =>
  new Response(new Uint8Array(key), { headers: { 'Content-Type': 'application/octet-stream' } });
