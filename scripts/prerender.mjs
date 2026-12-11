#!/usr/bin/env node
/**
 * Post-build prerender script for test-archive.com
 * Generates static HTML for all routes so Google can index without JS rendering.
 *
 * Usage: node scripts/prerender.mjs
 * Runs after `vite build` — reads dist/, launches local server, saves rendered HTML.
 */

import { createServer } from 'http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, '..', 'dist');
const PORT = 45678;

const testSlugs = [
  'rice-purity', 'political-compass-test', 'bdsm-test', 'love-language-test',
  'attachment-style-test', 'big-five-test', 'enneagram-test', '16-personality-test',
  'moral-alignment-test', 'introvert-extrovert-test', 'emotional-intelligence-test',
  'career-aptitude-test', 'communication-style-test', 'love-compatibility-test',
  'self-esteem-test', 'anxiety-calm-test', 'mental-age-test', 'dark-triad-test',
  'toxic-trait-test', 'cps-test', 'reaction-time-test', 'wpm-test',
];

const guideSlugs = [
  'rice-purity-score-meaning', 'average-rice-purity-score',
  'political-compass-quadrants-explained', 'left-vs-right-political-spectrum',
  'what-is-mental-age', 'big-five-vs-16-personalities',
];

// Only prerender test pages + info pages (NOT result pages — they need localStorage)
const routes = [
  '/',
  '/about/',
  '/privacy/',
  '/terms/',
  '/contact/',
  '/guides/',
  '/stats/',
  '/embed-a-test/',
  ...testSlugs.map(s => `/test/${s}/`),
  ...guideSlugs.map(s => `/guides/${s}/`),
];

// Vercel serves dist/404.html with a real 404 status. Rendering the React
// NotFound route here keeps the branded experience without turning unknown
// URLs into soft 404s through a catch-all rewrite.
const notFoundRoute = '/__not-found__/';

// Simple static file server for dist/
function startServer() {
  const mimeTypes = {
    '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
    '.woff2': 'font/woff2', '.woff': 'font/woff',
  };

  const indexHtml = readFileSync(join(DIST, 'index.html'), 'utf-8');

  const server = createServer((req, res) => {
    let filePath = join(DIST, req.url === '/' ? 'index.html' : req.url);

    // Try exact file, then with .html, then index.html (SPA fallback)
    if (!existsSync(filePath)) {
      filePath = join(DIST, 'index.html');
    }

    try {
      const ext = filePath.match(/\.[^.]+$/)?.[0] || '.html';
      const content = readFileSync(filePath);
      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(indexHtml);
    }
  });

  return new Promise(resolve => server.listen(PORT, () => resolve(server)));
}

async function prerender() {
  console.log(`[prerender] Starting server on port ${PORT}...`);
  const server = await startServer();

  let browser;

  // 1) @sparticuz/chromium — Linux only (Vercel/AWS Lambda build env)
  if (process.platform === 'linux') {
    try {
      const chromium = await import('@sparticuz/chromium');
      const puppeteerCore = await import('puppeteer-core');
      const execPath = await chromium.default.executablePath();
      console.log(`[prerender] Using @sparticuz/chromium: ${execPath}`);
      browser = await puppeteerCore.default.launch({
        args: chromium.default.args,
        defaultViewport: chromium.default.defaultViewport,
        executablePath: execPath,
        headless: true,
      });
    } catch (err) {
      console.warn(`[prerender] @sparticuz/chromium failed (${err.message}), falling back...`);
    }
  }

  // 2) Regular puppeteer with its bundled browser (local dev)
  if (!browser) {
    try {
      const puppeteer = await import('puppeteer');
      console.log('[prerender] Using regular puppeteer');
      browser = await puppeteer.default.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      });
    } catch (err) {
      console.warn(`[prerender] Bundled puppeteer browser failed (${err.message}), trying system Chrome...`);
    }
  }

  // 3) System-installed Chrome/Edge via puppeteer channel (Windows/macOS dev machines)
  if (!browser) {
    for (const channel of ['chrome', 'msedge']) {
      try {
        const puppeteer = await import('puppeteer');
        browser = await puppeteer.default.launch({ headless: 'new', channel });
        console.log(`[prerender] Using system browser channel: ${channel}`);
        break;
      } catch { /* try next channel */ }
    }
  }

  if (!browser) {
    console.error('[prerender] No browser found. Run: npx puppeteer browsers install chrome');
    server.close();
    process.exit(1);
  }

  let success = 0;
  let failed = 0;

  for (const route of routes) {
    try {
      const page = await browser.newPage();
      await page.goto(`http://localhost:${PORT}${route}`, {
        waitUntil: 'networkidle0',
        timeout: 15000,
      });

      // Wait for React Helmet to inject meta tags
      await page.waitForFunction(() => {
        const title = document.querySelector('title');
        return title && !title.textContent.includes('Fun Personality Tests');
      }, { timeout: 5000 }).catch(() => {});

      let html = await page.content();

      // Clean up: remove scripts that break hydration, keep meta tags
      // Add data-prerendered attribute so client can detect
      html = html.replace('<html', '<html data-prerendered="true"');

      // Write to dist
      const outDir = join(DIST, route);
      const outFile = join(outDir, 'index.html');
      mkdirSync(outDir, { recursive: true });
      writeFileSync(outFile, html, 'utf-8');

      success++;
      process.stdout.write(`\r[prerender] ${success + failed}/${routes.length} — ${route}`);
      await page.close();
    } catch (err) {
      failed++;
      console.error(`\n[prerender] FAILED: ${route} — ${err.message}`);
    }
  }

  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${PORT}${notFoundRoute}`, {
      waitUntil: 'networkidle0',
      timeout: 15000,
    });
    let html = await page.content();
    html = html.replace('<html', '<html data-prerendered="true"');
    writeFileSync(join(DIST, '404.html'), html, 'utf-8');
    await page.close();
    console.log('[prerender] Generated branded 404.html');
  } catch (err) {
    failed++;
    console.error(`\n[prerender] FAILED: 404.html ??${err.message}`);
  }

  await browser.close();
  server.close();

  console.log(`\n[prerender] Done! ${success} success, ${failed} failed out of ${routes.length} routes.`);
}

prerender().catch(err => {
  console.error('[prerender] Fatal error:', err);
  process.exit(1);
});
