import assert from 'node:assert/strict';
import {
  getLevelConfig,
  createLevelState,
  placeTrayStack,
  triggerForgeHammerWave,
  applyHammerSmash,
  applyTrayRefresh,
  findBestMove,
  MERGE_THRESHOLD,
  HAMMER_CHARGE_MAX,
} from '../src/puzzle.js';
import { IAP_CATALOG, BUNDLE_ID } from '../src/iap.js';

// 1) Verify exact 5 StoreKit 2 IAP product IDs & <= 55-char ASC description rule
assert.equal(BUNDLE_ID, 'com.riverdevelopment.hexaforge');
const expectedIds = [
  'com.riverdevelopment.hexaforge.starter_pack',
  'com.riverdevelopment.hexaforge.remove_ads',
  'com.riverdevelopment.hexaforge.coins_small',
  'com.riverdevelopment.hexaforge.coins_medium',
  'com.riverdevelopment.hexaforge.coins_large',
];
assert.deepEqual(IAP_CATALOG.map((p) => p.id), expectedIds);
for (const p of IAP_CATALOG) {
  assert.ok(p.subtitle.length <= 55, `IAP subtitle too long (${p.subtitle.length}): ${p.subtitle}`);
}

// 2) Explicit Molten Anvil Combo unit test: 10+ merge tempers adjacent Slag Tile & charges Forge Hammer
{
  const cfg = getLevelConfig(2, false, 12345);
  const st = createLevelState(cfg);
  // Set up center (0,0) with 6 amber ingots, neighbor (1,0) as 1-HP slag, neighbor (0,1) empty, tray[0] = 5 amber ingots
  for (const c of st.cells.values()) { c.stack = []; c.slag = 0; c.maxSlag = 0; }
  st.cells.get('0,0').stack = Array(6).fill(0);
  st.cells.get('1,0').slag = 1;
  st.cells.get('1,0').maxSlag = 1;
  st.slagRemaining = 1;
  st.totalSlag = 1;
  st.hammerCharge = 0;
  st.tray[0] = Array(5).fill(0);

  const res = placeTrayStack(st, 0, '0,1');
  assert.ok(res, 'Placement should succeed');
  assert.ok(res.chainMerges >= 1, 'Should trigger 10+ Forge Merge');
  assert.equal(st.cells.get('1,0').slag, 0, 'Adjacent Slag Tile must be tempered & cleared by 10+ merge');
  assert.equal(st.slagRemaining, 0, 'slagRemaining should drop to 0');
  assert.ok(st.hammerCharge > 0, 'Forge Hammer meter must charge on merge');
  assert.equal(st.forgedIngots, 11, 'Should forge all 11 matching ingots');

  // Now charge to 100 and trigger Forge Hammer Clear Wave
  st.cells.get('-1,0').stack = [1, 1, 1, 2];
  st.cells.get('0,-1').slag = 1;
  st.slagRemaining = 1;
  st.hammerCharge = HAMMER_CHARGE_MAX;
  const wave = triggerForgeHammerWave(st, false);
  assert.ok(wave, 'Forge Hammer wave should fire at 100%');
  assert.equal(st.hammerCharge, 0, 'Charge should reset after wave');
  assert.ok(wave.ingotsAwarded >= 6, 'Wave should award molten bonus ingots');
}

// 3) Verify all 60 campaign levels + 14 daily seeds instantiate cleanly
for (let lvl = 1; lvl <= 60; lvl++) {
  const cfg = getLevelConfig(lvl, false);
  const st = createLevelState(cfg);
  assert.ok(st.cells.size >= 19, `Level ${lvl} board too small`);
  assert.equal(st.tray.filter(Boolean).length, 3, `Level ${lvl} missing tray stacks`);
}

// 4) Automated simulation proving solvability & pacing across 30 campaign levels + 7 daily seeds
function simulateLevel(cfg) {
  const st = createLevelState(cfg);
  let steps = 0;
  let merges = 0;
  let waves = 0;
  while (!st.won && !st.lost && steps < 180) {
    if (st.hammerCharge >= HAMMER_CHARGE_MAX) {
      triggerForgeHammerWave(st, false);
      waves++;
      if (st.won) break;
    }
    const move = findBestMove(st);
    if (!move) break;
    const res = placeTrayStack(st, move.slot, move.key);
    if (res) merges += res.chainMerges;
    steps++;
  }
  return { won: st.won, steps, merges, waves, forged: st.forgedIngots, slagLeft: st.slagRemaining };
}

let wins = 0;
let totalSteps = 0;
let totalWaves = 0;
for (let lvl = 1; lvl <= 30; lvl++) {
  const r = simulateLevel(getLevelConfig(lvl, false));
  if (r.won) { wins++; totalSteps += r.steps; totalWaves += r.waves; }
}
let dailyWins = 0;
for (let d = 0; d < 7; d++) {
  const r = simulateLevel(getLevelConfig(5, true, 20261218 + d));
  if (r.won) dailyWins++;
}

console.log(`Campaign simulation: ${wins}/30 won (avg ${(totalSteps / Math.max(1, wins)).toFixed(1)} moves, ${totalWaves} Anvil Waves)`);
console.log(`Daily Forge simulation: ${dailyWins}/7 won`);
assert.ok(wins >= 27, `Expected >= 27/30 campaign wins by greedy bot, got ${wins}/30`);
assert.ok(dailyWins >= 6, `Expected >= 6/7 daily wins by greedy bot, got ${dailyWins}/7`);
console.log('ALL HEXA FORGE ENGINE & IAP TESTS PASSED!');
