#!/usr/bin/env node
/**
 * Every internal link in a built site must lead somewhere: `href`, `src` and
 * `srcset` to a file, and a `#fragment` to an element with that id.
 *
 * Usage: node scripts/check-links.mjs [built-directory, default dist]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ORIGIN = 'https://fuchss.org';
const root = process.argv[2] ?? 'dist';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? match;
    const hex = name[1].toLowerCase() === 'x';
    return String.fromCodePoint(Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10));
  });
const decodePercent = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/* Quoted values may contain `>`, so a tag cannot simply end at the first one. */
const TAG = /<[a-z][^\s/>]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const ATTRIBUTE = /\s([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function attributesOf(tag) {
  const attributes = {};
  for (const [, name, double, single, bare] of tag.matchAll(ATTRIBUTE)) {
    attributes[name.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? '');
  }
  return attributes;
}

/** The ids a page offers, and the links it makes outside of code samples. */
function parsePage(file) {
  const html = readFileSync(file, 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    // Script and style bodies are not markup; their opening tags still are.
    .replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3');

  const ids = new Set();
  for (const [tag] of html.matchAll(TAG)) {
    const { id } = attributesOf(tag);
    if (id) ids.add(id);
  }

  const links = [];
  const prose = html.replace(/(<(pre|code)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, '$1$3');
  for (const [tag] of prose.matchAll(TAG)) {
    const { href, src, srcset } = attributesOf(tag);
    for (const link of [href, src]) if (link !== undefined) links.push(link.trim());
    // A candidate is "<url> <descriptor>"; the URL itself may contain commas.
    for (const [, link] of (srcset ?? '').matchAll(
      /\s*([^\s,]\S*?)(?:\s+[\d.]+[wx])?\s*(?:,|$)/g,
    )) {
      links.push(link);
    }
  }
  return { ids, links };
}

const htmlFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith('.html') ? [path] : [];
  });

if (!existsSync(root)) {
  console.error(`check-links: no such directory: ${root}`);
  process.exit(1);
}

const pages = new Map(htmlFiles(root).map((file) => [file, parsePage(file)]));
const failures = [];
let checked = 0;

for (const [file, { links }] of pages) {
  const name = relative(root, file).split(sep).join('/');
  const base = new URL(name.replace(/(^|\/)index\.html$/, '$1'), `${ORIGIN}/`);

  for (const link of links) {
    let url;
    try {
      url = new URL(link, base);
    } catch {
      failures.push(`${name}: ${link} (not a valid URL)`);
      continue;
    }
    if (url.origin !== ORIGIN) continue;
    checked++;

    const path = decodePercent(url.pathname);
    let target = join(root, path);
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
    if (!existsSync(target) || (path.endsWith('/') && !target.endsWith('index.html'))) {
      failures.push(`${name}: ${link} (no such file)`);
      continue;
    }

    const fragment = decodePercent(url.hash.slice(1));
    // `#top` and text fragments need no element to land on.
    if (!fragment || fragment === 'top' || fragment.startsWith(':~:')) continue;
    const page = pages.get(target);
    if (!page || page.ids.has(fragment)) continue;
    // /publications/#words pre-fills the search when no entry has that id.
    if (path === '/publications/') continue;
    failures.push(`${name}: ${link} (no element with id "${fragment}")`);
  }
}

if (failures.length) {
  console.error(`check-links: ${failures.length} broken internal link(s) in ${root}/`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  process.exit(1);
}
console.log(`check-links: ${checked} internal links in ${pages.size} pages OK`);
