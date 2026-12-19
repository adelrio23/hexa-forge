// ---------------------------------------------------------------------------
// Hexa Forge — Pure Deterministic 3D Hexa Stack & Merge Engine
// Zero DOM dependencies: runnable in Node tests & browser/WKWebView.
// Original Twist: Molten Anvil Combos — 10+ merges temper adjacent locked
// Slag Tiles and charge the Forge Hammer Clear Wave.
// ---------------------------------------------------------------------------

export const INGOT_COLORS = [
  {
    id: 'amber',
    name: 'Molten Amber',
    top: '#FFC145',
    topHi: '#FFF2B2',
    topLo: '#E07A12',
    sideL: '#D46D0D',
    sideC: '#B45208',
    sideR: '#7D3205',
    rim: '#FFE184',
    glow: 'rgba(255, 175, 48, 0.65)',
  },
  {
    id: 'emerald',
    name: 'Emerald Alloy',
    top: '#32E891',
    topHi: '#C8FFE4',
    topLo: '#0FA35C',
    sideL: '#15A863',
    sideC: '#0C7D47',
    sideR: '#064F2C',
    rim: '#9AFFCE',
    glow: 'rgba(50, 232, 145, 0.58)',
  },
  {
    id: 'sapphire',
    name: 'Sapphire Steel',
    top: '#44AEFF',
    topHi: '#D4EEFF',
    topLo: '#1767C9',
    sideL: '#1E74D8',
    sideC: '#1253A8',
    sideR: '#0A316B',
    rim: '#9ED7FF',
    glow: 'rgba(68, 174, 255, 0.6)',
  },
  {
    id: 'crimson',
    name: 'Crimson Ruby',
    top: '#FF5476',
    topHi: '#FFD2DC',
    topLo: '#C21C40',
    sideL: '#CC2549',
    sideC: '#9E1635',
    sideR: '#630B1F',
    rim: '#FFA3B7',
    glow: 'rgba(255, 84, 118, 0.6)',
  },
  {
    id: 'amethyst',
    name: 'Amethyst Iron',
    top: '#B870FF',
    topHi: '#EEDBFF',
    topLo: '#6E2AC2',
    sideL: '#7B34CF',
    sideC: '#581FA1',
    sideR: '#37106B',
    rim: '#DDB8FF',
    glow: 'rgba(184, 112, 255, 0.58)',
  },
  {
    id: 'titanium',
    name: 'Titanium Pearl',
    top: '#DCE9F7',
    topHi: '#FFFFFF',
    topLo: '#8BA2BD',
    sideL: '#9EB3CC',
    sideC: '#7389A3',
    sideR: '#495A70',
    rim: '#F4FAFF',
    glow: 'rgba(216, 233, 247, 0.55)',
  },
];

export const MERGE_THRESHOLD = 10;
export const HAMMER_CHARGE_MAX = 100;

// Axial hex neighbor offsets (pointy-top orientation)
export const HEX_DIRS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function hexDist(q1, r1, q2, r2) {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

// Deterministic mulberry32 PRNG
export function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dateSeed(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return (y * 10000 + m * 100 + d) ^ 0x5F3759DF;
}

// Build axial coordinates for distinct board silhouettes
export function buildBoardCoords(shape) {
  const coords = [];
  if (shape === 'ring19') {
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        if (hexDist(0, 0, q, r) <= 2) coords.push({ q, r });
      }
    }
  } else if (shape === 'forge22') {
    // Radius-2 hex + 3 extended anvil prongs
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        if (hexDist(0, 0, q, r) <= 2) coords.push({ q, r });
      }
    }
    coords.push({ q: 0, r: -3 }, { q: 3, r: -1 }, { q: -3, r: 1 });
  } else if (shape === 'diamond21') {
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        if (Math.abs(q + r) <= 2) coords.push({ q, r });
      }
    }
    // 19 + 2 extra outer tips -> 21
    coords.push({ q: 0, r: -3 }, { q: 0, r: 3 });
  } else {
    // 'hearth25': compact wide forge (radius 2 + 6 cardinal tips)
    for (let q = -2; q <= 2; q++) {
      for (let r = -2; r <= 2; r++) {
        if (hexDist(0, 0, q, r) <= 2) coords.push({ q, r });
      }
    }
    coords.push(
      { q: 0, r: -3 }, { q: 0, r: 3 },
      { q: 3, r: -2 }, { q: -3, r: 2 },
      { q: 3, r: -1 }, { q: -3, r: 1 }
    );
  }
  return coords;
}

export function getLevelConfig(levelNum, isDaily = false, customSeed = null) {
  const lvl = Math.max(1, Math.floor(levelNum));
  const seed = customSeed != null ? customSeed : (isDaily ? dateSeed() : (lvl * 2654435761) >>> 0);
  const shapes = ['ring19', 'ring19', 'diamond21', 'forge22', 'hearth25'];
  const shape = isDaily ? 'diamond21' : shapes[(lvl - 1) % shapes.length];

  const colorCount = isDaily
    ? 5
    : lvl === 1 ? 3
    : lvl <= 3 ? 4
    : lvl <= 9 ? 4
    : lvl <= 24 ? 5
    : 6;

  const targetIngots = isDaily
    ? 60
    : lvl === 1 ? 24
    : lvl === 2 ? 32
    : lvl === 3 ? 40
    : Math.min(130, 32 + lvl * 5);

  const slagCount = isDaily
    ? 3
    : lvl === 1 ? 0
    : lvl === 2 ? 1
    : lvl <= 5 ? 2
    : lvl <= 12 ? 3
    : lvl <= 25 ? 4
    : 5;

  const slagHp = lvl >= 10 || isDaily ? 2 : 1;

  return {
    level: lvl,
    isDaily,
    seed,
    shape,
    colorCount,
    targetIngots,
    slagCount,
    slagHp,
    title: isDaily ? 'Daily Forge' : `Forge ${lvl}`,
  };
}

export function topColor(stack) {
  return stack.length ? stack[stack.length - 1] : null;
}

export function topRunLength(stack) {
  if (!stack.length) return 0;
  const c = stack[stack.length - 1];
  let n = 0;
  for (let i = stack.length - 1; i >= 0 && stack[i] === c; i--) n++;
  return n;
}

// Create initial game state for a level
export function createLevelState(config) {
  const rng = createRng(config.seed);
  const coords = buildBoardCoords(config.shape);
  const cells = new Map();
  for (const { q, r } of coords) {
    cells.set(hexKey(q, r), {
      q,
      r,
      key: hexKey(q, r),
      stack: [],       // array of color indices bottom->top
      slag: 0,         // 0 = unlocked, 1..2 = locked molten slag armor
      maxSlag: 0,
    });
  }

  // Place Slag Tiles on inner-ring cells (never all clustered in corners) so adjacent merges temper them naturally
  const slagCandidates = coords.filter((c) => hexDist(0, 0, c.q, c.r) === 1 || (c.q === 0 && c.r === 0));
  for (let i = slagCandidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slagCandidates[i], slagCandidates[j]] = [slagCandidates[j], slagCandidates[i]];
  }
  const placedSlag = Math.min(config.slagCount, slagCandidates.length);
  for (let i = 0; i < placedSlag; i++) {
    const cell = cells.get(hexKey(slagCandidates[i].q, slagCandidates[i].r));
    cell.slag = config.slagHp;
    cell.maxSlag = config.slagHp;
  }

  // Pre-seed 3–4 starter stacks so the board looks lush & invites immediate chain merges on turn 1
  const openCells = Array.from(cells.values()).filter((c) => c.slag === 0);
  // Pick well-spaced starter cells
  const starterCount = config.level === 1 ? 3 : 4;
  const chosen = [];
  for (let attempt = 0; attempt < 60 && chosen.length < starterCount; attempt++) {
    const cand = openCells[Math.floor(rng() * openCells.length)];
    if (!cand || chosen.includes(cand)) continue;
    // Keep at least distance 2 apart so they don't pre-merge before the player moves
    if (chosen.every((other) => hexDist(other.q, other.r, cand.q, cand.r) >= 2)) {
      chosen.push(cand);
    }
  }
  if (chosen.length < starterCount) {
    for (const cand of openCells) {
      if (chosen.length >= starterCount) break;
      if (!chosen.includes(cand)) chosen.push(cand);
    }
  }

  for (let i = 0; i < chosen.length; i++) {
    const color = i % config.colorCount;
    const count = config.level === 1 ? 5 : 4 + Math.floor(rng() * 3); // 4..6 ingots
    chosen[i].stack = Array(count).fill(color);
  }

  const state = {
    config,
    rng,
    cells,
    tray: [null, null, null],
    forgedIngots: 0,
    slagRemaining: placedSlag,
    totalSlag: placedSlag,
    hammerCharge: config.level === 1 ? 35 : 20, // warm initial charge so player feels Forge Hammer quickly
    combo: 0,
    maxCombo: 0,
    moves: 0,
    score: 0,
    anvilWavesUsed: 0,
    won: false,
    lost: false,
  };

  state.tray = dealTray(state);
  return state;
}

// Generate 3 high-synergy stacks for the Forge Tray
export function dealTray(state) {
  const { rng, config } = state;
  // Collect top colors currently on the board to weight deals toward satisfying combos
  const boardColors = [];
  for (const cell of state.cells.values()) {
    if (cell.stack.length) boardColors.push(topColor(cell.stack));
  }

  const pickColor = (exclude = -1) => {
    for (let tries = 0; tries < 8; tries++) {
      let c;
      if (boardColors.length && rng() < 0.58) {
        c = boardColors[Math.floor(rng() * boardColors.length)];
      } else {
        c = Math.floor(rng() * config.colorCount);
      }
      if (c !== exclude) return c;
    }
    return (exclude + 1) % config.colorCount;
  };

  const stacks = [];
  for (let s = 0; s < 3; s++) {
    // Level 1 slot 0 is a clean single-color 5-ingot stack matching a starter stack for instant delight!
    if (config.level === 1 && state.moves === 0 && s === 0 && boardColors.length) {
      stacks.push(Array(5).fill(boardColors[0]));
      continue;
    }
    const splitRoll = rng();
    const layers = splitRoll < 0.36 ? 1 : splitRoll < 0.82 ? 2 : 3;
    const total = layers === 1 ? 3 + Math.floor(rng() * 3) : layers === 2 ? 4 + Math.floor(rng() * 3) : 5 + Math.floor(rng() * 2);
    const stack = [];
    let prev = -1;
    let remaining = total;
    for (let l = 0; l < layers; l++) {
      const c = pickColor(prev);
      prev = c;
      const take = l === layers - 1 ? remaining : Math.max(1, Math.floor(remaining / (layers - l)) + (rng() < 0.35 ? 1 : 0));
      const actual = Math.min(remaining - (layers - 1 - l), take);
      for (let k = 0; k < actual; k++) stack.push(c);
      remaining -= actual;
    }
    stacks.push(stack);
  }
  return stacks;
}

export function getNeighbors(state, q, r) {
  const out = [];
  for (const [dq, dr] of HEX_DIRS) {
    const c = state.cells.get(hexKey(q + dq, r + dr));
    if (c) out.push(c);
  }
  return out;
}

export function getOpenCells(state) {
  const out = [];
  for (const cell of state.cells.values()) {
    if (cell.slag === 0 && cell.stack.length === 0) out.push(cell);
  }
  return out;
}

export function canPlaceAt(state, cellKey) {
  const cell = state.cells.get(cellKey);
  return !!(cell && cell.slag === 0 && cell.stack.length === 0);
}

// Place tray[slotIndex] onto targetKey and resolve full cascade of flips, 10+ merges, and slag tempering.
// Returns an event script so the Canvas renderer can animate every flip, merge, slag crack, and anvil charge!
export function placeTrayStack(state, slotIndex, targetKey) {
  const trayStack = state.tray[slotIndex];
  if (!trayStack || !trayStack.length) return null;
  if (!canPlaceAt(state, targetKey)) return null;

  const target = state.cells.get(targetKey);
  target.stack = trayStack.slice();
  state.tray[slotIndex] = null;
  state.moves += 1;

  const events = [
    { type: 'place', key: targetKey, stack: target.stack.slice() },
  ];

  const cascade = resolveBoardCascades(state, [targetKey]);
  events.push(...cascade.events);

  // Deal new tray if all 3 slots are empty
  let dealtNewTray = false;
  if (state.tray.every((s) => !s)) {
    state.tray = dealTray(state);
    dealtNewTray = true;
    events.push({ type: 'deal_tray' });
  }

  updateWinLoss(state);
  return { events, dealtNewTray, chainMerges: cascade.chainMerges, slagTempered: cascade.slagTempered };
}

// Iteratively resolve matching neighbor flips and 10+ Forge Merges
export function resolveBoardCascades(state, priorityKeys = []) {
  const events = [];
  let chainMerges = 0;
  let slagTempered = 0;
  let guard = 0;
  const recentOrder = [...priorityKeys];

  while (guard++ < 80) {
    // 1) Check for any stack with topRunLength >= MERGE_THRESHOLD
    let mergedAny = false;
    for (const cell of state.cells.values()) {
      const run = topRunLength(cell.stack);
      if (run >= MERGE_THRESHOLD) {
        const color = topColor(cell.stack);
        cell.stack.splice(cell.stack.length - run, run);
        chainMerges += 1;
        state.combo += 1;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;

        const multiplier = state.combo >= 3 ? 2 : 1;
        const points = run * 10 * multiplier;
        state.forgedIngots += run;
        state.score += points;

        // Temper adjacent locked Slag Tiles!
        const temperedKeys = [];
        for (const nb of getNeighbors(state, cell.q, cell.r)) {
          if (nb.slag > 0) {
            nb.slag -= 1;
            slagTempered += 1;
            temperedKeys.push({ key: nb.key, remainingSlag: nb.slag });
            if (nb.slag === 0) {
              state.slagRemaining = Math.max(0, state.slagRemaining - 1);
              state.score += 120;
            }
          }
        }

        // Charge Forge Hammer meter
        const chargeGain = 34 + Math.min(30, (chainMerges - 1) * 18) + temperedKeys.length * 16;
        state.hammerCharge = Math.min(HAMMER_CHARGE_MAX, state.hammerCharge + chargeGain);

        events.push({
          type: 'merge',
          key: cell.key,
          color,
          count: run,
          combo: state.combo,
          points,
          tempered: temperedKeys,
          hammerCharge: state.hammerCharge,
        });

        recentOrder.unshift(cell.key);
        mergedAny = true;
        break;
      }
    }
    if (mergedAny) continue;

    // 2) Find the best matching adjacent pair to flip-transfer
    let bestMove = null;
    for (const cell of state.cells.values()) {
      if (!cell.stack.length) continue;
      const cA = topColor(cell.stack);
      const runA = topRunLength(cell.stack);

      for (const nb of getNeighbors(state, cell.q, cell.r)) {
        if (!nb.stack.length) continue;
        if (topColor(nb.stack) !== cA) continue;
        const runB = topRunLength(nb.stack);

        // Decide transfer direction: pour from donor into receiver.
        // Prefer pouring INTO a pure stack (only 1 color) or into a recently placed cell or larger run
        const aPure = runA === cell.stack.length ? 1 : 0;
        const bPure = runB === nb.stack.length ? 1 : 0;
        const aRecent = recentOrder.includes(cell.key) ? 1 : 0;
        const bRecent = recentOrder.includes(nb.key) ? 1 : 0;

        // Score receiving into cell vs nb
        const scoreToCell = (aRecent * 3) + (runA >= runB ? 2 : 0) + (aPure * 1) + (runA + runB >= MERGE_THRESHOLD ? 5 : 0);
        const scoreToNb = (bRecent * 3) + (runB > runA ? 2 : 0) + (bPure * 1) + (runA + runB >= MERGE_THRESHOLD ? 5 : 0);

        const from = scoreToCell >= scoreToNb ? nb : cell;
        const to = scoreToCell >= scoreToNb ? cell : nb;
        const count = topRunLength(from.stack);
        const moveScore = Math.max(scoreToCell, scoreToNb) * 10 + count;

        if (!bestMove || moveScore > bestMove.moveScore) {
          bestMove = { from, to, color: cA, count, moveScore };
        }
      }
    }

    if (!bestMove) break;

    const { from, to, color, count } = bestMove;
    from.stack.splice(from.stack.length - count, count);
    for (let i = 0; i < count; i++) to.stack.push(color);
    recentOrder.unshift(to.key);

    events.push({
      type: 'flip',
      fromKey: from.key,
      toKey: to.key,
      color,
      count,
    });
  }

  if (chainMerges === 0) {
    state.combo = 0;
  }

  return { events, chainMerges, slagTempered };
}

// Unleash the Molten Anvil Combo (Forge Hammer Clear Wave) when hammerCharge >= 100 (or via Molten Surge booster)
export function triggerForgeHammerWave(state, force = false) {
  if (!force && state.hammerCharge < HAMMER_CHARGE_MAX) return null;

  // Pick epicenter: the cell with the most total ingots + adjacent slag weight
  let epicenter = null;
  let bestWeight = -1;
  for (const cell of state.cells.values()) {
    let w = cell.stack.length * 3 + cell.slag * 5;
    for (const nb of getNeighbors(state, cell.q, cell.r)) {
      w += nb.stack.length * 2 + nb.slag * 4;
    }
    if (w > bestWeight) {
      bestWeight = w;
      epicenter = cell;
    }
  }
  if (!epicenter) return null;

  state.hammerCharge = 0;
  state.anvilWavesUsed += 1;
  state.combo = Math.max(2, state.combo + 1);
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;

  const affected = [epicenter, ...getNeighbors(state, epicenter.q, epicenter.r)];
  const cleared = [];
  let ingotsCleared = 0;

  for (const cell of affected) {
    if (cell.slag > 0) {
      cell.slag = 0;
      state.slagRemaining = Math.max(0, state.slagRemaining - 1);
      cleared.push({ key: cell.key, slagCleared: true, ingots: 0, color: 0 });
      state.score += 150;
    } else if (cell.stack.length > 0) {
      const n = cell.stack.length;
      const color = topColor(cell.stack);
      cell.stack = [];
      ingotsCleared += n;
      cleared.push({ key: cell.key, slagCleared: false, ingots: n, color });
    }
  }

  // Always grant at least 6 molten bonus ingots so the wave feels hugely rewarding
  const totalAward = Math.max(6, ingotsCleared);
  state.forgedIngots += totalAward;
  state.score += totalAward * 25;

  const events = [
    {
      type: 'anvil_wave',
      epicenterKey: epicenter.key,
      cleared,
      ingotsAwarded: totalAward,
      combo: state.combo,
    },
  ];

  // After clearing, resolve any newly exposed cascades just in case
  const post = resolveBoardCascades(state, []);
  events.push(...post.events);
  updateWinLoss(state);

  return { events, epicenterKey: epicenter.key, ingotsAwarded: totalAward };
}

// Booster 1: Hammer Smash — clears a single stack OR cracks/clears a Slag Tile
export function applyHammerSmash(state, cellKey) {
  const cell = state.cells.get(cellKey);
  if (!cell) return null;
  if (cell.slag > 0) {
    cell.slag = 0;
    state.slagRemaining = Math.max(0, state.slagRemaining - 1);
    state.score += 120;
    updateWinLoss(state);
    return { type: 'hammer_smash', key: cellKey, slagCleared: true, ingots: 0, color: 0 };
  }
  if (cell.stack.length > 0) {
    const n = cell.stack.length;
    const color = topColor(cell.stack);
    cell.stack = [];
    state.forgedIngots += n;
    state.score += n * 15;
    updateWinLoss(state);
    return { type: 'hammer_smash', key: cellKey, slagCleared: false, ingots: n, color };
  }
  return null;
}

// Booster 2: Anvil Refresh — reforges all 3 tray slots
export function applyTrayRefresh(state) {
  state.tray = dealTray(state);
  return { type: 'deal_tray' };
}

export function updateWinLoss(state) {
  if (state.forgedIngots >= state.config.targetIngots && state.slagRemaining === 0) {
    state.won = true;
    state.lost = false;
    return;
  }
  const open = getOpenCells(state);
  const hasTray = state.tray.some((s) => s && s.length);
  if (open.length === 0 && hasTray) {
    state.lost = true;
  } else {
    state.lost = false;
  }
}

// Greedy heuristic AI used by automated pacing/solvability tests (and optional smart hint)
export function findBestMove(state) {
  const open = getOpenCells(state);
  if (!open.length) return null;
  let best = null;
  for (let slot = 0; slot < 3; slot++) {
    const stack = state.tray[slot];
    if (!stack || !stack.length) continue;
    const tColor = topColor(stack);
    const tRun = topRunLength(stack);

    for (const cell of open) {
      let score = 0;
      let matchRun = tRun;
      for (const nb of getNeighbors(state, cell.q, cell.r)) {
        if (nb.stack.length && topColor(nb.stack) === tColor) {
          const nbRun = topRunLength(nb.stack);
          matchRun += nbRun;
          score += 25 + nbRun * 4;
        }
        if (nb.slag > 0) score += 12; // prefer building next to slag so 10+ merges temper it!
      }
      if (matchRun >= MERGE_THRESHOLD) score += 120 + matchRun * 6;
      // Slight preference for central cells
      score += Math.max(0, 4 - hexDist(0, 0, cell.q, cell.r));

      if (!best || score > best.score) {
        best = { slot, key: cell.key, score };
      }
    }
  }
  return best;
}
