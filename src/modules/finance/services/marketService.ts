import type { CharacterProfile } from '../../../types/game';
import {
  INVESTMENT_CATALOG,
  MAX_PRICE_HISTORY_POINTS,
  type InvestmentAssetListing,
} from '../data/investmentCatalog';
import type { InvestmentCategory, MarketRegime, MarketState } from '../types';

export interface MarketRegimeMeta {
  label: string;
  badgeVariant: 'emerald' | 'sky' | 'amber' | 'rose';
  summary: string;
}

const REGIME_META: Record<MarketRegime, MarketRegimeMeta> = {
  bull: {
    label: 'Bull Market',
    badgeVariant: 'emerald',
    summary: 'Strong optimism pushes equities and crypto higher.',
  },
  normal: {
    label: 'Normal Market',
    badgeVariant: 'sky',
    summary: 'Balanced growth across stocks, ETFs, and bonds.',
  },
  correction: {
    label: 'Market Correction',
    badgeVariant: 'amber',
    summary: 'Broad pullback weighing on risky assets while bonds hold steady.',
  },
  crash: {
    label: 'Market Crash',
    badgeVariant: 'rose',
    summary: 'Sharp selloff across equities and crypto; safe bonds gain appeal.',
  },
};

export function getMarketRegimeMeta(regime: MarketRegime): MarketRegimeMeta {
  return REGIME_META[regime] ?? REGIME_META.normal;
}

/**
 * Lightweight deterministic PRNG seeded from a string (FNV-1a + Mulberry32).
 */
export function createSeededRng(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function roundAssetPrice(price: number): number {
  if (!Number.isFinite(price) || price <= 0.01) return 0.01;
  if (price >= 1000) return Math.round(price);
  return Math.round(price * 100) / 100;
}

function approxNormal(rng: () => number): number {
  // Sum of 3 uniforms centered at 0, scaled roughly to [-1.73, +1.73] unit std-dev proxy
  return (rng() + rng() + rng() - 1.5) * 1.15;
}

function regimeDriftForCategory(
  regime: MarketRegime,
  category: InvestmentCategory,
): number {
  if (category === 'bond') {
    if (regime === 'crash') return 0.03;
    if (regime === 'correction') return 0.015;
    if (regime === 'bull') return -0.005;
    return 0.005;
  }
  if (category === 'crypto') {
    if (regime === 'bull') return 0.48;
    if (regime === 'correction') return -0.24;
    if (regime === 'crash') return -0.46;
    return 0.06;
  }
  // ETFs & stocks
  if (regime === 'bull') return 0.1;
  if (regime === 'correction') return -0.13;
  if (regime === 'crash') return -0.3;
  return 0.02;
}

function computeNextAssetPrice(
  asset: InvestmentAssetListing,
  currentPrice: number,
  regime: MarketRegime,
  rng: () => number,
): number {
  const macroShift = regimeDriftForCategory(regime, asset.category);
  const shock = approxNormal(rng) * asset.volatility;
  const baseReturn = asset.category === 'bond' ? asset.expectedReturn : asset.expectedReturn * 0.65;
  let pctChange = baseReturn + macroShift + shock;

  if (asset.category === 'bond') {
    pctChange = Math.max(-0.08, Math.min(0.12, pctChange));
  } else if (asset.category === 'crypto') {
    const maxGain = asset.ticker === 'DOGEY' ? 2.8 : 1.4;
    pctChange = Math.max(-0.75, Math.min(maxGain, pctChange));
  } else {
    pctChange = Math.max(-0.48, Math.min(0.65, pctChange));
  }

  return roundAssetPrice(Math.max(0.01, currentPrice * (1 + pctChange)));
}

function drawNextRegime(rng: () => number): {
  regime: MarketRegime;
  durationYears: number;
} {
  const roll = rng();
  if (roll < 0.35) {
    return { regime: 'bull', durationYears: rng() < 0.5 ? 2 : 3 };
  }
  if (roll < 0.75) {
    return { regime: 'normal', durationYears: rng() < 0.5 ? 2 : 3 };
  }
  if (roll < 0.93) {
    return { regime: 'correction', durationYears: rng() < 0.65 ? 1 : 2 };
  }
  return { regime: 'crash', durationYears: 1 };
}

export function createInitialMarketState(
  currentAge: number,
  seedKey?: string,
  rng?: () => number,
): MarketState {
  const gen = rng ?? createSeededRng(seedKey ?? 'lifearc_market');
  const prices: Record<string, number> = {};
  const priceHistory: Record<string, number[]> = {};

  for (const asset of INVESTMENT_CATALOG) {
    const p0 = roundAssetPrice(asset.basePrice * (0.85 + gen() * 0.2));
    const p1 = computeNextAssetPrice(asset, p0, 'normal', gen);
    const p2 = computeNextAssetPrice(asset, p1, 'normal', gen);
    const p3 = computeNextAssetPrice(asset, p2, 'normal', gen);
    prices[asset.ticker] = p3;
    priceHistory[asset.ticker] = [p0, p1, p2, p3];
  }

  return {
    regime: 'normal',
    regimeYearsRemaining: 2,
    prices,
    priceHistory,
    lastUpdatedAge: Math.max(0, Math.trunc(currentAge)),
  };
}

export function getEffectiveMarketState(
  character: Pick<CharacterProfile, 'id' | 'age' | 'birthYear' | 'finance'>,
): MarketState {
  const existing = character.finance?.marketState;
  const fallback = createInitialMarketState(
    character.age,
    `${character.id}:${character.birthYear}`,
  );
  if (!existing || typeof existing !== 'object') {
    return fallback;
  }

  const prices: Record<string, number> = { ...fallback.prices };
  const priceHistory: Record<string, number[]> = { ...fallback.priceHistory };

  for (const asset of INVESTMENT_CATALOG) {
    const rawPrice = existing.prices?.[asset.ticker];
    if (typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0) {
      prices[asset.ticker] = roundAssetPrice(rawPrice);
    }
    const rawHist = existing.priceHistory?.[asset.ticker];
    if (Array.isArray(rawHist) && rawHist.length > 0) {
      const cleanHist = rawHist
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)
        .map(roundAssetPrice)
        .slice(-MAX_PRICE_HISTORY_POINTS);
      if (cleanHist.length > 0) {
        priceHistory[asset.ticker] = cleanHist;
      }
    }
  }

  const regime: MarketRegime =
    existing.regime && existing.regime in REGIME_META ? existing.regime : 'normal';
  const regimeYearsRemaining =
    typeof existing.regimeYearsRemaining === 'number' &&
    Number.isFinite(existing.regimeYearsRemaining) &&
    existing.regimeYearsRemaining >= 1
      ? Math.trunc(existing.regimeYearsRemaining)
      : 1;

  return {
    regime,
    regimeYearsRemaining,
    prices,
    priceHistory,
    lastUpdatedAge:
      typeof existing.lastUpdatedAge === 'number' && Number.isFinite(existing.lastUpdatedAge)
        ? Math.trunc(existing.lastUpdatedAge)
        : character.age,
  };
}

export interface MarketAdvanceResult {
  marketState: MarketState;
  regimeChangedTo: MarketRegime | null;
  headlineEvent: {
    title: string;
    message: string;
    icon: string;
    category: 'money' | 'misfortune';
  } | null;
}

export function advanceMarketForYear(
  current: MarketState,
  nextAge: number,
  rng: () => number = Math.random,
): MarketAdvanceResult {
  let nextRegime: MarketRegime = current.regime;
  let nextRegimeYears = current.regimeYearsRemaining - 1;
  let regimeChangedTo: MarketRegime | null = null;

  if (nextRegimeYears <= 0) {
    const drawn = drawNextRegime(rng);
    if (drawn.regime !== current.regime) {
      regimeChangedTo = drawn.regime;
    }
    nextRegime = drawn.regime;
    nextRegimeYears = drawn.durationYears;
  }

  const nextPrices: Record<string, number> = {};
  const nextHistory: Record<string, number[]> = {};

  for (const asset of INVESTMENT_CATALOG) {
    const prevPrice =
      typeof current.prices[asset.ticker] === 'number' && current.prices[asset.ticker] > 0
        ? current.prices[asset.ticker]
        : asset.basePrice;
    const updatedPrice = computeNextAssetPrice(asset, prevPrice, nextRegime, rng);
    const prevSeries = Array.isArray(current.priceHistory[asset.ticker])
      ? current.priceHistory[asset.ticker]
      : [prevPrice];
    nextPrices[asset.ticker] = updatedPrice;
    nextHistory[asset.ticker] = [...prevSeries, updatedPrice].slice(-MAX_PRICE_HISTORY_POINTS);
  }

  let headlineEvent: MarketAdvanceResult['headlineEvent'] = null;
  if (regimeChangedTo === 'crash') {
    headlineEvent = {
      title: 'Market Crash',
      message: 'Stocks and crypto tumbled in a sharp market crash this year.',
      icon: '📉',
      category: 'misfortune',
    };
  } else if (regimeChangedTo === 'bull') {
    headlineEvent = {
      title: 'Bull Market Rally',
      message: 'Markets surged into a new bull run, lifting stock and crypto prices.',
      icon: '📈',
      category: 'money',
    };
  }

  return {
    marketState: {
      regime: nextRegime,
      regimeYearsRemaining: nextRegimeYears,
      prices: nextPrices,
      priceHistory: nextHistory,
      lastUpdatedAge: Math.max(0, Math.trunc(nextAge)),
    },
    regimeChangedTo,
    headlineEvent,
  };
}

export function getTickerOneYearChangePct(market: MarketState, ticker: string): number {
  const hist = market.priceHistory[ticker];
  if (!Array.isArray(hist) || hist.length < 2) return 0;
  const prev = hist[hist.length - 2];
  const curr = hist[hist.length - 1];
  if (!Number.isFinite(prev) || prev <= 0 || !Number.isFinite(curr)) return 0;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}
