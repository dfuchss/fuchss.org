import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { byNewest } from '../lib/publications.ts';

// The whole list in one file, for readers who want to cite more than one paper.
export const GET: APIRoute = async () => {
  const publications = (await getCollection('publications')).sort(byNewest);
  const body = `${publications.map((publication) => publication.data.bibtex).join('\n\n')}\n`;
  return new Response(body, { headers: { 'content-type': 'text/x-bibtex; charset=utf-8' } });
};
