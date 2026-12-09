// Renders each card set in cards/<set>/index.html to PNG files in cards/<set>/out/.
// Runs on GitHub Actions (Chrome is preinstalled on ubuntu-latest runners).
// No local machine involved: the workflow runs this file and commits the PNGs back to the repo.
//
// Korean font bootstrap (added 2026-12-09):
// the runner has no Korean font, so Korean text rendered as tofu boxes (□).
// Before rendering we (1) install Noto CJK system fonts, (2) download Pretendard +
// Noto Serif KR, (3) register them via fontconfig so generic families resolve to them,
// and (4) inject @font-face into every page. A font report is printed to the log.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;

const CANDIDATE_BROWSERS = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].filter(Boolean);

const FONT_DIR = path.join(os.tmpdir(), 'kr-fonts');
const CDN = {
  pretendard: 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/woff2',
  notoSerif: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-kr@5.0.0/files',
};
const WEB_FONTS = [
  { family: 'Pretendard', file: 'Pretendard-Regular.woff2', weight: 400, url: `${CDN.pretendard}/Pretendard-Regular.woff2` },
  { family: 'Pretendard', file: 'Pretendard-Medium.woff2', weight: 500, url: `${CDN.pretendard}/Pretendard-Medium.woff2` },
  { family: 'Pretendard', file: 'Pretendard-SemiBold.woff2', weight: 600, url: `${CDN.pretendard}/Pretendard-SemiBold.woff2` },
  { family: 'Pretendard', file: 'Pretendard-Bold.woff2', weight: 700, url: `${CDN.pretendard}/Pretendard-Bold.woff2` },
  { family: 'Pretendard', file: 'Pretendard-ExtraBold.woff2', weight: 800, url: `${CDN.pretendard}/Pretendard-ExtraBold.woff2` },
  { family: 'Noto Serif KR', file: 'noto-serif-kr-400.woff2', weight: 400, url: `${CDN.notoSerif}/noto-serif-kr-korean-400-normal.woff2` },
  { family: 'Noto Serif KR', file: 'noto-serif-kr-600.woff2', weight: 600, url: `${CDN.notoSerif}/noto-serif-kr-korean-600-normal.woff2` },
];

async function findBrowser() {
  for (const candidate of CANDIDATE_BROWSERS) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // keep looking
    }
  }
  throw new Error('No Chrome/Chromium binary found. Checked: ' + CANDIDATE_BROWSERS.join(', '));
}

function installSystemFonts() {
  try {
    execSync('sudo apt-get update -qq', { stdio: 'inherit', timeout: 240000 });
    execSync('sudo apt-get install -y -qq fonts-noto-cjk fonts-noto-cjk-extra', {
      stdio: 'inherit',
      timeout: 300000,
    });
    console.log('system fonts: fonts-noto-cjk installed');
  } catch (error) {
    console.log('WARN system font install failed (continuing with web fonts):', error.message);
  }
}

async function downloadWebFonts() {
  await fs.mkdir(FONT_DIR, { recursive: true });
  let ok = 0;
  for (const font of WEB_FONTS) {
    const target = path.join(FONT_DIR, font.file);
    try {
      const res = await fetch(font.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 10000) throw new Error(`suspiciously small: ${buf.length} bytes`);
      await fs.writeFile(target, buf);
      ok += 1;
    } catch (error) {
      console.log(`WARN font download failed: ${font.family} ${font.weight} — ${error.message}`);
    }
  }
  console.log(`web fonts: ${ok}/${WEB_FONTS.length} downloaded to ${FONT_DIR}`);
}

function registerFontconfigAliases() {
  const home = os.homedir();
  const confDir = path.join(home, '.config', 'fontconfig');
  const confPath = path.join(confDir, 'fonts.conf');
  const sansAliases = ['sans-serif', 'system-ui', '-apple-system', 'Helvetica', 'Helvetica Neue', 'Arial', 'Inter', 'Roboto', 'Segoe UI'];
  const serifAliases = ['serif', 'Georgia', 'Times New Roman'];
  const aliasRules = (names, family) =>
    names
      .map(
        (name) => `  <match target="pattern">
    <test qual="any" name="family"><string>${name}</string></test>
    <edit name="family" mode="assign" binding="strong"><string>${family}</string></edit>
  </match>`,
      )
      .join('\n');
  const xml = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
${aliasRules(sansAliases, 'Pretendard')}
${aliasRules(serifAliases, 'Noto Serif CJK KR')}
</fontconfig>
`;
  return (async () => {
    try {
      await fs.mkdir(confDir, { recursive: true });
      await fs.writeFile(confPath, xml);
      execSync('fc-cache -f', { stdio: 'inherit', timeout: 120000 });
      console.log('fontconfig: aliases registered (sans→Pretendard, serif→Noto Serif CJK KR)');
    } catch (error) {
      console.log('WARN fontconfig aliases failed:', error.message);
    }
  })();
}

function koreanFontInventory() {
  try {
    const out = execSync("fc-list :lang=ko family | sort -u | head -12", {
      encoding: 'utf8',
      timeout: 60000,
    }).trim();
    console.log('fontconfig korean families:', out.replace(/\n/g, ' | ') || '(none)');
  } catch (error) {
    console.log('WARN fc-list failed:', error.message);
  }
}

function fontFaceCss() {
  return WEB_FONTS.map(
      (font) =>
        `@font-face{font-family:'${font.family}';font-style:normal;font-weight:${font.weight};font-display:block;src:url('file://${path.join(
          FONT_DIR,
          font.file,
        )}') format('woff2');}`,
    )
    .join('\n');
}

async function bootstrapFonts() {
  installSystemFonts();
  await downloadWebFonts();
  await registerFontconfigAliases();
  koreanFontInventory();
}

async function listCardSets(root) {
  const isFile = (p) => fs.stat(p).then((st) => st.isFile()).catch(() => false);
  const collect = async (dir, depth) => {
    const hasStatic = await isFile(path.join(dir, 'index.html'));
    const hasMotion = await isFile(path.join(dir, 'motion.html'));
    if (hasStatic || hasMotion) return [dir];
    if (depth <= 0) return [];
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const nested = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      nested.push(...(await collect(path.join(dir, entry.name), depth - 1)));
    }
    return nested;
  };
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const sets = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    // A set is a folder with index.html/motion.html; a group folder (e.g. cards/fridge-menu-v2/a)
    // is scanned one level deeper so direction subfolders each render on their own.
    sets.push(...(await collect(path.join(root, entry.name), 1)));
  }
  return sets.sort();
}

// ── Motion cards ─────────────────────────────────────────────────────────────
// A set may ship `motion.html` next to `index.html`. That page is expected to
// expose window.__seek(tMs) which sets every animated element to its state at
// tMs, and optionally window.__DURATION (ms) and window.__FPS. We step through
// time, screenshot each frame, and encode with ffmpeg — deterministic output,
// no realtime capture, no dropped frames.
const DEFAULT_MOTION_MS = 4000;
const DEFAULT_FPS = 30;

// The ubuntu-latest image does not ship ffmpeg in PATH, so install it on first use.
let ffmpegReady = false;
function ensureFfmpeg() {
  if (ffmpegReady) return 'ffmpeg';
  try {
    execSync('ffmpeg -version', { stdio: 'ignore', timeout: 30000 });
    ffmpegReady = true;
    return 'ffmpeg';
  } catch {
    console.log('ffmpeg: not found, installing via apt');
  }
  try {
    execSync('sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg', { stdio: 'inherit', timeout: 420000 });
    ffmpegReady = true;
    return 'ffmpeg';
  } catch (error) {
    console.log('WARN ffmpeg install failed:', error.message);
    return null;
  }
}

async function renderMotion(browser, setDir) {
  const motionPath = path.join(setDir, 'motion.html');
  try {
    await fs.access(motionPath);
  } catch {
    return null;
  }

  // Optional motion.json: {"width":1080,"height":1920,"duration":4000,"fps":30}
  let conf = {};
  try {
    conf = JSON.parse(await fs.readFile(path.join(setDir, 'motion.json'), 'utf8'));
  } catch {
    // no per-set config, use defaults (4:5 card size)
  }
  const width = Number(conf.width) || CARD_WIDTH;
  const height = Number(conf.height) || CARD_HEIGHT;

  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.goto('file://' + path.resolve(motionPath), { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: fontFaceCss() });
  await page.evaluate(async () => {
    const loads = [];
    for (const font of ["400 40px 'Pretendard'", "700 40px 'Pretendard'", "800 40px 'Pretendard'"]) {
      loads.push(document.fonts.load(font, '한글'));
    }
    await Promise.all(loads);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  });

  const meta = await page.evaluate(() => ({
    seek: typeof window.__seek === 'function',
    duration: Number(window.__DURATION) || null,
    fps: Number(window.__FPS) || null,
  }));
  if (!meta.seek) {
    console.log('WARN motion: motion.html has no window.__seek(t) — skipping video for', setDir);
    await page.close();
    return null;
  }

  const duration = Number(conf.duration) || meta.duration || DEFAULT_MOTION_MS;
  const fps = Number(conf.fps) || meta.fps || DEFAULT_FPS;
  const frameCount = Math.round((duration / 1000) * fps);
  const frameDir = path.join(os.tmpdir(), 'motion-' + path.basename(setDir));
  await fs.rm(frameDir, { recursive: true, force: true });
  await fs.mkdir(frameDir, { recursive: true });

  for (let i = 0; i < frameCount; i += 1) {
    const t = Math.round((i * 1000) / fps);
    await page.evaluate((ms) => window.__seek(ms), t);
    const file = path.join(frameDir, `frame_${String(i).padStart(4, '0')}.png`);
    await page.screenshot({ path: file, type: 'png', clip: { x: 0, y: 0, width, height } });
  }
  await page.close();

  const outDir = path.join(setDir, 'out');
  await fs.mkdir(outDir, { recursive: true });
  const mp4 = path.join(outDir, 'motion.mp4');
  const ffmpeg = ensureFfmpeg();
  if (!ffmpeg) {
    await page.close().catch(() => {});
    return null;
  }
  // H.264 + yuv420p + faststart so Instagram and browsers accept it as-is.
  try {
    execSync(
      `${ffmpeg} -y -loglevel error -framerate ${fps} -i "${path.join(frameDir, 'frame_%04d.png')}" ` +
        `-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -movflags +faststart "${mp4}"`,
      { stdio: 'inherit', timeout: 600000 },
    );
  } catch (error) {
    console.log('WARN ffmpeg encode failed:', error.message);
    return null;
  }
  const stat = await fs.stat(mp4);
  console.log(`motion: ${path.relative(process.cwd(), mp4)} ${frameCount} frames @${fps}fps, ${(stat.size / 1024).toFixed(0)}KB`);
  return mp4;
}

const HEADLINE_SELECTOR = 'h1, h2, .h-xl, .h-statement, .h-display, .title';

// Per-set font proof: what the CSS asks for, whether that family is really present
// (width probe + document.fonts.check), and which font files Chrome actually used
// (CDP CSS.getPlatformFontsForNode). Needed because document.fonts.check alone can
// answer true for a family the page never resolved.
async function fontProof(page, selector = HEADLINE_SELECTOR) {
  const computed = await page.evaluate((sel) => {
    const cards = [...document.querySelectorAll('[data-card]')];
    const perCard = cards.map((card, i) => {
      const el = card.querySelector(sel) || card.querySelector('p, div');
      if (!el) return { card: i + 1, element: null };
      const cs = getComputedStyle(el);
      const probe = document.createElement('span');
      probe.textContent = '한글 가나다';
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.fontWeight} 100px ${cs.fontFamily}`;
      document.body.appendChild(probe);
      const width = Math.round(probe.getBoundingClientRect().width);
      probe.remove();
      const families = cs.fontFamily.split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
      const checks = {};
      for (const f of families.slice(0, 4)) {
        try { checks[f] = document.fonts.check(`${cs.fontWeight} 100px "${f}"`, '한글 가나다'); } catch { checks[f] = null; }
      }
      return { card: i + 1, text: el.textContent.trim().slice(0, 40), family: cs.fontFamily, weight: cs.fontWeight, probeWidth100px: width, fontChecks: checks };
    });
    const loaded = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    return { perCard, loaded };
  }, selector);

  let actual = [];
  try {
    const client = await page.createCDPSession();
    await client.send('DOM.enable');
    await client.send('CSS.enable');
    const { root } = await client.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await client.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-card]' });
    for (const [i, nodeId] of nodeIds.entries()) {
      const { nodeId: headId } = await client.send('DOM.querySelector', { nodeId, selector });
      if (!headId) continue;
      try {
        const info = await client.send('CSS.getPlatformFontsForNode', { nodeId: headId });
        actual.push({ card: i + 1, fonts: info.fonts.map((f) => ({ family: f.familyName, glyphs: f.glyphCount, custom: f.isCustomFont })) });
      } catch (error) {
        actual.push({ card: i + 1, error: error.message });
      }
    }
    await client.detach();
  } catch (error) {
    actual = [{ error: error.message }];
  }
  return { ...computed, actual };
}

async function renderSet(browser, setDir, reportFonts) {
  const page = await browser.newPage();
  await page.setViewport({ width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1 });
  const fileUrl = 'file://' + path.resolve(setDir, 'index.html');
  await page.goto(fileUrl, { waitUntil: 'networkidle0' });

  // Inject Korean web fonts, then wait for them to actually load.
  await page.addStyleTag({ content: fontFaceCss() });
  await page.evaluate(async () => {
    const loads = [];
    for (const font of [
      "400 40px 'Pretendard'",
      "500 40px 'Pretendard'",
      "700 40px 'Pretendard'",
      "800 40px 'Pretendard'",
      "400 40px 'Noto Serif KR'",
    ]) {
      loads.push(document.fonts.load(font, '한글'));
    }
    await Promise.all(loads);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  });

  const fontReport = await fontProof(page);
  console.log('font report ' + JSON.stringify({ set: path.basename(setDir), ...fontReport }));

  await new Promise((r) => setTimeout(r, 300));

  const cards = await page.$$('[data-card]');
  const outDir = path.join(setDir, 'out');
  await fs.mkdir(outDir, { recursive: true });

  if (cards.length === 0) {
    // One whole-page card.
    const png = path.join(outDir, '01.png');
    await page.screenshot({ path: png, type: 'png', clip: { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT } });
    await page.close();
    return [png];
  }

  const written = [];
  for (let i = 0; i < cards.length; i += 1) {
    const name = `${String(i + 1).padStart(2, '0')}.png`;
    const png = path.join(outDir, name);
    await cards[i].screenshot({ path: png, type: 'png' });
    written.push(png);
  }
  await page.close();
  return written;
}

const root = 'cards';
const setDirs = await listCardSets(root);
if (setDirs.length === 0) {
  console.log('No card sets found under cards/*/index.html — nothing to render.');
  process.exit(0);
}

await bootstrapFonts();

const browser = await puppeteer.launch({
  executablePath: await findBrowser(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});

let total = 0;
for (const [index, setDir] of setDirs.entries()) {
  const hasStatic = await fs
    .stat(path.join(setDir, 'index.html'))
    .then((st) => st.isFile())
    .catch(() => false);
  if (hasStatic) {
    const files = await renderSet(browser, setDir, index === 0);
    total += files.length;
    for (const file of files) console.log('rendered', file);
  }
  try {
    const video = await renderMotion(browser, setDir);
    if (video) {
      total += 1;
      console.log('rendered', video);
    }
  } catch (error) {
    console.log('WARN motion failed for', setDir, '—', error.message);
  }
}
await browser.close();
console.log(`done: ${setDirs.length} set(s), ${total} image(s)`);
