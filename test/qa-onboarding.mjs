import http from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/workspace/tunnel-game/node_modules/playwright');
const ROOT = resolve(new URL('..', import.meta.url).pathname);
const SRC = join(ROOT, 'src');
const SHOTS = join(ROOT, 'qa-captures');
mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const rel = ((req.url || '/').split('?')[0] === '/') ? 'index.html' : req.url.split('?')[0].replace(/^\/+/, '');
  const full = join(SRC, rel);
  if (!existsSync(full)) { res.writeHead(404); res.end('Not Found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(full)] || 'application/octet-stream' });
  res.end(readFileSync(full));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, headless: true, args: ['--no-sandbox', '--disable-gpu-sandbox'] });

const errors = [];
const results = [];
function check(label, cond, detail) {
  results.push((cond ? 'PASS ' : 'FAIL ') + label + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
  if (!cond) errors.push(label + ' ' + (detail !== undefined ? JSON.stringify(detail) : ''));
}

async function tap(page, x, y) { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(30); await page.mouse.up(); }

// Real drag: press on tray stack, move in steps, release over target (the dragged stack is lifted 46px above the pointer)
async function dragStack(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + (to.x - from.x) * i / 10, from.y + (to.y + 46 - from.y) * i / 10);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

async function runBlind(label, width, height, scale) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, isMobile: label === 'iphone' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('[' + label + ' console.error] ' + m.text()); });
  page.on('pageerror', (e) => errors.push('[' + label + ' pageerror] ' + e.message));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);

  // 1) Cold start -> Level 1 guided onboarding
  await tap(page, ...(await page.$eval('#playBtn', (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })));
  await page.waitForTimeout(500);
  const tut = await page.evaluate(() => window.__HEXA_QA__.getTutorial());
  check(label + ' cold-start tutorial active', tut.active && tut.bannerVisible && tut.cue, tut);
  const words = tut.text.trim().split(/\s+/).length;
  check(label + ' cue is 4-7 words', words >= 4 && words <= 7, tut.text);
  const bannerBox = await page.$eval('#onboardingBanner', (b) => { const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(label + ' cue inside viewport', bannerBox.l >= 0 && bannerBox.t >= 0 && bannerBox.r <= bannerBox.vw && bannerBox.b <= bannerBox.vh, bannerBox);
  check(label + ' ? How to Play visible', await page.isVisible('#hudHelpBtn'));
  await page.screenshot({ path: join(SHOTS, label + '-07-tutorial-coldstart.png') });

  // How to Play modal opens and closes
  await page.click('#hudHelpBtn');
  await page.waitForTimeout(250);
  check(label + ' How to Play modal opens', await page.isVisible('#helpModal'));
  await page.screenshot({ path: join(SHOTS, label + '-08-how-to-play.png') });
  await page.click('#helpGotItBtn');
  await page.waitForTimeout(200);
  check(label + ' How to Play modal closes', !(await page.isVisible('#helpModal')));

  // 3) Invalid tap: tap board with no stack selected
  let info = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
  const emptyCell = info.cells.find((c) => c.empty);
  await tap(page, emptyCell.x, emptyCell.y);
  await page.waitForTimeout(150);
  info = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
  check(label + ' invalid tap (board, no selection) shows hint', info.invalidVisible && info.invalidHint && info.moves === 0, { text: info.bannerText, moves: info.moves });
  await page.screenshot({ path: join(SHOTS, label + '-09-invalid-tap.png') });
  await page.waitForTimeout(2000);

  // Invalid tap: select a tray stack, then tap an occupied cell
  const occ = info.cells.find((c) => c.occupied);
  const slot0 = info.tray.find((t) => t.filled);
  if (occ && slot0) {
    await tap(page, slot0.x, slot0.y);
    await tap(page, occ.x, occ.y);
    await page.waitForTimeout(150);
    const i2 = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
    check(label + ' invalid tap (occupied cell) shows hint', i2.invalidVisible && i2.moves === 0, { text: i2.bannerText });
    await page.waitForTimeout(2000);
  }

  // 2) Real tap/drag playthrough to win Level 1
  let steps = 0;
  let tutorialClearedAt = null;
  while (steps < 60) {
    info = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
    if (info.won || info.lost) break;
    if (info.hammerCharge >= 100) { await page.$eval('#anvilWaveBtn', (b) => b.click()); await page.waitForTimeout(250); steps++; continue; }
    if (!info.best) break;
    if (steps % 2 === 0) {
      await dragStack(page, info.best.tray, info.best.target);
    } else {
      await tap(page, info.best.tray.x, info.best.tray.y);
      await tap(page, info.best.target.x, info.best.target.y);
    }
    steps++;
    await page.waitForTimeout(220);
    if (tutorialClearedAt === null) {
      const t = await page.evaluate(() => window.__HEXA_QA__.getTutorial());
      const bi = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
      if (!t.active && bi.moves >= 2) tutorialClearedAt = bi.moves;
    }
  }
  info = await page.evaluate(() => window.__HEXA_QA__.getBoardInfo());
  check(label + ' Level 1 won by real pointer input', info.won, { steps, score: info.score, lost: info.lost });
  check(label + ' tutorial cleared after 2 moves', tutorialClearedAt === 2, tutorialClearedAt);
  await page.waitForTimeout(800);
  check(label + ' win modal visible', await page.isVisible('#resultModal'));
  const coinsText = await page.textContent('#resultCoins');
  await page.screenshot({ path: join(SHOTS, label + '-10-level1-win.png') });

  await page.click("#resultPrimaryBtn");
  await page.waitForTimeout(700);
  // interstitial not possible in level 1-3; guard anyway
  const lvlTitle = (await page.textContent('#hudLevelTitle')).trim();
  check(label + ' Next loads Level 2', lvlTitle === 'FORGE 2' && !(await page.isVisible('#resultModal')), lvlTitle);

  // 4) Power-up, shop, restore, persistence
  await page.click('#boosterRefreshBtn');
  await page.waitForTimeout(250);
  await page.click('#hudShopPill');
  await page.waitForTimeout(300);
  check(label + ' shop opens', await page.isVisible('#shopModal'));
  await page.click('#restoreBtn');
  await page.waitForTimeout(400);
  const restoreStatus = await page.textContent('#shopStatus');
  check(label + ' restore purchases responds', /restore|purchase/i.test(restoreStatus || ''), restoreStatus);
  await page.click('#closeShopBtn');
  await page.waitForTimeout(200);
  const coinsBefore = await page.textContent('#hudCoins');
  const progressBefore = await page.evaluate(() => localStorage.getItem('hexaforge_progress_v1'));
  const tutorialSeen = await page.evaluate(() => localStorage.getItem('hexaforge_tutorial_seen_v1'));
  check(label + ' tutorialSeen persisted', tutorialSeen === '1', tutorialSeen);

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const coinsAfter = await page.textContent('#homeCoins');
  const homeLevel = await page.textContent('#playBtnLabel');
  check(label + ' coins persist across reload', coinsAfter.trim() === coinsBefore.trim(), { coinsBefore, coinsAfter, coinsText });
  check(label + ' Level 2 unlocked persists across reload', /2/.test(homeLevel), { homeLevel, progressBefore });

  // Returning player: Level 1 replay does not nag with tutorial
  await page.evaluate(() => window.__HEXA_QA__.startLevel(1, false));
  await page.waitForTimeout(300);
  const t2 = await page.evaluate(() => window.__HEXA_QA__.getTutorial());
  check(label + ' returning player not nagged', !t2.active, t2);


  // Level 2-3 early tips, idle nudge, instant Next Level
  for (const lv of [2, 3]) {
    await page.evaluate((n) => window.__HEXA_QA__.startLevel(n, false), lv);
    await page.waitForTimeout(300);
    const b = await page.evaluate(() => window.__HEXA_QA__.getBanner());
    const wc = b.text.trim().split(/\s+/).length;
    check(label + ' level ' + lv + ' early tip visible (4-7 words)', b.visible && wc >= 4 && wc <= 7, b);
    await page.screenshot({ path: join(SHOTS, label + '-1' + lv + '-level' + lv + '-tip.png') });
  }
  await page.evaluate(() => window.__HEXA_QA__.startLevel(4, false));
  await page.waitForTimeout(11000);
  const idle = await page.evaluate(() => ({ idle: window.__HEXA_QA__.getIdleNudge(), b: window.__HEXA_QA__.getBanner() }));
  check(label + ' idle nudge after pause', idle.idle && idle.b.visible, idle);
  await page.screenshot({ path: join(SHOTS, label + '-14-idle-nudge.png') });

  await ctx.close();
}

await runBlind('iphone', 440, 956, 3);
await runBlind('ipad', 1032, 1376, 2);
await browser.close();
server.close();
console.log(results.join('\n'));
if (errors.length) { console.error('FAILURES:', errors); process.exit(1); }
console.log('BLIND TAP-TO-WIN QA PASSED');
