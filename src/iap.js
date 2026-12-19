// ---------------------------------------------------------------------------
// Hexa Forge — StoreKit 2 Native IAP Bridge + Forge Economy & Web Preview
// ---------------------------------------------------------------------------

export const BUNDLE_ID = 'com.riverdevelopment.hexaforge';

export const IAP_CATALOG = [
  {
    id: `${BUNDLE_ID}.starter_pack`,
    name: 'Starter Pack',
    subtitle: '600 Coins + 5 Hammers + 3 Surges',
    type: 'non_consumable',
    badge: 'BEST VALUE',
    fallbackPrice: '$2.99',
    grant: { coins: 600, hammers: 5, surges: 3, starterPack: true },
  },
  {
    id: `${BUNDLE_ID}.remove_ads`,
    name: 'Remove Ads',
    subtitle: 'No interstitial ads forever (rewards stay)',
    type: 'non_consumable',
    badge: 'NO ADS',
    fallbackPrice: '$3.99',
    grant: { adsRemoved: true },
  },
  {
    id: `${BUNDLE_ID}.coins_small`,
    name: 'Coin Pouch',
    subtitle: '250 Forge Coins',
    type: 'consumable',
    badge: null,
    fallbackPrice: '$0.99',
    grant: { coins: 250 },
  },
  {
    id: `${BUNDLE_ID}.coins_medium`,
    name: 'Coin Chest',
    subtitle: '900 Forge Coins + 2 Hammers',
    type: 'consumable',
    badge: 'POPULAR',
    fallbackPrice: '$2.99',
    grant: { coins: 900, hammers: 2 },
  },
  {
    id: `${BUNDLE_ID}.coins_large`,
    name: 'Molten Vault',
    subtitle: '2,500 Coins + 6 Hammers + 4 Surges',
    type: 'consumable',
    badge: '+40% BONUS',
    fallbackPrice: '$6.99',
    grant: { coins: 2500, hammers: 6, surges: 4 },
  },
];

export const ECONOMY_COSTS = {
  hammerCoins: 60,
  refreshCoins: 50,
  surgeCoins: 100,
};

const STORAGE_KEY = 'hexaforge_economy_v1';

const DEFAULT_STATE = {
  coins: 150,
  hammers: 2,
  refreshes: 2,
  surges: 1,
  adsRemoved: false,
  starterPackPurchased: false,
  purchasedNonConsumables: [],
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_STATE,
      ...parsed,
      purchasedNonConsumables: Array.isArray(parsed.purchasedNonConsumables)
        ? parsed.purchasedNonConsumables
        : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

let state = loadState();
const listeners = new Set();
const nativePrices = new Map();

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

function notify() {
  const snap = getEconomy();
  listeners.forEach((fn) => { try { fn(snap); } catch {} });
}

export function onEconomyChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getEconomy() {
  return { ...state, purchasedNonConsumables: [...state.purchasedNonConsumables] };
}

export function addCoins(amount) {
  if (!amount || amount <= 0) return getEconomy();
  state.coins += Math.floor(amount);
  saveState();
  notify();
  return getEconomy();
}

export function spendCoins(amount) {
  if (state.coins < amount) return false;
  state.coins -= amount;
  saveState();
  notify();
  return true;
}

export function useBooster(kind) {
  if (kind === 'hammer') {
    if (state.hammers > 0) { state.hammers -= 1; saveState(); notify(); return { ok: true, usedStock: true }; }
    if (state.coins >= ECONOMY_COSTS.hammerCoins) { state.coins -= ECONOMY_COSTS.hammerCoins; saveState(); notify(); return { ok: true, usedStock: false }; }
    return { ok: false, needed: ECONOMY_COSTS.hammerCoins };
  }
  if (kind === 'refresh') {
    if (state.refreshes > 0) { state.refreshes -= 1; saveState(); notify(); return { ok: true, usedStock: true }; }
    if (state.coins >= ECONOMY_COSTS.refreshCoins) { state.coins -= ECONOMY_COSTS.refreshCoins; saveState(); notify(); return { ok: true, usedStock: false }; }
    return { ok: false, needed: ECONOMY_COSTS.refreshCoins };
  }
  if (kind === 'surge') {
    if (state.surges > 0) { state.surges -= 1; saveState(); notify(); return { ok: true, usedStock: true }; }
    if (state.coins >= ECONOMY_COSTS.surgeCoins) { state.coins -= ECONOMY_COSTS.surgeCoins; saveState(); notify(); return { ok: true, usedStock: false }; }
    return { ok: false, needed: ECONOMY_COSTS.surgeCoins };
  }
  return { ok: false, needed: 0 };
}

export function grantBooster(kind, qty = 1) {
  if (kind === 'hammer') state.hammers += qty;
  if (kind === 'refresh') state.refreshes += qty;
  if (kind === 'surge') state.surges += qty;
  saveState();
  notify();
}

function getNativeStoreKit() {
  try {
    const cap = typeof window !== 'undefined' ? window.Capacitor : null;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return null;
    return (cap.Plugins && cap.Plugins.StoreKit) || null;
  } catch {
    return null;
  }
}

export function isNativeStoreKit() {
  return !!getNativeStoreKit();
}

export function getDisplayPrice(productId) {
  const item = IAP_CATALOG.find((p) => p.id === productId);
  return nativePrices.get(productId) || (item ? item.fallbackPrice : '');
}

export function isOwned(productId) {
  if (productId === `${BUNDLE_ID}.remove_ads`) return !!state.adsRemoved;
  if (productId === `${BUNDLE_ID}.starter_pack`) return !!state.starterPackPurchased;
  return state.purchasedNonConsumables.includes(productId);
}

function applyGrant(productId) {
  const item = IAP_CATALOG.find((p) => p.id === productId);
  if (!item) return false;
  if (item.type === 'non_consumable' && state.purchasedNonConsumables.includes(productId)) {
    if (item.grant.adsRemoved) state.adsRemoved = true;
    if (item.grant.starterPack) state.starterPackPurchased = true;
    saveState();
    notify();
    return false;
  }
  if (item.grant.coins) state.coins += item.grant.coins;
  if (item.grant.hammers) state.hammers += item.grant.hammers;
  if (item.grant.refreshes) state.refreshes += item.grant.refreshes;
  if (item.grant.surges) state.surges += item.grant.surges;
  if (item.grant.adsRemoved) state.adsRemoved = true;
  if (item.grant.starterPack) state.starterPackPurchased = true;
  if (item.type === 'non_consumable' && !state.purchasedNonConsumables.includes(productId)) {
    state.purchasedNonConsumables.push(productId);
  }
  saveState();
  notify();
  return true;
}

export async function initIAP() {
  const sk = getNativeStoreKit();
  if (!sk) return { native: false, productsLoaded: 0 };
  try {
    const productIds = IAP_CATALOG.map((p) => p.id);
    const res = await sk.getProducts({ productIds });
    if (res && Array.isArray(res.products)) {
      for (const p of res.products) {
        if (p.id && p.displayPrice) nativePrices.set(p.id, p.displayPrice);
      }
    }
    const ent = await sk.getEntitlements();
    if (ent && Array.isArray(ent.entitlements)) {
      for (const id of ent.entitlements) applyGrant(id);
    }
    notify();
    return { native: true, productsLoaded: nativePrices.size };
  } catch (err) {
    console.warn('[IAP] init failed:', err);
    return { native: true, productsLoaded: 0 };
  }
}

export async function purchaseProduct(productId) {
  const item = IAP_CATALOG.find((p) => p.id === productId);
  if (!item) return { status: 'error', message: 'Unknown product' };
  if (item.type === 'non_consumable' && isOwned(productId)) {
    return { status: 'owned', message: 'Already owned' };
  }
  const sk = getNativeStoreKit();
  if (!sk) {
    // Web / Playwright preview fallback
    applyGrant(productId);
    return { status: 'purchased', preview: true, productId };
  }
  try {
    const res = await sk.purchase({ productId });
    if (res && res.status === 'purchased') {
      applyGrant(productId);
      return { status: 'purchased', productId };
    }
    return { status: (res && res.status) || 'cancelled' };
  } catch (err) {
    return { status: 'error', message: String(err && err.message || err) };
  }
}

export async function restorePurchases() {
  const sk = getNativeStoreKit();
  if (!sk) {
    return { status: 'restored', count: state.purchasedNonConsumables.length, preview: true };
  }
  try {
    const res = await sk.restorePurchases();
    const list = (res && Array.isArray(res.entitlements)) ? res.entitlements : [];
    for (const id of list) applyGrant(id);
    return { status: 'restored', count: list.length };
  } catch (err) {
    return { status: 'error', message: String(err && err.message || err) };
  }
}
