// @ts-check
import { satteri } from '@astrojs/markdown-satteri';
import { defineConfig } from 'astro/config';

import { callouts } from './src/lib/callouts.ts';

export default defineConfig({
  site: 'https://fuchss.org',
  // Apache2 serves the gh-pages directory as-is, so emit <route>/index.html and
  // keep the trailing-slash URLs the old Jekyll build published.
  trailingSlash: 'always',
  build: { format: 'directory' },
  redirects: {
    // The /conferences/ index is gone; the paper pages it listed are reached
    // from /publications/ and the homepage now.
    '/_pages/conferences/': '/publications/',
  },
  markdown: {
    // Astro's own processor, named only to add the `> [!NOTE]` callouts.
    processor: satteri({ mdastPlugins: [callouts] }),
    shikiConfig: { theme: 'github-dark-default', wrap: true },
  },
  devToolbar: { enabled: false },
});
