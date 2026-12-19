import http from 'node:http';
import { readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/workspace/tunnel-game/node_modules/playwright');

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const SRC = join(ROOT, 'src');
const SHOTS = join(ROOT, 'qa-captures');
const ICON_DEST = join(ROOT, 'ios-app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = join(SRC, rel);
  if (!existsSync(full)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(full)] || 'application/octet-stream' });
  res.end(readFileSync(full));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox'],
});

const errors = [];
const failedRequests = [];

async function renderAppIcon() {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  await page.setContent(`<!DOCTYPE html>
  <html><body style="margin:0;padding:0;overflow:hidden;background:#0B0812;">
  <canvas id="c" width="1024" height="1024"></canvas>
  <script>
    const c = document.getElementById('c');
    const ctx = c.getContext('2d');

    // Full-bleed obsidian & molten forge radial backdrop (no alpha, no baked corners)
    const bg = ctx.createRadialGradient(512, 460, 40, 512, 512, 740);
    bg.addColorStop(0, '#3C2232');
    bg.addColorStop(0.45, '#1D1226');
    bg.addColorStop(1, '#09060E');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Warm molten furnace glow behind center
    const glow = ctx.createRadialGradient(512, 560, 30, 512, 560, 440);
    glow.addColorStop(0, 'rgba(255, 138, 28, 0.58)');
    glow.addColorStop(0.55, 'rgba(220, 62, 16, 0.22)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1024, 1024);

    function hexPts(cx, cy, r, ys) {
      const p = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        p.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) * ys });
      }
      return p;
    }
    function poly(pts) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    }
    function drawPrism(cx, cy, r, h, cHi, cMid, cLo, sL, sC, sR, rim) {
      const ys = 0.72;
      const top = hexPts(cx, cy - h, r, ys);
      const bot = hexPts(cx, cy, r, ys);
      const sides = [sR, sC, sL];
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(top[i].x, top[i].y);
        ctx.lineTo(top[i+1].x, top[i+1].y);
        ctx.lineTo(bot[i+1].x, bot[i+1].y);
        ctx.lineTo(bot[i].x, bot[i].y);
        ctx.closePath();
        ctx.fillStyle = sides[i];
        ctx.fill();
      }
      poly(top);
      const g = ctx.createLinearGradient(cx - r, cy - h - r * ys, cx + r, cy - h + r * ys);
      g.addColorStop(0, cHi);
      g.addColorStop(0.5, cMid);
      g.addColorStop(1, cLo);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = rim;
      ctx.lineWidth = 6;
      ctx.stroke();

      poly(hexPts(cx, cy - h, r * 0.74, ys));
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Back-left Sapphire stack
    for (let i = 0; i < 3; i++) {
      drawPrism(292, 540 - i * 44, 155, 46, '#D4EEFF', '#44AEFF', '#145FC4', '#1E74D8', '#1253A8', '#092D63', '#A8DCFF');
    }
    // Back-right Emerald stack
    for (let i = 0; i < 3; i++) {
      drawPrism(732, 540 - i * 44, 155, 46, '#C8FFE4', '#32E891', '#0D9A55', '#15A863', '#0C7D47', '#064A29', '#9AFFCE');
    }
    // Front-center towering Molten Amber stack
    for (let i = 0; i < 5; i++) {
      drawPrism(512, 745 - i * 48, 200, 50, '#FFF4B8', '#FFC145', '#D96B0C', '#D46D0D', '#B45208', '#782E04', '#FFE594');
    }

    // Forged steel hammer emblem (head + handle) centered on top amber hex
    ctx.save();
    ctx.translate(512, 466);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    // Handle
    ctx.fillStyle = '#33203A';
    ctx.strokeStyle = '#FFE594';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(-24, 18, 48, 128, 14);
    ctx.fill();
    ctx.stroke();
    // Hammer head
    ctx.fillStyle = '#221428';
    ctx.strokeStyle = '#FFF3BD';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-84, -36);
    ctx.lineTo(84, -36);
    ctx.lineTo(110, 0);
    ctx.lineTo(80, 32);
    ctx.lineTo(-80, 32);
    ctx.lineTo(-110, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Glowing molten sparks
    const sparks = [[210,240,14],[830,220,16],[180,740,12],[855,730,14],[512,175,18],[370,210,10],[660,195,11]];
    for (const [sx, sy, sr] of sparks) {
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr * 2.2);
      sg.addColorStop(0, '#FFF8D6');
      sg.addColorStop(0.4, '#FFB830');
      sg.addColorStop(1, 'rgba(255,110,10,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sr * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  </script></body></html>`);
  const iconPath = join(SHOTS, 'app-icon-1024.png');
  await page.screenshot({ path: iconPath, type: 'png' });
  copyFileSync(iconPath, ICON_DEST);
  await page.close();
  console.log('Rendered 1024x1024 App Icon ->', iconPath);
}

async function runDeviceQA(label, width, height, scale) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    hasTouch: true,
    isMobile: label === 'iphone',
  });
  const page = await ctx.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label} console.error] ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[${label} pageerror] ${err.message}`));
  page.on('requestfailed', (req) => failedRequests.push(`[${label} reqfail] ${req.url()}`));

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(350);

  // 1) Home screen
  await page.screenshot({ path: join(SHOTS, `${label}-01-home.png`) });

  // 2) Level 1 gameplay
  await page.click('#playBtn');
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, `${label}-02-gameplay-lvl1.png`) });

  // Execute real moves via QA hook to test placement, cascade & persistence
  await page.evaluate(() => {
    window.__HEXA_QA__.playBestMove();
    window.__HEXA_QA__.playBestMove();
  });
  await page.waitForTimeout(450);

  // 3) Level 3 with Slag Tiles + Molten Anvil Wave FX
  await page.evaluate(() => {
    window.__HEXA_QA__.startLevel(3, false);
    window.__HEXA_QA__.playBestMove();
    window.__HEXA_QA__.chargeAndTriggerWave();
  });
  await page.waitForTimeout(180);
  await page.screenshot({ path: join(SHOTS, `${label}-03-slag-anvil-lvl3.png`) });

  // 4) Daily Forge
  await page.evaluate(() => {
    window.__HEXA_QA__.startLevel(5, true);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, `${label}-04-daily.png`) });

  // 5) Win Combo Modal
  await page.evaluate(() => {
    window.__HEXA_QA__.showWinDemo();
  });
  await page.waitForTimeout(550);
  await page.screenshot({ path: join(SHOTS, `${label}-05-win-combo.png`) });

  // 6) Forge Shop Modal (StoreKit 2 IAPs + Free Ad Card)
  await page.evaluate(() => {
    window.__HEXA_QA__.closeModals();
    window.__HEXA_QA__.openShop();
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, `${label}-06-shop.png`) });

  await ctx.close();
  console.log(`Captured 6 ${label} screenshots (${width * scale}x${height * scale})`);
}

await renderAppIcon();
await runDeviceQA('iphone', 440, 956, 3);   // 1320 x 2868 (6.9" iPhone)
await runDeviceQA('ipad', 1032, 1376, 2);   // 2064 x 2752 (13" iPad)

await browser.close();
server.close();

if (errors.length || failedRequests.length) {
  console.error('QA ERRORS:', errors, failedRequests);
  process.exit(1);
}
console.log('PLAYWRIGHT QA PASSED: 0 console errors, 0 failed requests!');
