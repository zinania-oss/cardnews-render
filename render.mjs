// Renders each card set in cards/<set>/index.html to PNG files in cards/<set>/out/.
// Runs on GitHub Actions (Chrome is preinstalled on ubuntu-latest runners).
// No local machine involved: the workflow runs this file and commits the PNGs back to the repo.

import fs from 'node:fs/promises';
import path from 'node:path';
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

async function listCardSets(root) {
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const sets = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    try {
      const stat = await fs.stat(path.join(dir, 'index.html'));
      if (stat.isFile()) sets.push(dir);
    } catch {
      // no index.html in this folder
    }
  }
  return sets.sort();
}

async function renderSet(browser, setDir) {
  const page = await browser.newPage();
  await page.setViewport({ width: CARD_WIDTH, height: CARD_HEIGHT, deviceScaleFactor: 1 });
  const fileUrl = 'file://' + path.resolve(setDir, 'index.html');
  await page.goto(fileUrl, { waitUntil: 'networkidle0' });
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
  });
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

const browser = await puppeteer.launch({
  executablePath: await findBrowser(),
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
});

let total = 0;
for (const setDir of setDirs) {
  const files = await renderSet(browser, setDir);
  total += files.length;
  for (const file of files) console.log('rendered', file);
}
await browser.close();
console.log(`done: ${setDirs.length} set(s), ${total} image(s)`);
