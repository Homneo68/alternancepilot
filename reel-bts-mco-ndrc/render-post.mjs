// Rendu du post Instagram 4:5 : post.html → post-bts-mco-ndrc.png (1080×1350).
//   node render-post.mjs
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(here, 'post-bts-mco-ndrc.png');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, 'post.html')).href);
await page.evaluate(() => document.fonts.ready);

// Contrôle : aucun texte ne doit être coupé ni sortir de son bloc
const issues = await page.evaluate(() => [...document.querySelectorAll('#post *')]
  .filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
  .map(e => `${e.tagName.toLowerCase()}.${e.className} « ${e.textContent.trim().slice(0, 30)} »`));
console.log(issues.length ? 'Débordements :\n' + issues.join('\n') : 'Aucun débordement');

await page.locator('#post').screenshot({ path: out });
await browser.close();
console.log('OK →', out);
