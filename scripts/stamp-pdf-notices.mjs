#!/usr/bin/env node
/**
 * Stamp the publisher's self-archiving notice onto page 1 of the accepted
 * manuscripts we host, in the copies under `dist/assets/pdf/` only.
 *
 * IEEE and Springer Nature allow self-archiving the accepted version if it
 * carries a notice. The sources in `public/assets/pdf/` stay untouched (their
 * hashes are pinned by `verify-invariants.mjs`), so the URLs stay identical;
 * only the deployed bytes gain a box in the bottom margin of page 1, or in the
 * top margin when the camera-ready already uses the bottom one.
 *
 * Runs after `astro build`, which copies `public/` into `dist/` afresh. A PDF
 * whose first page already mentions its DOI has a notice from the publisher
 * and is left alone.
 *
 * Fails loudly when the notice fits neither below nor above the existing text;
 * a notice overprinting the paper would be worse than no build.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { initSync, parse } from '@retorquere/bibtex-parser';

const MM = 72 / 25.4;
const MAX_FONT_SIZE = 7;
const MIN_FONT_SIZE = 5.5;
// Box styling: a soft fill, a thin slate outline and a slate accent bar on the left.
const PADDING_X = 6;
const PADDING_Y = 4;
const ACCENT_WIDTH = 2;
const LINE_HEIGHT = 1.25;
const BOX_FILL = rgb(0.955, 0.96, 0.97);
const ACCENT_COLOR = rgb(0.33, 0.4, 0.5);
const TEXT_COLOR = rgb(0.17, 0.19, 0.23);
// pdfjs reports the font's full height; glyph ink rises about this much of it above the baseline.
const INK_ABOVE_BASELINE = 0.75;
// Descenders reach about this much of it below the baseline.
const INK_BELOW_BASELINE = 0.25;
const MIN_GAP_TO_TEXT = 3 * MM;
const MIN_GAP_TO_PAGE_EDGE = 4 * MM;
const SPRINGER_TERMS =
  'https://www.springernature.com/gp/open-research/policies/accepted-manuscript-terms';

initSync({
  module: readFileSync(
    createRequire(import.meta.url).resolve('@retorquere/bibtex-parser/bibtex_parser_bg.wasm'),
  ),
});

const unLatex = (value) => value?.replace(/\\([_&%$#{}])/g, '$1');

/** The notice as paragraphs, or undefined when the publisher needs none. */
function noticeFor(entry) {
  const { fields } = entry;
  const doi = unLatex(fields.doi);
  if (!doi) return undefined;
  if (doi.startsWith('10.1109/')) {
    return [
      `© ${fields.year} IEEE. Personal use of this material is permitted. Permission from IEEE must be obtained for all other uses, in any current or future media, including reprinting/republishing this material for advertising or promotional purposes, creating new collective works, for resale or redistribution to servers or lists, or reuse of any copyrighted component of this work in other works. DOI: https://doi.org/${doi}`,
    ];
  }
  if (doi.startsWith('10.1007/')) {
    if (entry.type === 'article') {
      return [
        `This version of the article has been accepted for publication, after peer review (when applicable) and is subject to Springer Nature's AM terms of use (${SPRINGER_TERMS}), but is not the Version of Record and does not reflect post-acceptance improvements, or any corrections. The Version of Record is available online at: http://dx.doi.org/${doi}`,
      ];
    }
    return [
      `This version of the contribution has been accepted for publication, after peer review (when applicable) but is not the Version of Record and does not reflect post-acceptance improvements, or any corrections. The Version of Record is available online at: http://dx.doi.org/${doi}. Use of this Accepted Version is subject to the publisher's Accepted Manuscript terms of use ${SPRINGER_TERMS}`,
    ];
  }
  return undefined;
}

/** Page geometry and text of page 1, as pdfjs sees it. */
async function readFirstPage(bytes) {
  const loadingTask = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(1);
  const [left, bottom, right, top] = page.view;
  const { items } = await page.getTextContent();
  const texts = items.filter((item) => item.str.trim() !== '');
  await loadingTask.destroy();
  return {
    text: texts.map((item) => item.str).join(' '),
    pageTop: top,
    pageBottom: bottom,
    pageLeft: left,
    pageRight: right,
    textTop: texts.length
      ? Math.max(...texts.map((item) => item.transform[5] + INK_ABOVE_BASELINE * item.height))
      : null,
    textBottom: texts.length
      ? Math.min(...texts.map((item) => item.transform[5] - INK_BELOW_BASELINE * item.height))
      : null,
    textLeft: texts.length ? Math.min(...texts.map((item) => item.transform[4])) : null,
    textRight: texts.length
      ? Math.max(...texts.map((item) => item.transform[4] + item.width))
      : null,
  };
}

/** Keep only what Helvetica (WinAnsi) can encode; transliterate or drop the rest. */
function winAnsiSafe(font, text) {
  return [...text.normalize('NFC')]
    .map((char) => {
      try {
        font.encodeText(char);
        return char;
      } catch {
        return char.normalize('NFD').replace(/[̀-ͯ]/g, '') || '?';
      }
    })
    .join('')
    .replace(/[^\x20-\x7e -ÿ“”‘’–—•…€™]/g, '?');
}

function wrap(font, text, size, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  return [...lines, line];
}

async function stamp(path, paragraphs, doi, page1) {
  const document = await PDFDocument.load(readFileSync(path), { updateMetadata: false });
  const page = document.getPage(0);
  const font = await document.embedFont(StandardFonts.Helvetica);

  // Aligned with the page-1 text block; 18 mm margins if the page has no text.
  const boxLeft = page1.textLeft ?? page1.pageLeft + 18 * MM;
  const boxRight = page1.textRight ?? page1.pageRight - 18 * MM;
  const boxWidth = boxRight - boxLeft;
  // Free space below the page-1 text, and above it as the fallback (some
  // camera-readies already use the bottom margin for their own notice).
  const freeBands = [
    {
      bottom: page1.pageBottom + MIN_GAP_TO_PAGE_EDGE,
      top: (page1.textBottom ?? Infinity) - MIN_GAP_TO_TEXT,
    },
    {
      bottom: (page1.textTop ?? -Infinity) + MIN_GAP_TO_TEXT,
      top: page1.pageTop - MIN_GAP_TO_PAGE_EDGE,
    },
  ];

  // Prefer the bottom margin at the largest font size that fits, then the top.
  const safeParagraphs = paragraphs.map((paragraph) => winAnsiSafe(font, paragraph));
  for (const band of freeBands)
    for (let size = MAX_FONT_SIZE; size >= MIN_FONT_SIZE; size -= 0.25) {
      const lines = safeParagraphs.flatMap((paragraph) =>
        wrap(font, paragraph, size, boxWidth - ACCENT_WIDTH - 2 * PADDING_X),
      );
      const lineHeight = size * LINE_HEIGHT;
      const boxHeight = (lines.length - 1) * lineHeight + size + 2 * PADDING_Y;
      if (band.top - band.bottom < boxHeight) continue;
      // Centered in the free margin, not pushed against the page edge.
      const boxBottom = band.bottom + (band.top - band.bottom - boxHeight) / 2;
      const boxTop = boxBottom + boxHeight;

      page.drawRectangle({
        x: boxLeft,
        y: boxBottom,
        width: boxWidth,
        height: boxHeight,
        color: BOX_FILL,
        borderColor: ACCENT_COLOR,
        borderWidth: 0.6,
      });
      page.drawRectangle({
        x: boxLeft,
        y: boxBottom,
        width: ACCENT_WIDTH,
        height: boxHeight,
        color: ACCENT_COLOR,
      });
      lines.forEach((line, index) => {
        page.drawText(line, {
          x: boxLeft + ACCENT_WIDTH + PADDING_X,
          y: boxTop - PADDING_Y - size * 0.75 - index * lineHeight,
          size,
          font,
          color: TEXT_COLOR,
        });
      });
      // The whole box links to the DOI.
      const link = document.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [boxLeft, boxBottom, boxRight, boxTop],
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(`https://doi.org/${doi}`) },
      });
      page.node.addAnnot(document.context.register(link));
      writeFileSync(path, await document.save({ useObjectStreams: false }));
      return `${size}pt, ${band === freeBands[0] ? 'bottom' : 'top'}`;
    }
  throw new Error(
    `${path}: the notice does not fit below or above the first-page text even at ${MIN_FONT_SIZE}pt`,
  );
}

const source = readFileSync('src/data/papers.bib', 'utf8');
const { entries } = parse(source, { english: [] });

for (const entry of entries) {
  const pdfRel = entry.fields.pdf;
  if (!pdfRel || /^https?:\/\//.test(pdfRel)) continue;
  const path = `dist/assets/pdf/${pdfRel}`;
  let paragraphs = noticeFor(entry);
  if (!paragraphs) {
    console.log(`skipped ${pdfRel}: no notice needed for this publisher`);
    continue;
  }
  if (!existsSync(path)) throw new Error(`${path} missing; run astro build first`);
  const doi = unLatex(entry.fields.doi);
  const page1 = await readFirstPage(readFileSync(path));
  if (page1.text.toLowerCase().includes(doi.toLowerCase())) {
    console.log(`skipped ${pdfRel}: first page already contains the DOI`);
    continue;
  }
  // Some IEEE camera-readies already print the copyright notice, just without
  // the DOI (“to be added once issued”); then only the DOI is missing.
  if (page1.text.includes('Personal use of this material is permitted')) {
    paragraphs = [`The published version is available at: https://doi.org/${doi}`];
  }
  const placement = await stamp(path, paragraphs, doi, page1);
  console.log(`stamped ${pdfRel} (${placement})`);
}
