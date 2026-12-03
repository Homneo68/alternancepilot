// Rendu du réel : capture image par image de index.html (1080×1920, 30 i/s) puis encodage MP4.
//   node render.mjs                 → reel-bts-mco-ndrc.mp4
//   node render.mjs --stills 1.5,6  → images fixes aux instants donnés (contrôle visuel)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(here, 'index.html')).href + '?render';
const arg = n => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : null; };
const framesDir = arg('--frames') || path.join(here, '.frames');
const out = arg('--out') || path.join(here, 'reel-bts-mco-ndrc.mp4');
const WORKERS = 4;

const browser = await chromium.launch();
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  return page;
};

if (arg('--stills')) {
  const page = await open();
  mkdirSync(framesDir, { recursive: true });
  for (const t of arg('--stills').split(',').map(Number)) {
    await page.evaluate(t => window.seek(t), t);
    await page.screenshot({ path: path.join(framesDir, `still_${t.toFixed(2)}.png`) });
  }
  // Contrôle : rien ne doit dépasser de la zone sûre (ni du cadre)
  const report = await page.evaluate(() => [...document.querySelectorAll('.scene')].map(s => {
    window.seek(s._end - 0.05);   // état final de la scène
    const els = [...s.querySelectorAll('.safe *, .half *, .center *')].filter(e => !e.closest('svg') && !e.matches('.strip, .beam'));
    const b = els.map(e => e.getBoundingClientRect());
    const wrapped = [...s.querySelectorAll('.missions li, .strip')].filter(e => e.scrollWidth > e.clientWidth + 1 || (e.matches('li') && e.offsetHeight > 140)).length;
    return `${s.id}: bas=${Math.round(Math.max(0, ...b.map(r => r.bottom)))} droite=${Math.round(Math.max(0, ...b.map(r => r.right)))} débordements=${wrapped}`;
  }));
  console.log(report.join('\n'), '\n(limites : bas ≤ 1490, droite ≤ 1000)');
  await browser.close();
  process.exit(0);
}

rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
const probe = await open();
const { TOTAL, FPS } = await probe.evaluate(() => ({ TOTAL: window.TOTAL, FPS: window.FPS }));
await probe.close();
const N = Math.round(TOTAL * FPS);
console.log(`${TOTAL.toFixed(2)} s → ${N} images`);

let next = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const page = await open();
  for (let f; (f = next++) < N;) {
    await page.evaluate(t => window.seek(t), f / FPS);
    await page.screenshot({ path: path.join(framesDir, `f_${String(f).padStart(5, '0')}.png`) });
  }
  await page.close();
}));
await browser.close();

// H.264 + piste audio muette (AAC) : format attendu par Instagram
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error',
  '-framerate', String(FPS), '-i', path.join(framesDir, 'f_%05d.png'),
  '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
const code = await new Promise(r => ff.on('close', r));
if (code === 0) rmSync(framesDir, { recursive: true, force: true });
console.log(code === 0 ? `OK → ${out}` : `ffmpeg a échoué (${code})`);
process.exit(code);
