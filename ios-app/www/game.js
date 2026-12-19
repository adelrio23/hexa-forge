// ---------------------------------------------------------------------------
// Hexa Forge — 3D Isometric Hexa Stack & Merge Renderer + Controller
// Obsidian, molten amber, emerald & sapphire forged metal aesthetic.
// ---------------------------------------------------------------------------

import {
  INGOT_COLORS,
  MERGE_THRESHOLD,
  HAMMER_CHARGE_MAX,
  getLevelConfig,
  createLevelState,
  placeTrayStack,
  triggerForgeHammerWave,
  applyHammerSmash,
  applyTrayRefresh,
  topColor,
  topRunLength,
  findBestMove,
  canPlaceAt,
} from './puzzle.js';
import * as Audio from './audio.js';
import { Ads } from './ads.js';
import * as IAP from './iap.js';

const SAVE_KEY = 'hexaforge_progress_v1';
const TUTORIAL_KEY = 'hexaforge_tutorial_seen_v1';

function isTutorialSeen() {
  try { return localStorage.getItem(TUTORIAL_KEY) === '1'; } catch { return false; }
}
function markTutorialSeen() {
  try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch {}
}

let tutorialActive = false;
let tutorialReplay = false;
let invalidFx = null;
let invalidHintUntil = 0;

let lastActionAt = 0;
let idleNudge = false;
const IDLE_NUDGE_MS = 8000;

function notePlayerAction() {
  lastActionAt = performance.now();
  if (idleNudge) { idleNudge = false; syncHUD(); }
}

function getTutorialMove() {
  if (!state || state.won || state.lost || mode !== 'game') return null;
  const guided = tutorialActive && state.moves < 2;
  if (!guided && !idleNudge) return null;
  const bm = findBestMove(state);
  return bm && state.tray[bm.slot] ? bm : null;
}

// Idle nudge: if the player pauses, gently re-spotlight a strong move.
setInterval(() => {
  if (mode !== 'game' || !state || state.won || state.lost || drag || idleNudge) return;
  if (!shopModal.classList.contains('hidden') || !settingsModal.classList.contains('hidden')) return;
  const help = document.getElementById('helpModal');
  if (help && !help.classList.contains('hidden')) return;
  if (performance.now() - lastActionAt >= IDLE_NUDGE_MS) {
    idleNudge = true;
    syncHUD();
  }
}, 1000);

function showInvalidFeedback(msg, cell, pt) {
  const now = performance.now();
  let x = pt ? pt.x : layout.boardCx;
  let y = pt ? pt.y : layout.boardCy;
  if (cell) { const pos = axialToScreen(cell.q, cell.r); x = pos.x; y = pos.y; }
  invalidFx = { key: cell ? cell.key : null, x, y, start: now, until: now + 650 };
  invalidHintUntil = now + 1900;
  el.onboardingText.textContent = msg;
  el.onboardingBanner.classList.remove('hidden', 'tutorial-cue');
  el.onboardingBanner.classList.remove('invalid-hint');
  void el.onboardingBanner.offsetWidth;
  el.onboardingBanner.classList.add('invalid-hint');
  Audio.playError();
  triggerShake(4, 0.18);
  setTimeout(() => { if (performance.now() >= invalidHintUntil - 5) syncHUD(); }, 1950);
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { level: 1, bestScore: 0, dailyDoneDate: '' };
    return { level: 1, bestScore: 0, dailyDoneDate: '', ...JSON.parse(raw) };
  } catch {
    return { level: 1, bestScore: 0, dailyDoneDate: '' };
  }
}

function saveProgress() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch {}
}

let progress = loadProgress();
let mode = 'home'; // 'home' | 'game'
let state = null;
let armedBooster = null; // null | 'hammer'
let selectedTraySlot = -1;
let drag = null; // { slot, x, y, hoverKey, startX, startY, moved }
let animLock = false;
let lastResultReward = 25;
let resultDoubled = false;

// Visual FX state
const embers = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 0.6180339) % 1,
  y: (i * 0.3712) % 1,
  r: 1.2 + (i % 4) * 0.7,
  vy: 0.015 + (i % 5) * 0.006,
  drift: (i % 2 === 0 ? 1 : -1) * (0.006 + (i % 3) * 0.004),
  phase: i * 1.1,
}));
const particles = [];
const shockwaves = [];
const floaters = [];
const flyingIngots = [];
const temperBeams = [];
let shakeTime = 0;
let shakeMag = 0;
let timeSec = 0;

// Layout metrics (CSS pixels)
let W = 440;
let H = 956;
let dpr = 1;
let layout = {
  boardCx: 220,
  boardCy: 420,
  hexR: 34,
  yScale: 0.72,
  ingotH: 7.5,
  trayY: 740,
  traySlots: [
    { x: 100, y: 740, r: 52 },
    { x: 220, y: 740, r: 52 },
    { x: 340, y: 740, r: 52 },
  ],
};

// DOM references
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const homeScreen = document.getElementById('homeScreen');
const gameScreen = document.getElementById('gameScreen');
const shopModal = document.getElementById('shopModal');
const settingsModal = document.getElementById('settingsModal');
const resultModal = document.getElementById('resultModal');
const toastEl = document.getElementById('toast');

const el = {
  homeCoins: document.getElementById('homeCoins'),
  homeBestLevel: document.getElementById('homeBestLevel'),
  homeBestScore: document.getElementById('homeBestScore'),
  playBtnLabel: document.getElementById('playBtnLabel'),
  hudLevelTitle: document.getElementById('hudLevelTitle'),
  hudScore: document.getElementById('hudScore'),
  hudCoins: document.getElementById('hudCoins'),
  hudIngotText: document.getElementById('hudIngotText'),
  hudIngotBar: document.getElementById('hudIngotBar'),
  hudSlagCard: document.getElementById('hudSlagCard'),
  hudSlagText: document.getElementById('hudSlagText'),
  hudSlagBar: document.getElementById('hudSlagBar'),
  hudHammerText: document.getElementById('hudHammerText'),
  hudHammerBar: document.getElementById('hudHammerBar'),
  anvilWaveBtn: document.getElementById('anvilWaveBtn'),
  onboardingBanner: document.getElementById('onboardingBanner'),
  onboardingText: document.getElementById('onboardingText'),
  boosterHammerBtn: document.getElementById('boosterHammerBtn'),
  boosterRefreshBtn: document.getElementById('boosterRefreshBtn'),
  boosterSurgeBtn: document.getElementById('boosterSurgeBtn'),
  boosterHammerBadge: document.getElementById('boosterHammerBadge'),
  boosterRefreshBadge: document.getElementById('boosterRefreshBadge'),
  boosterSurgeBadge: document.getElementById('boosterSurgeBadge'),
  shopCoins: document.getElementById('shopCoins'),
  shopHammers: document.getElementById('shopHammers'),
  shopSurges: document.getElementById('shopSurges'),
  shopList: document.getElementById('shopList'),
  shopStatus: document.getElementById('shopStatus'),
  toggleSoundBtn: document.getElementById('toggleSoundBtn'),
  toggleHapticsBtn: document.getElementById('toggleHapticsBtn'),
  resultBadge: document.getElementById('resultBadge'),
  resultTitle: document.getElementById('resultTitle'),
  resultScore: document.getElementById('resultScore'),
  resultCombo: document.getElementById('resultCombo'),
  resultCoins: document.getElementById('resultCoins'),
  resultDoubleBtn: document.getElementById('resultDoubleBtn'),
  resultPrimaryBtn: document.getElementById('resultPrimaryBtn'),
  resultPrimaryLabel: document.getElementById('resultPrimaryLabel'),
  resultSecondaryBtn: document.getElementById('resultSecondaryBtn'),
};

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2200);
}

// ---------------------------------------------------------------------------
// Geometry & Responsive Layout (6.9" iPhone & 13" iPad portrait-first)
// ---------------------------------------------------------------------------

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeLayout();
}

function computeLayout() {
  const safeTop = Math.max(18, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0);
  const safeBot = Math.max(14, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom')) || 0);

  const hudTopH = safeTop + (W >= 720 ? 156 : 148);
  const hudBotH = safeBot + (W >= 720 ? 106 : 92);
  const trayH = Math.min(168, Math.max(122, H * 0.165));

  const boardTop = hudTopH + 14;
  const boardBot = H - hudBotH - trayH - 12;
  const availH = Math.max(220, boardBot - boardTop);
  const availW = Math.min(W - 28, 860);

  // Determine bounding span of current board shape (in axial hex units)
  let minX = -2.5, maxX = 2.5, minY = -2.5, maxY = 2.5;
  if (state) {
    minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
    for (const c of state.cells.values()) {
      const ux = Math.sqrt(3) * (c.q + c.r / 2);
      const uy = 1.5 * c.r;
      if (ux < minX) minX = ux;
      if (ux > maxX) maxX = ux;
      if (uy < minY) minY = uy;
      if (uy > maxY) maxY = uy;
    }
  }
  const spanX = (maxX - minX) + 2.2;
  const spanY = ((maxY - minY) + 2.6) * 0.72;

  const hexR = Math.max(24, Math.min(72, availW / spanX, availH / (spanY + 1.15)));
  const yScale = 0.72;
  const ingotH = Math.max(5.5, hexR * 0.215);

  const boardCx = W * 0.5;
  const boardCy = boardTop + availH * 0.54;

  const trayY = H - hudBotH - trayH * 0.46;
  const traySpan = Math.min(W - 44, 600);
  const slotStep = traySpan / 3;
  const slotR = Math.min(58, slotStep * 0.44);

  layout = {
    boardCx,
    boardCy,
    hexR,
    yScale,
    ingotH,
    trayY,
    trayH,
    traySpan,
    traySlots: [
      { x: W * 0.5 - slotStep, y: trayY, r: slotR },
      { x: W * 0.5, y: trayY, r: slotR },
      { x: W * 0.5 + slotStep, y: trayY, r: slotR },
    ],
  };
}

function axialToScreen(q, r) {
  const x = layout.boardCx + layout.hexR * Math.sqrt(3) * (q + r / 2);
  const y = layout.boardCy + layout.hexR * 1.5 * r * layout.yScale;
  return { x, y };
}

function hitTestCell(px, py) {
  if (!state) return null;
  let best = null;
  let bestD = layout.hexR * 0.96;
  for (const cell of state.cells.values()) {
    const pos = axialToScreen(cell.q, cell.r);
    const dx = px - pos.x;
    const dy = (py - pos.y) / layout.yScale;
    const d = Math.hypot(dx, dy);
    if (d < bestD) {
      bestD = d;
      best = cell;
    }
  }
  return best;
}

function hitTestTray(px, py) {
  for (let i = 0; i < 3; i++) {
    const s = layout.traySlots[i];
    if (Math.hypot(px - s.x, py - s.y) <= s.r * 1.15) return i;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// 3D Isometric Forged Hex Drawing Helpers
// ---------------------------------------------------------------------------

function hexVerts(cx, cy, r, yScale) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30); // pointy-top
    pts.push({
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a) * yScale,
    });
  }
  return pts;
}

function tracePoly(pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawForgedSocket(cx, cy, r, yScale, highlight = 0) {
  const outer = hexVerts(cx, cy, r * 0.95, yScale);
  const inner = hexVerts(cx, cy + 1.5, r * 0.83, yScale);

  // Socket extruded rim shadow
  const rimBot = hexVerts(cx, cy + 5, r * 0.95, yScale);
  tracePoly(rimBot);
  ctx.fillStyle = 'rgba(5, 3, 10, 0.72)';
  ctx.fill();

  // Metallic outer bevel
  tracePoly(outer);
  const rimGrad = ctx.createLinearGradient(cx - r, cy - r * yScale, cx + r, cy + r * yScale);
  if (highlight > 0) {
    rimGrad.addColorStop(0, '#FFE38E');
    rimGrad.addColorStop(0.5, '#FF9624');
    rimGrad.addColorStop(1, '#7A2E08');
  } else {
    rimGrad.addColorStop(0, '#493A5C');
    rimGrad.addColorStop(0.5, '#2A2037');
    rimGrad.addColorStop(1, '#150F1E');
  }
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Recessed obsidian well
  tracePoly(inner);
  const wellGrad = ctx.createRadialGradient(cx, cy + 3, 2, cx, cy, r * 0.88);
  if (highlight > 0) {
    wellGrad.addColorStop(0, `rgba(255, 168, 46, ${0.32 + highlight * 0.25})`);
    wellGrad.addColorStop(1, '#1A1122');
  } else {
    wellGrad.addColorStop(0, '#1B1426');
    wellGrad.addColorStop(1, '#0D0914');
  }
  ctx.fillStyle = wellGrad;
  ctx.fill();

  ctx.strokeStyle = highlight > 0 ? 'rgba(255, 224, 130, 0.85)' : 'rgba(255, 210, 150, 0.14)';
  ctx.lineWidth = highlight > 0 ? 2 : 1;
  ctx.stroke();
}

function drawSlagBlock(cx, cy, r, yScale, hp, maxHp) {
  const blockH = r * 0.56;
  const topPts = hexVerts(cx, cy - blockH, r * 0.86, yScale);
  const botPts = hexVerts(cx, cy, r * 0.86, yScale);

  // Drop shadow
  tracePoly(hexVerts(cx, cy + 4, r * 0.9, yScale));
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fill();

  // 3 visible front basalt faces (indices 0->1, 1->2, 2->3)
  const faceColors = ['#3B2E47', '#2A2033', '#1B1422'];
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(topPts[i].x, topPts[i].y);
    ctx.lineTo(topPts[i + 1].x, topPts[i + 1].y);
    ctx.lineTo(botPts[i + 1].x, botPts[i + 1].y);
    ctx.lineTo(botPts[i].x, botPts[i].y);
    ctx.closePath();
    ctx.fillStyle = faceColors[i];
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 136, 36, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Top basalt face
  tracePoly(topPts);
  const topG = ctx.createLinearGradient(cx - r, cy - blockH - r * 0.5, cx + r, cy - blockH + r * 0.5);
  topG.addColorStop(0, '#5A4A68');
  topG.addColorStop(0.55, '#34293F');
  topG.addColorStop(1, '#1E1726');
  ctx.fillStyle = topG;
  ctx.fill();
  ctx.strokeStyle = '#FF912E';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Pulsing molten cracks inside the slag crust
  const pulse = 0.65 + 0.35 * Math.sin(timeSec * 3.8 + cx * 0.05);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 174, 48, ${pulse})`;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.shadowColor = '#FF6A00';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.36, cy - blockH - r * 0.14);
  ctx.lineTo(cx - r * 0.04, cy - blockH + r * 0.02);
  ctx.lineTo(cx + r * 0.32, cy - blockH - r * 0.18);
  ctx.moveTo(cx - r * 0.04, cy - blockH + r * 0.02);
  ctx.lineTo(cx + r * 0.12, cy - blockH + r * 0.26);
  ctx.stroke();
  ctx.restore();

  // Slag armor pips (1 or 2 glowing amber rivets)
  const pipCount = Math.max(1, hp);
  for (let p = 0; p < pipCount; p++) {
    const px = cx + (p - (pipCount - 1) / 2) * 10;
    const py = cy - blockH - r * 0.28;
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE082';
    ctx.fill();
    ctx.strokeStyle = '#7A2700';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

function drawIngotPrism(cx, cy, r, yScale, thickness, colorObj, isTop = false) {
  const topPts = hexVerts(cx, cy - thickness, r, yScale);
  const botPts = hexVerts(cx, cy, r, yScale);

  // Extruded front 3 facets (0->1 right-front, 1->2 bottom-front, 2->3 left-front)
  const sides = [colorObj.sideR, colorObj.sideC, colorObj.sideL];
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(topPts[i].x, topPts[i].y);
    ctx.lineTo(topPts[i + 1].x, topPts[i + 1].y);
    ctx.lineTo(botPts[i + 1].x, botPts[i + 1].y);
    ctx.lineTo(botPts[i].x, botPts[i].y);
    ctx.closePath();
    ctx.fillStyle = sides[i];
    ctx.fill();
  }

  // Subtle horizontal seam line at bottom of each ingot so individual stacked slabs read crisply
  ctx.beginPath();
  ctx.moveTo(botPts[0].x, botPts[0].y);
  ctx.lineTo(botPts[1].x, botPts[1].y);
  ctx.lineTo(botPts[2].x, botPts[2].y);
  ctx.lineTo(botPts[3].x, botPts[3].y);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (isTop) {
    // Rich beveled metallic top face
    tracePoly(topPts);
    const g = ctx.createLinearGradient(cx - r * 0.8, cy - thickness - r * yScale, cx + r * 0.8, cy - thickness + r * yScale);
    g.addColorStop(0, colorObj.topHi);
    g.addColorStop(0.45, colorObj.top);
    g.addColorStop(1, colorObj.topLo);
    ctx.fillStyle = g;
    ctx.fill();

    // Inner bevel facet highlight
    const innerTop = hexVerts(cx, cy - thickness, r * 0.72, yScale);
    tracePoly(innerTop);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Outer specular rim
    tracePoly(topPts);
    ctx.strokeStyle = colorObj.rim;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

function drawIngotStack(cx, cy, r, yScale, ingotH, stack, showBadge = true, liftShadow = false) {
  if (!stack || !stack.length) return;
  const tileR = r * 0.84;

  // Ground contact shadow
  tracePoly(hexVerts(cx, cy + (liftShadow ? 16 : 3.5), tileR * (liftShadow ? 1.06 : 1.02), yScale));
  ctx.fillStyle = liftShadow ? 'rgba(0, 0, 0, 0.48)' : 'rgba(0, 0, 0, 0.44)';
  ctx.fill();

  for (let i = 0; i < stack.length; i++) {
    const colorObj = INGOT_COLORS[stack[i] % INGOT_COLORS.length];
    const yOff = cy - i * ingotH;
    drawIngotPrism(cx, yOff, tileR, yScale, ingotH + 0.6, colorObj, i === stack.length - 1);
  }

  // Embossed run count badge on tall or near-10 stacks
  if (showBadge) {
    const run = topRunLength(stack);
    if (run >= 3) {
      const topY = cy - stack.length * ingotH;
      const hot = run >= 7;
      ctx.save();
      ctx.font = `700 ${Math.round(Math.max(11, r * 0.34))}px Fredoka, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hot ? 'rgba(42, 12, 2, 0.88)' : 'rgba(12, 8, 20, 0.72)';
      const bw = run >= 10 ? 28 : 22;
      const bh = 17;
      ctx.beginPath();
      ctx.roundRect(cx - bw / 2, topY - bh / 2, bw, bh, 8);
      ctx.fill();
      if (hot) {
        ctx.strokeStyle = '#FFE38E';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.fillStyle = hot ? '#FFE694' : '#FFF7E6';
      ctx.fillText(String(run), cx, topY + 0.5);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Particles, Shockwaves, Temper Beams & Floaters
// ---------------------------------------------------------------------------

function spawnSparks(x, y, colorHex, count = 18, speed = 170) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const sp = speed * (0.45 + Math.random() * 0.75);
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 45,
      r: 2.2 + Math.random() * 3.4,
      color: i % 3 === 0 ? '#FFF3BD' : colorHex,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
    });
  }
}

function spawnShockwave(x, y, color, maxR = 110) {
  shockwaves.push({ x, y, r: 14, maxR, color, life: 0.52, maxLife: 0.52 });
}

function spawnFloater(x, y, text, color = '#FFE694', size = 20) {
  floaters.push({ x, y, text, color, size, life: 0.95, maxLife: 0.95 });
}

function triggerShake(mag = 7, dur = 0.25) {
  shakeMag = Math.max(shakeMag, mag);
  shakeTime = Math.max(shakeTime, dur);
}

// ---------------------------------------------------------------------------
// Event Script Playback (Visual & Audio Juice)
// ---------------------------------------------------------------------------

function playEvents(events) {
  if (!events || !events.length) return;
  let delay = 0;

  for (const ev of events) {
    if (ev.type === 'place') {
      const cell = state.cells.get(ev.key);
      if (cell) {
        const pos = axialToScreen(cell.q, cell.r);
        Audio.playPlace();
        spawnSparks(pos.x, pos.y - 10, '#FFC145', 8, 95);
      }
    } else if (ev.type === 'flip') {
      const fromCell = state.cells.get(ev.fromKey);
      const toCell = state.cells.get(ev.toKey);
      if (fromCell && toCell) {
        const p1 = axialToScreen(fromCell.q, fromCell.r);
        const p2 = axialToScreen(toCell.q, toCell.r);
        const stepDelay = delay;
        const cObj = INGOT_COLORS[ev.color % INGOT_COLORS.length];
        flyingIngots.push({
          x1: p1.x, y1: p1.y - 18,
          x2: p2.x, y2: p2.y - 22,
          color: cObj,
          t: -stepDelay,
          dur: 0.22,
          soundPlayed: false,
          stepIdx: Math.round(stepDelay / 0.08),
        });
        delay += 0.075;
      }
    } else if (ev.type === 'merge') {
      const cell = state.cells.get(ev.key);
      if (cell) {
        const pos = axialToScreen(cell.q, cell.r);
        const cObj = INGOT_COLORS[ev.color % INGOT_COLORS.length];
        const dMs = Math.round(delay * 1000);
        setTimeout(() => {
          Audio.playMerge(ev.combo);
          spawnShockwave(pos.x, pos.y - 16, cObj.top, layout.hexR * 2.5);
          spawnSparks(pos.x, pos.y - 22, cObj.top, 24, 210);
          const label = ev.combo >= 2 ? `+${ev.count}  ${ev.combo}X FORGE!` : `+${ev.count} FORGED!`;
          spawnFloater(pos.x, pos.y - 38, label, '#FFE89E', ev.combo >= 2 ? 22 : 19);
          triggerShake(ev.combo >= 2 ? 7 : 4, 0.2);

          if (ev.tempered && ev.tempered.length) {
            for (const t of ev.tempered) {
              const sc = state && state.cells.get(t.key);
              if (sc) {
                const sp = axialToScreen(sc.q, sc.r);
                temperBeams.push({ x1: pos.x, y1: pos.y - 16, x2: sp.x, y2: sp.y - 14, life: 0.42, maxLife: 0.42 });
                Audio.playSlagCrack();
                spawnSparks(sp.x, sp.y - 16, '#FF8A1F', 18, 190);
                spawnFloater(sp.x, sp.y - 34, t.remainingSlag === 0 ? 'SLAG CLEARED!' : 'SLAG CRACKED!', '#9AFFCE', 15);
              }
            }
          }
          syncHUD();
        }, dMs);
        delay += 0.16;
      }
    } else if (ev.type === 'anvil_wave') {
      const ep = state.cells.get(ev.epicenterKey);
      const pos = ep ? axialToScreen(ep.q, ep.r) : { x: layout.boardCx, y: layout.boardCy };
      Audio.playAnvilSlam();
      triggerShake(13, 0.38);
      spawnShockwave(pos.x, pos.y - 10, '#FFB830', layout.hexR * 4.4);
      spawnShockwave(pos.x, pos.y - 10, '#FF542E', layout.hexR * 3.1);
      spawnSparks(pos.x, pos.y - 14, '#FFC145', 42, 290);
      spawnFloater(pos.x, pos.y - 52, `MOLTEN ANVIL +${ev.ingotsAwarded}!`, '#FFF2A8', 24);
      for (const cl of ev.cleared) {
        const c = state.cells.get(cl.key);
        if (c) {
          const cp = axialToScreen(c.q, c.r);
          spawnSparks(cp.x, cp.y - 12, cl.slagCleared ? '#FF8A1F' : INGOT_COLORS[cl.color].top, 14, 175);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Rendering Loop
// ---------------------------------------------------------------------------

function drawBackground() {
  // Deep obsidian forge backdrop with warm molten furnace underglow
  const bg = ctx.createRadialGradient(W * 0.5, H * 0.44, 24, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
  bg.addColorStop(0, '#2B1B2E');
  bg.addColorStop(0.42, '#171022');
  bg.addColorStop(1, '#08060E');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle warm furnace hearth glow behind the lower board
  const hearth = ctx.createRadialGradient(W * 0.5, H * 0.58, 10, W * 0.5, H * 0.58, W * 0.62);
  hearth.addColorStop(0, 'rgba(255, 118, 28, 0.17)');
  hearth.addColorStop(0.55, 'rgba(200, 62, 16, 0.06)');
  hearth.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hearth;
  ctx.fillRect(0, 0, W, H);

  // Floating golden ember motes
  for (const e of embers) {
    const px = ((e.x + Math.sin(timeSec * 0.7 + e.phase) * 0.025) % 1 + 1) % 1 * W;
    const py = ((e.y - timeSec * e.vy) % 1 + 1) % 1 * H;
    const alpha = 0.22 + 0.35 * (0.5 + 0.5 * Math.sin(timeSec * 2.4 + e.phase));
    ctx.beginPath();
    ctx.arc(px, py, e.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 186, 74, ${alpha})`;
    ctx.fill();
  }
}

function drawHomeBackdropHexes() {
  // Decorative subtle 3D forged hexes floating behind the home screen edges
  const deco = [
    { x: W * 0.14, y: H * 0.26, c: 2, n: 3 },
    { x: W * 0.86, y: H * 0.28, c: 1, n: 4 },
    { x: W * 0.16, y: H * 0.78, c: 0, n: 4 },
    { x: W * 0.84, y: H * 0.76, c: 3, n: 3 },
  ];
  ctx.save();
  ctx.globalAlpha = 0.34;
  for (let i = 0; i < deco.length; i++) {
    const d = deco[i];
    const bob = Math.sin(timeSec * 1.4 + i * 1.7) * 6;
    drawIngotStack(d.x, d.y + bob, 26, 0.72, 6, Array(d.n).fill(d.c), false, false);
  }
  ctx.restore();
}

function drawBoardAndTray() {
  if (!state) return;

  // 1) Forged Obsidian Pedestal Plate under the hex board
  ctx.save();
  const plateRx = layout.hexR * 4.55;
  const plateRy = layout.hexR * 4.25 * layout.yScale;
  const plateG = ctx.createRadialGradient(layout.boardCx, layout.boardCy, 20, layout.boardCx, layout.boardCy, plateRx);
  plateG.addColorStop(0, 'rgba(42, 28, 52, 0.78)');
  plateG.addColorStop(0.75, 'rgba(18, 12, 26, 0.82)');
  plateG.addColorStop(1, 'rgba(10, 6, 16, 0)');
  ctx.fillStyle = plateG;
  ctx.beginPath();
  ctx.ellipse(layout.boardCx, layout.boardCy + 6, plateRx, plateRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional Level 1 onboarding highlight on the best socket
  const tutMove = !drag ? getTutorialMove() : null;
  const hintKey = tutMove ? tutMove.key : null;

  // Sort cells back-to-front by screen y for true 3D occlusion
  const sortedCells = Array.from(state.cells.values()).sort((a, b) => (a.r - b.r) || (a.q - b.q));

  // 2) Draw all forged sockets first
  for (const cell of sortedCells) {
    const pos = axialToScreen(cell.q, cell.r);
    let hl = 0;
    if (drag && drag.hoverKey === cell.key && canPlaceAt(state, cell.key)) {
      hl = 1;
    } else if (hintKey === cell.key) {
      hl = 0.45 + 0.35 * Math.sin(timeSec * 4.2);
    } else if (armedBooster === 'hammer' && (cell.stack.length > 0 || cell.slag > 0)) {
      hl = 0.55 + 0.3 * Math.sin(timeSec * 5);
    }
    drawForgedSocket(pos.x, pos.y, layout.hexR, layout.yScale, hl);
  }

  // 3) Draw Slag blocks & 3D Ingot stacks in back-to-front painter's order
  for (const cell of sortedCells) {
    const pos = axialToScreen(cell.q, cell.r);
    if (cell.slag > 0) {
      drawSlagBlock(pos.x, pos.y, layout.hexR, layout.yScale, cell.slag, cell.maxSlag);
    } else if (cell.stack.length > 0) {
      drawIngotStack(pos.x, pos.y, layout.hexR, layout.yScale, layout.ingotH, cell.stack, true, false);
    }
  }

  // 4) Draw 3-Slot Forged Tray
  const trayW = layout.traySpan + 24;
  const trayH = Math.min(124, layout.trayH * 0.84);
  const trayX = W * 0.5 - trayW / 2;
  const trayTop = layout.trayY - trayH / 2;

  ctx.save();
  const tGrad = ctx.createLinearGradient(0, trayTop, 0, trayTop + trayH);
  tGrad.addColorStop(0, 'rgba(42, 31, 56, 0.92)');
  tGrad.addColorStop(1, 'rgba(18, 13, 26, 0.95)');
  ctx.fillStyle = tGrad;
  ctx.strokeStyle = 'rgba(255, 193, 69, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(trayX, trayTop, trayW, trayH, 24);
  ctx.fill();
  ctx.stroke();

  // Top metallic trim line
  ctx.strokeStyle = 'rgba(255, 240, 196, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(trayX + 20, trayTop + 2);
  ctx.lineTo(trayX + trayW - 20, trayTop + 2);
  ctx.stroke();
  ctx.restore();

  const trayHexR = Math.min(44, layout.hexR * 0.82);
  const trayIngotH = Math.max(5, trayHexR * 0.21);

  for (let i = 0; i < 3; i++) {
    const slot = layout.traySlots[i];
    const stack = state.tray[i];
    const isSelected = selectedTraySlot === i;
    const isDraggingThis = drag && drag.slot === i;

    // Recessed slot pedestal
    const tutSlot = tutMove && tutMove.slot === i && !isDraggingThis;
    drawForgedSocket(slot.x, slot.y + 10, trayHexR * 0.92, layout.yScale, isSelected ? 0.9 : tutSlot ? 0.55 + 0.35 * Math.sin(timeSec * 4.2) : 0);
    if (tutSlot && stack && stack.length) {
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 226, 130, ' + (0.55 + 0.4 * pulse) + ')';
      ctx.lineWidth = 3;
      ctx.shadowColor = '#FF9A2A';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.ellipse(slot.x, slot.y + 4, trayHexR * (1.25 + 0.06 * pulse), trayHexR * (1.25 + 0.06 * pulse) * layout.yScale + trayHexR * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (stack && stack.length && !isDraggingThis) {
      const bob = isSelected ? -6 + Math.sin(timeSec * 6) * 2.5 : 0;
      drawIngotStack(slot.x, slot.y + 10 + bob, trayHexR, layout.yScale, trayIngotH, stack, true, false);
    }
  }

  // 5) Draw Flying Flip-Arc Ingots
  for (let i = flyingIngots.length - 1; i >= 0; i--) {
    const f = flyingIngots[i];
    f.t += dtLast;
    if (f.t < 0) continue;
    if (!f.soundPlayed) {
      f.soundPlayed = true;
      Audio.playFlip(f.stepIdx);
    }
    const u = Math.min(1, f.t / f.dur);
    const x = f.x1 + (f.x2 - f.x1) * u;
    const y = f.y1 + (f.y2 - f.y1) * u - Math.sin(u * Math.PI) * 52;
    drawIngotPrism(x, y, layout.hexR * 0.78, layout.yScale, layout.ingotH * 1.1, f.color, true);
    if (u >= 1) flyingIngots.splice(i, 1);
  }

  // 6) Draw Molten Temper Beams (merge -> adjacent slag tile)
  for (let i = temperBeams.length - 1; i >= 0; i--) {
    const b = temperBeams[i];
    b.life -= dtLast;
    if (b.life <= 0) { temperBeams.splice(i, 1); continue; }
    const a = b.life / b.maxLife;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 204, 77, ${a})`;
    ctx.lineWidth = 4 + a * 4;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#FF6A00';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
    ctx.restore();
  }

  // 7) Draw Shockwaves
  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.life -= dtLast;
    if (sw.life <= 0) { shockwaves.splice(i, 1); continue; }
    const u = 1 - sw.life / sw.maxLife;
    const rad = sw.r + (sw.maxR - sw.r) * u;
    ctx.save();
    ctx.globalAlpha = 1 - u;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 5 * (1 - u) + 1.5;
    ctx.beginPath();
    ctx.ellipse(sw.x, sw.y, rad, rad * layout.yScale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 8) Draw Metallic Sparks
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dtLast;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy += 380 * dtLast;
    p.x += p.vx * dtLast;
    p.y += p.vy * dtLast;
    const a = Math.min(1, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * a + 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 9) Draw Dragged Stack elevated cleanly above finger
  if (drag && state.tray[drag.slot]) {
    const liftY = drag.y - 46;
    drawIngotStack(drag.x, liftY, layout.hexR * 0.96, layout.yScale, layout.ingotH, state.tray[drag.slot], true, true);
  }

  // 9b) Guided tutorial: pulsing target ring + animated forged pointer travelling tray -> socket
  if (tutMove && !drag) {
    const tc = state.cells.get(tutMove.key);
    if (tc) {
      const tp = axialToScreen(tc.q, tc.r);
      const src = layout.traySlots[tutMove.slot];
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 226, 130, ' + (0.6 + 0.4 * pulse) + ')';
      ctx.lineWidth = 3.5;
      ctx.shadowColor = '#FF9A2A';
      ctx.shadowBlur = 18;
      tracePoly(hexVerts(tp.x, tp.y, layout.hexR * (1.02 + 0.05 * pulse), layout.yScale));
      ctx.stroke();
      ctx.restore();

      const x1 = src.x, y1 = src.y - trayHexR * 1.6;
      const x2 = tp.x, y2 = tp.y - layout.hexR * 0.55;
      const cyc = (timeSec % 2.0) / 2.0;
      const u = Math.min(1, cyc / 0.78);
      const e = u * u * (3 - 2 * u);
      const px = x1 + (x2 - x1) * e;
      const py = y1 + (y2 - y1) * e - Math.sin(e * Math.PI) * 28;
      const fade = cyc > 0.78 ? Math.max(0, 1 - (cyc - 0.78) / 0.22) : 1;

      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([5, 9]);
      ctx.strokeStyle = '#FFE6A0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 40, x2, y2);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(px, py);
      ctx.shadowColor = '#FF7A1A';
      ctx.shadowBlur = 18;
      const rg = ctx.createRadialGradient(-5, -6, 2, 0, 0, 17);
      rg.addColorStop(0, '#FFF6C8');
      rg.addColorStop(0.55, '#FFB830');
      rg.addColorStop(1, '#D2600C');
      ctx.fillStyle = rg;
      ctx.strokeStyle = '#5A2304';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3A1604';
      ctx.beginPath();
      ctx.moveTo(-7, -4);
      ctx.lineTo(7, -4);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 9c) Invalid-tap marker
  if (invalidFx) {
    const now = performance.now();
    if (now > invalidFx.until) {
      invalidFx = null;
    } else {
      const u = (now - invalidFx.start) / (invalidFx.until - invalidFx.start);
      const sx = Math.sin(u * Math.PI * 6) * (1 - u) * 7;
      ctx.save();
      ctx.globalAlpha = 1 - u;
      ctx.strokeStyle = '#FF6A5A';
      ctx.lineWidth = 3.5;
      ctx.shadowColor = '#FF3A2A';
      ctx.shadowBlur = 14;
      if (invalidFx.key) {
        tracePoly(hexVerts(invalidFx.x + sx, invalidFx.y, layout.hexR * 0.98, layout.yScale));
      } else {
        ctx.beginPath();
        ctx.ellipse(invalidFx.x + sx, invalidFx.y, layout.hexR * 0.8, layout.hexR * 0.8 * layout.yScale, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  // 10) Draw Floating Forge Score / Combo Popups
  for (let i = floaters.length - 1; i >= 0; i--) {
    const fl = floaters[i];
    fl.life -= dtLast;
    if (fl.life <= 0) { floaters.splice(i, 1); continue; }
    const u = 1 - fl.life / fl.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - u) * 1.4);
    ctx.font = `700 ${fl.size}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(20, 8, 2, 0.88)';
    ctx.strokeText(fl.text, fl.x, fl.y - u * 44);
    ctx.fillStyle = fl.color;
    ctx.fillText(fl.text, fl.x, fl.y - u * 44);
    ctx.restore();
  }
}

let lastTs = 0;
let dtLast = 0.016;
function frame(ts) {
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  dtLast = dt;
  timeSec += dt;

  ctx.save();
  if (shakeTime > 0) {
    shakeTime = Math.max(0, shakeTime - dt);
    const sx = (Math.random() - 0.5) * 2 * shakeMag * (shakeTime / 0.3);
    const sy = (Math.random() - 0.5) * 2 * shakeMag * (shakeTime / 0.3);
    ctx.translate(sx, sy);
  }

  drawBackground();
  if (mode === 'home') {
    drawHomeBackdropHexes();
  } else {
    drawBoardAndTray();
  }
  ctx.restore();

  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Gameplay & UI Sync
// ---------------------------------------------------------------------------

function syncEconomyUI(econ = IAP.getEconomy()) {
  el.homeCoins.textContent = String(econ.coins);
  el.hudCoins.textContent = String(econ.coins);
  el.shopCoins.textContent = String(econ.coins);
  el.shopHammers.textContent = String(econ.hammers);
  el.shopSurges.textContent = String(econ.surges);

  el.boosterHammerBadge.textContent = econ.hammers > 0 ? String(econ.hammers) : `${IAP.ECONOMY_COSTS.hammerCoins}`;
  el.boosterRefreshBadge.textContent = econ.refreshes > 0 ? String(econ.refreshes) : `${IAP.ECONOMY_COSTS.refreshCoins}`;
  el.boosterSurgeBadge.textContent = econ.surges > 0 ? String(econ.surges) : `${IAP.ECONOMY_COSTS.surgeCoins}`;

  Ads.setAdsRemoved(!!econ.adsRemoved);
}

function syncHomeUI() {
  el.homeBestLevel.textContent = String(progress.level);
  el.homeBestScore.textContent = String(progress.bestScore);
  el.playBtnLabel.textContent = `PLAY FORGE ${progress.level}`;
}

function syncHUD() {
  if (!state) return;
  el.hudLevelTitle.textContent = state.config.title.toUpperCase();
  el.hudScore.textContent = `${state.score} PTS`;

  const ingPct = Math.min(100, Math.round((state.forgedIngots / state.config.targetIngots) * 100));
  el.hudIngotText.textContent = `${Math.min(state.forgedIngots, state.config.targetIngots)} / ${state.config.targetIngots}`;
  el.hudIngotBar.style.width = `${ingPct}%`;

  if (state.totalSlag > 0) {
    el.hudSlagCard.classList.remove('hidden');
    const cleared = state.totalSlag - state.slagRemaining;
    const slagPct = Math.round((cleared / state.totalSlag) * 100);
    el.hudSlagText.textContent = `${cleared} / ${state.totalSlag}`;
    el.hudSlagBar.style.width = `${slagPct}%`;
  } else {
    el.hudSlagCard.classList.add('hidden');
  }

  const hPct = Math.min(100, Math.round((state.hammerCharge / HAMMER_CHARGE_MAX) * 100));
  el.hudHammerText.textContent = hPct >= 100 ? 'READY!' : `${hPct}%`;
  el.hudHammerBar.style.width = `${hPct}%`;
  el.anvilWaveBtn.classList.toggle('ready', hPct >= 100);

  if (performance.now() < invalidHintUntil) {
    el.boosterHammerBtn.classList.toggle('armed', armedBooster === 'hammer');
    return;
  }
  el.onboardingBanner.classList.remove('invalid-hint', 'tutorial-cue');
  const tm = getTutorialMove();
  const earlyTip = !state.config.isDaily && state.moves <= 1 && (state.config.level === 2 || state.config.level === 3);
  if (tm) {
    el.onboardingBanner.classList.remove('hidden');
    el.onboardingBanner.classList.add('tutorial-cue');
    if (tutorialActive && state.moves < 2) {
      el.onboardingText.textContent = state.moves === 0
        ? 'Drag the glowing stack here'
        : 'Great! Place another glowing stack';
    } else {
      el.onboardingText.textContent = 'Try the glowing stack and socket';
    }
  } else if (armedBooster === 'hammer') {
    el.onboardingBanner.classList.remove('hidden');
    el.onboardingText.textContent = 'SMASH ARMED: Tap any stack or Slag Tile to shatter it!';
  } else if (earlyTip && state.config.level === 2) {
    el.onboardingBanner.classList.remove('hidden');
    el.onboardingBanner.classList.add('tutorial-cue');
    el.onboardingText.textContent = 'Merge beside Slag to crack it';
  } else if (earlyTip && state.config.level === 3) {
    el.onboardingBanner.classList.remove('hidden');
    el.onboardingBanner.classList.add('tutorial-cue');
    el.onboardingText.textContent = 'Fill the Anvil meter to slam';
  } else {
    el.onboardingBanner.classList.add('hidden');
  }

  el.boosterHammerBtn.classList.toggle('armed', armedBooster === 'hammer');
}

function startLevel(levelNum, isDaily = false) {
  const cfg = getLevelConfig(levelNum, isDaily);
  state = createLevelState(cfg);
  armedBooster = null;
  selectedTraySlot = -1;
  drag = null;
  invalidFx = null;
  invalidHintUntil = 0;
  tutorialActive = !isDaily && cfg.level === 1 && (!isTutorialSeen() || tutorialReplay);
  tutorialReplay = false;
  idleNudge = false;
  lastActionAt = performance.now();
  mode = 'game';

  homeScreen.classList.remove('active');
  gameScreen.classList.add('active');
  resultModal.classList.add('hidden');
  settingsModal.classList.add('hidden');

  computeLayout();
  syncHUD();
  syncEconomyUI();
}

function checkEndState() {
  if (!state) return;
  if (state.won) {
    Audio.playWin();
    const reward = state.config.isDaily ? 50 : 25 + (state.maxCombo >= 2 ? 15 : 0);
    lastResultReward = reward;
    resultDoubled = false;
    IAP.addCoins(reward);

    if (state.score > progress.bestScore) progress.bestScore = state.score;
    if (!state.config.isDaily && state.config.level >= progress.level) {
      progress.level = state.config.level + 1;
    }
    saveProgress();
    syncHomeUI();

    el.resultBadge.textContent = state.config.isDaily ? 'DAILY FORGE COMPLETE' : `FORGE ${state.config.level} TEMPERED`;
    el.resultTitle.textContent = 'MASTER FORGED!';
    el.resultScore.textContent = String(state.score);
    el.resultCombo.textContent = `${Math.max(1, state.maxCombo)}x`;
    el.resultCoins.textContent = `+${reward}`;
    el.resultDoubleBtn.classList.remove('hidden');
    el.resultDoubleBtn.disabled = false;
    el.resultDoubleBtn.querySelector('span').textContent = '2X COINS (WATCH AD)';
    el.resultPrimaryLabel.textContent = state.config.isDaily ? 'PLAY CAMPAIGN' : `NEXT FORGE ${progress.level}`;
    el.resultSecondaryBtn.classList.add('hidden');

    setTimeout(() => {
      resultModal.classList.remove('hidden');
    }, 420);
  } else if (state.lost) {
    Audio.playError();
    el.resultBadge.textContent = 'BOARD FULL';
    el.resultTitle.textContent = 'FORGE COOLED';
    el.resultScore.textContent = String(state.score);
    el.resultCombo.textContent = `${Math.max(1, state.maxCombo)}x`;
    el.resultCoins.textContent = '+0';
    el.resultDoubleBtn.classList.remove('hidden');
    el.resultDoubleBtn.disabled = false;
    el.resultDoubleBtn.querySelector('span').textContent = 'ANVIL WAVE REVIVE (80 COINS)';
    el.resultPrimaryLabel.textContent = 'ANVIL WAVE REVIVE (WATCH AD)';
    el.resultSecondaryBtn.classList.remove('hidden');
    setTimeout(() => {
      resultModal.classList.remove('hidden');
    }, 320);
  }
}

function commitPlacement(slotIndex, cellKey) {
  const res = placeTrayStack(state, slotIndex, cellKey);
  if (!res) {
    Audio.playError();
    return false;
  }
  selectedTraySlot = -1;
  invalidHintUntil = 0;
  idleNudge = false;
  lastActionAt = performance.now();
  if (tutorialActive && (state.moves >= 2 || state.won)) {
    tutorialActive = false;
    markTutorialSeen();
  }
  playEvents(res.events);
  syncHUD();
  checkEndState();
  return true;
}

// ---------------------------------------------------------------------------
// Pointer Input (Drag-and-Drop + Tap-to-Select Fallback)
// ---------------------------------------------------------------------------

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'game' || !state || state.won || state.lost) return;
  notePlayerAction();
  const pt = canvasPoint(e);

  // If Hammer Smash booster is armed, tap a stack or slag tile to smash it
  if (armedBooster === 'hammer') {
    const cell = hitTestCell(pt.x, pt.y);
    if (cell && (cell.stack.length > 0 || cell.slag > 0)) {
      const spent = IAP.useBooster('hammer');
      if (!spent.ok) {
        armedBooster = null;
        openShop();
        return;
      }
      const res = applyHammerSmash(state, cell.key);
      armedBooster = null;
      if (res) {
        const pos = axialToScreen(cell.q, cell.r);
        Audio.playAnvilSlam();
        triggerShake(9, 0.25);
        spawnShockwave(pos.x, pos.y - 12, '#FFC145', layout.hexR * 2.2);
        spawnSparks(pos.x, pos.y - 14, res.slagCleared ? '#FF8A1F' : INGOT_COLORS[res.color].top, 24, 210);
        spawnFloater(pos.x, pos.y - 34, res.slagCleared ? 'SLAG SMASHED!' : `+${res.ingots} SMASHED!`, '#FFE694', 18);
        syncHUD();
        checkEndState();
      }
    } else {
      armedBooster = null;
      syncHUD();
    }
    return;
  }

  // Check if starting a drag from one of the 3 tray slots
  const slot = hitTestTray(pt.x, pt.y);
  if (slot !== -1 && state.tray[slot]) {
    Audio.playPickup();
    canvas.setPointerCapture(e.pointerId);
    drag = { slot, x: pt.x, y: pt.y, startX: pt.x, startY: pt.y, hoverKey: null, moved: false };
    selectedTraySlot = slot;
    return;
  }

  if (slot !== -1 && !state.tray[slot]) {
    showInvalidFeedback('That tray slot is empty', null, pt);
    return;
  }

  const cell = hitTestCell(pt.x, pt.y);
  if (selectedTraySlot !== -1 && state.tray[selectedTraySlot]) {
    if (cell && canPlaceAt(state, cell.key)) {
      commitPlacement(selectedTraySlot, cell.key);
      return;
    }
    if (cell) {
      showInvalidFeedback(cell.slag > 0 ? 'Slag is locked: merge beside it' : 'Socket occupied: pick an empty one', cell, pt);
      return;
    }
  } else if (cell) {
    showInvalidFeedback('Pick a tray stack first', cell, pt);
    return;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const pt = canvasPoint(e);
  drag.x = pt.x;
  drag.y = pt.y;
  if (Math.hypot(pt.x - drag.startX, pt.y - drag.startY) > 10) drag.moved = true;
  const cell = hitTestCell(pt.x, pt.y - 46);
  drag.hoverKey = cell && canPlaceAt(state, cell.key) ? cell.key : null;
});

canvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch {}
  if (d.moved && d.hoverKey) {
    commitPlacement(d.slot, d.hoverKey);
    return;
  }
  if (d.moved) {
    const pt = canvasPoint(e);
    const cell = hitTestCell(pt.x, pt.y - 46) || hitTestCell(pt.x, pt.y);
    if (cell && !canPlaceAt(state, cell.key)) {
      showInvalidFeedback(cell.slag > 0 ? 'Slag is locked: merge beside it' : 'Socket occupied: pick an empty one', cell, pt);
    } else {
      showInvalidFeedback('Drop onto a glowing empty socket', cell, pt);
    }
  }
});

canvas.addEventListener('pointercancel', () => { drag = null; });

// ---------------------------------------------------------------------------
// Shop & Modals
// ---------------------------------------------------------------------------

function renderShop() {
  const econ = IAP.getEconomy();
  syncEconomyUI(econ);
  el.shopList.innerHTML = '';

  // 1) Free Rewarded Ad Bonus Card
  const adCard = document.createElement('div');
  adCard.className = 'shop-item free-ad';
  adCard.innerHTML = `
    <span class="shop-ribbon">FREE BONUS</span>
    <div class="shop-info">
      <span class="shop-name">Molten Supply Drop</span>
      <span class="shop-sub">Watch a short video for +50 Forge Coins</span>
    </div>
    <button class="shop-buy-btn ad-btn" type="button">WATCH</button>
  `;
  adCard.querySelector('button').addEventListener('click', async () => {
    const ok = await Ads.showRewarded('Free +50 Forge Coins');
    if (ok) {
      IAP.addCoins(50);
      Audio.playCoin();
      el.shopStatus.textContent = '+50 Forge Coins granted!';
      renderShop();
    }
  });
  el.shopList.appendChild(adCard);

  // 2) All 5 Native StoreKit 2 IAP Cards
  for (const item of IAP.IAP_CATALOG) {
    const owned = IAP.isOwned(item.id);
    const price = IAP.getDisplayPrice(item.id);
    const card = document.createElement('div');
    card.className = `shop-item${item.badge === 'BEST VALUE' ? ' featured' : ''}`;
    card.innerHTML = `
      ${item.badge ? `<span class="shop-ribbon">${item.badge}</span>` : ''}
      <div class="shop-info">
        <span class="shop-name">${item.name}</span>
        <span class="shop-sub">${item.subtitle}</span>
      </div>
      <button class="shop-buy-btn ${owned ? 'owned' : ''}" type="button" ${owned ? 'disabled' : ''}>${owned ? 'OWNED' : price}</button>
    `;
    const btn = card.querySelector('button');
    if (!owned) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        el.shopStatus.textContent = 'Processing...';
        const res = await IAP.purchaseProduct(item.id);
        if (res.status === 'purchased') {
          Audio.playCoin();
          el.shopStatus.textContent = `Unlocked ${item.name}!`;
        } else if (res.status === 'cancelled') {
          el.shopStatus.textContent = '';
        } else {
          el.shopStatus.textContent = res.message || 'Purchase unavailable';
        }
        renderShop();
      });
    }
    el.shopList.appendChild(card);
  }
}

function openShop() {
  el.shopStatus.textContent = '';
  renderShop();
  shopModal.classList.remove('hidden');
}

function openSettings() {
  const sOn = !Audio.isMuted();
  const hOn = Audio.isHapticsEnabled();
  el.toggleSoundBtn.textContent = sOn ? 'ON' : 'OFF';
  el.toggleSoundBtn.classList.toggle('on', sOn);
  el.toggleHapticsBtn.textContent = hOn ? 'ON' : 'OFF';
  el.toggleHapticsBtn.classList.toggle('on', hOn);
  settingsModal.classList.remove('hidden');
}

// ---------------------------------------------------------------------------
// Button Wiring
// ---------------------------------------------------------------------------

document.getElementById('playBtn').addEventListener('click', () => startLevel(progress.level, false));
document.getElementById('dailyBtn').addEventListener('click', () => startLevel(progress.level, true));
document.getElementById('homeShopBtn').addEventListener('click', openShop);
document.getElementById('homeShopPill').addEventListener('click', openShop);
document.getElementById('hudShopPill').addEventListener('click', openShop);
document.getElementById('homeSettingsBtn').addEventListener('click', openSettings);
document.getElementById('hudSettingsBtn').addEventListener('click', openSettings);
document.getElementById('closeShopBtn').addEventListener('click', () => shopModal.classList.add('hidden'));
document.getElementById('closeSettingsBtn').addEventListener('click', () => settingsModal.classList.add('hidden'));
const helpModal = document.getElementById('helpModal');
document.getElementById('hudHelpBtn').addEventListener('click', () => helpModal.classList.remove('hidden'));
document.getElementById('closeHelpBtn').addEventListener('click', () => helpModal.classList.add('hidden'));
document.getElementById('helpGotItBtn').addEventListener('click', () => {
  helpModal.classList.add('hidden');
  if (state && mode === 'game' && !state.config.isDaily && state.config.level === 1 && state.moves < 2 && !state.won) {
    tutorialActive = true;
    syncHUD();
  }
});

document.getElementById('backHomeBtn').addEventListener('click', () => {
  mode = 'home';
  armedBooster = null;
  gameScreen.classList.remove('active');
  homeScreen.classList.add('active');
  syncHomeUI();
});

el.anvilWaveBtn.addEventListener('click', () => {
  if (!state || state.won || state.lost) return;
  if (state.hammerCharge < HAMMER_CHARGE_MAX) {
    showToast(`Merge 10+ ingots to charge Anvil Wave (${Math.round(state.hammerCharge)}%)`);
    return;
  }
  const res = triggerForgeHammerWave(state, false);
  if (res) {
    playEvents(res.events);
    syncHUD();
    checkEndState();
  }
});

el.boosterHammerBtn.addEventListener('click', () => {
  if (!state || state.won || state.lost) return;
  const econ = IAP.getEconomy();
  if (econ.hammers === 0 && econ.coins < IAP.ECONOMY_COSTS.hammerCoins) {
    openShop();
    return;
  }
  armedBooster = armedBooster === 'hammer' ? null : 'hammer';
  syncHUD();
});

el.boosterRefreshBtn.addEventListener('click', () => {
  if (!state || state.won || state.lost) return;
  const spent = IAP.useBooster('refresh');
  if (!spent.ok) { openShop(); return; }
  applyTrayRefresh(state);
  Audio.playFlip(3);
  showToast('Tray reforged!');
  syncHUD();
});

el.boosterSurgeBtn.addEventListener('click', () => {
  if (!state || state.won || state.lost) return;
  const spent = IAP.useBooster('surge');
  if (!spent.ok) { openShop(); return; }
  const res = triggerForgeHammerWave(state, true);
  if (res) {
    playEvents(res.events);
    syncHUD();
    checkEndState();
  }
});

el.toggleSoundBtn.addEventListener('click', () => {
  Audio.setMuted(!Audio.isMuted());
  openSettings();
});
el.toggleHapticsBtn.addEventListener('click', () => {
  Audio.setHapticsEnabled(!Audio.isHapticsEnabled());
  openSettings();
});
document.getElementById('restartLevelBtn').addEventListener('click', () => {
  settingsModal.classList.add('hidden');
  if (state) startLevel(state.config.level, state.config.isDaily);
});

async function handleRestore() {
  const res = await IAP.restorePurchases();
  const msg = res.status === 'restored'
    ? (res.count > 0 ? `Restored ${res.count} purchase(s)!` : 'No previous purchases found.')
    : (res.message || 'Restore failed');
  el.shopStatus.textContent = msg;
  showToast(msg);
  renderShop();
}
document.getElementById('restoreBtn').addEventListener('click', handleRestore);
document.getElementById('settingsRestoreBtn').addEventListener('click', handleRestore);

el.resultDoubleBtn.addEventListener('click', async () => {
  if (state && state.lost) {
    if (!IAP.spendCoins(80)) { openShop(); return; }
    resultModal.classList.add('hidden');
    const res = triggerForgeHammerWave(state, true);
    if (res) { playEvents(res.events); syncHUD(); }
    return;
  }
  if (resultDoubled) return;
  const ok = await Ads.showRewarded('Double Level Coins');
  if (ok) {
    resultDoubled = true;
    IAP.addCoins(lastResultReward);
    Audio.playCoin();
    el.resultCoins.textContent = `+${lastResultReward * 2}`;
    el.resultDoubleBtn.disabled = true;
    el.resultDoubleBtn.classList.add('hidden');
    showToast(`+${lastResultReward} bonus coins!`);
  }
});

el.resultPrimaryBtn.addEventListener('click', async () => {
  if (state && state.lost) {
    // Watch rewarded ad for a free Molten Anvil Wave revive
    const ok = await Ads.showRewarded('Molten Anvil Revive');
    if (ok) {
      resultModal.classList.add('hidden');
      const res = triggerForgeHammerWave(state, true);
      if (res) {
        playEvents(res.events);
        syncHUD();
      }
    }
    return;
  }
  resultModal.classList.add('hidden');
  const showAd = !!(state && Ads.onLevelComplete(state.config.level));
  startLevel(progress.level, false);
  if (showAd) Ads.showInterstitial().catch(() => {});
});

el.resultSecondaryBtn.addEventListener('click', () => {
  resultModal.classList.add('hidden');
  if (state) startLevel(state.config.level, state.config.isDaily);
});

// ---------------------------------------------------------------------------
// QA Hook for Automated Visual & Functional Verification
// ---------------------------------------------------------------------------
window.__HEXA_QA__ = {
  startLevel: (lvl, daily = false) => startLevel(lvl, daily),
  getState: () => state,
  getIdleNudge: () => idleNudge,
  getBanner: () => ({ visible: !el.onboardingBanner.classList.contains('hidden'), text: el.onboardingText.textContent }),
  getTutorial: () => {
    const tm = getTutorialMove();
    const base = { bannerVisible: !el.onboardingBanner.classList.contains('hidden'), text: el.onboardingText.textContent, cue: el.onboardingBanner.classList.contains('tutorial-cue') };
    if (!tm) return { active: false, ...base };
    const tc = state.cells.get(tm.key);
    const tp = axialToScreen(tc.q, tc.r);
    const s = layout.traySlots[tm.slot];
    return { active: true, slot: tm.slot, key: tm.key, tray: { x: s.x, y: s.y }, target: { x: tp.x, y: tp.y }, ...base };
  },
  getBoardInfo: () => {
    if (!state) return null;
    const bm = findBestMove(state);
    const cells = Array.from(state.cells.values()).map((c) => {
      const p = axialToScreen(c.q, c.r);
      return { key: c.key, x: p.x, y: p.y, empty: canPlaceAt(state, c.key), occupied: c.stack.length > 0, slag: c.slag > 0 };
    });
    let best = null;
    if (bm) {
      const c = state.cells.get(bm.key); const p = axialToScreen(c.q, c.r);
      best = { slot: bm.slot, key: bm.key, tray: { x: layout.traySlots[bm.slot].x, y: layout.traySlots[bm.slot].y }, target: { x: p.x, y: p.y } };
    }
    return {
      best, cells,
      tray: state.tray.map((s, i) => ({ filled: !!(s && s.length), x: layout.traySlots[i].x, y: layout.traySlots[i].y })),
      moves: state.moves, won: state.won, lost: state.lost, level: state.config.level, score: state.score,
      hammerCharge: state.hammerCharge,
      invalidVisible: !!invalidFx || performance.now() < invalidHintUntil,
      bannerText: el.onboardingText.textContent,
      invalidHint: el.onboardingBanner.classList.contains('invalid-hint'),
    };
  },
  playBestMove: () => {
    if (!state) return false;
    const bm = findBestMove(state);
    if (!bm) return false;
    return commitPlacement(bm.slot, bm.key);
  },
  chargeAndTriggerWave: () => {
    if (!state) return false;
    state.hammerCharge = HAMMER_CHARGE_MAX;
    syncHUD();
    const res = triggerForgeHammerWave(state, false);
    if (res) { playEvents(res.events); syncHUD(); }
    return !!res;
  },
  openShop: () => openShop(),
  closeModals: () => {
    shopModal.classList.add('hidden');
    settingsModal.classList.add('hidden');
    resultModal.classList.add('hidden');
  },
  showWinDemo: () => {
    if (!state) return;
    state.forgedIngots = state.config.targetIngots;
    state.slagRemaining = 0;
    state.won = true;
    state.score = Math.max(state.score, 1840);
    state.maxCombo = 3;
    syncHUD();
    checkEndState();
  },
};

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

Ads.onBusyChange((b) => Audio.setAdPaused(b));
IAP.onEconomyChange((econ) => syncEconomyUI(econ));
window.addEventListener('resize', resize);

resize();
syncHomeUI();
syncEconomyUI();
Ads.init().catch(() => {});
IAP.initIAP().catch(() => {});
requestAnimationFrame(frame);
