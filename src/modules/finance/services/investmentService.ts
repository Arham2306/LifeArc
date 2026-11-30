import type { CharacterProfile, LifeEvent } from '../../../types/game';
import { createId } from '../../../utils/id';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import { FINANCE_MIN_AGE } from '../data/bankingCatalog';
import {
  MIN_TRADE_AMOUNT,
  getInvestmentAsset,
  type InvestmentAssetListing,
} from '../data/investmentCatalog';
import type {
  FinanceActionResult,
  InvestmentHolding,
  PlayerFinanceState,
} from '../types';
import {
  getActiveHoldings,
  getSanitizedFinanceState,
} from './financeSelectors';
import {
  getEffectiveMarketState,
  getTickerOneYearChangePct,
} from './marketService';

export interface HoldingWithMetrics {
  holding: InvestmentHolding;
  asset: InvestmentAssetListing;
  currentPrice: number;
  marketValue: number;
  costBasis: number;
  unrealizedGain: number;
  unrealizedGainPct: number;
  estimatedAnnualDividend: number;
  oneYearChangePct: number;
}

export interface PortfolioSummary {
  totalMarketValue: number;
  totalCostBasis: number;
  unrealizedGain: number;
  unrealizedGainPct: number;
  realizedGains: number;
  estimatedAnnualDividends: number;
  holdingCount: number;
  holdingsWithMetrics: HoldingWithMetrics[];
}

export function roundShares(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 10000) / 10000;
}

function tradeEvent(
  character: CharacterProfile,
  title: string,
  message: string,
  icon = '📈',
): LifeEvent {
  return {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title,
    message,
    category: 'money',
    icon,
  };
}

function validateTradingAccess(character: CharacterProfile): string | null {
  if (!character.isAlive) {
    return 'Trading is unavailable after death.';
  }
  if (character.age < FINANCE_MIN_AGE) {
    return `Investing unlocks at age ${FINANCE_MIN_AGE}.`;
  }
  if (isCurrentlyIncarcerated(character)) {
    return 'Market trading is locked while incarcerated.';
  }
  return null;
}

export function previewBuyTrade(
  price: number,
  feeRate: number,
  dollarAmount: number,
): { fee: number; netInvested: number; shares: number } {
  const gross = Number.isFinite(dollarAmount) ? Math.max(0, Math.round(dollarAmount)) : 0;
  if (gross <= 0 || !Number.isFinite(price) || price <= 0) {
    return { fee: 0, netInvested: 0, shares: 0 };
  }
  const fee = Math.min(gross, Math.max(1, Math.round(gross * feeRate)));
  const netInvested = Math.max(0, gross - fee);
  const shares = roundShares(netInvested / price);
  return { fee, netInvested, shares };
}

export function previewSellTrade(
  price: number,
  feeRate: number,
  heldShares: number,
  dollarAmountOrAll: number | 'all',
): { sharesToSell: number; grossProceeds: number; fee: number; netProceeds: number } {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(heldShares) || heldShares <= 0) {
    return { sharesToSell: 0, grossProceeds: 0, fee: 0, netProceeds: 0 };
  }
  const fullGross = heldShares * price;
  const sellingAll =
    dollarAmountOrAll === 'all' ||
    (typeof dollarAmountOrAll === 'number' &&
      Number.isFinite(dollarAmountOrAll) &&
      dollarAmountOrAll >= fullGross - 0.5);

  const sharesToSell = sellingAll
    ? heldShares
    : roundShares(Math.min(heldShares, Math.max(0, dollarAmountOrAll) / price));
  const grossProceeds = Math.round(sharesToSell * price);
  if (grossProceeds <= 0 || sharesToSell <= 0) {
    return { sharesToSell: 0, grossProceeds: 0, fee: 0, netProceeds: 0 };
  }
  const fee = Math.min(grossProceeds, Math.max(1, Math.round(grossProceeds * feeRate)));
  const netProceeds = Math.max(0, grossProceeds - fee);
  return { sharesToSell, grossProceeds, fee, netProceeds };
}

export function buyInvestment(
  character: CharacterProfile,
  ticker: string,
  rawDollarAmount: number,
): FinanceActionResult {
  const blocked = validateTradingAccess(character);
  if (blocked) return { character, ok: false, reason: blocked };

  const asset = getInvestmentAsset(ticker);
  if (!asset) return { character, ok: false, reason: 'Investment asset not found.' };

  const amount = Number.isFinite(rawDollarAmount) ? Math.round(rawDollarAmount) : 0;
  if (amount < MIN_TRADE_AMOUNT) {
    return {
      character,
      ok: false,
      reason: `Minimum order size is $${MIN_TRADE_AMOUNT}.`,
    };
  }
  if (character.cash < amount) {
    return {
      character,
      ok: false,
      reason: `You need $${amount.toLocaleString()} in wallet cash for this order.`,
    };
  }

  const finance = getSanitizedFinanceState(character);
  const market = getEffectiveMarketState(character);
  const price = market.prices[asset.ticker] ?? asset.basePrice;
  const { fee, netInvested, shares } = previewBuyTrade(price, asset.feeRate, amount);

  if (shares <= 0 || netInvested <= 0) {
    return {
      character,
      ok: false,
      reason: 'Order amount is too small at the current share price.',
    };
  }

  const currentHoldings = getActiveHoldings(character);
  const existing = currentHoldings.find((h) => h.ticker === asset.ticker);
  const nextHoldings: InvestmentHolding[] = existing
    ? currentHoldings.map((h) => {
        if (h.ticker !== asset.ticker) return h;
        const totalShares = roundShares(h.shares + shares);
        const combinedCost = h.totalInvested + netInvested;
        return {
          ticker: asset.ticker,
          shares: totalShares,
          avgCostBasis: totalShares > 0 ? Number((combinedCost / totalShares).toFixed(4)) : price,
          totalInvested: Math.round(combinedCost),
        };
      })
    : [
        ...currentHoldings,
        {
          ticker: asset.ticker,
          shares,
          avgCostBasis: Number((netInvested / shares).toFixed(4)),
          totalInvested: netInvested,
        },
      ];

  const nextFinance: PlayerFinanceState = {
    ...finance,
    marketState: market,
    holdings: nextHoldings,
  };
  const nextCash = Math.round(character.cash - amount);

  const updated = stampPlayerNetWorth({
    ...character,
    cash: nextCash,
    finance: nextFinance,
    timeline: [
      ...character.timeline,
      tradeEvent(
        character,
        `Bought ${asset.ticker}`,
        `Bought ${shares} ${asset.ticker} for $${amount.toLocaleString()} ($${fee.toLocaleString()} fee).`,
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Bought ${shares} ${asset.ticker} at $${price.toLocaleString()} ($${fee.toLocaleString()} fee).`,
  };
}

export function sellInvestment(
  character: CharacterProfile,
  ticker: string,
  rawDollarAmountOrAll: number | 'all',
): FinanceActionResult {
  const blocked = validateTradingAccess(character);
  if (blocked) return { character, ok: false, reason: blocked };

  const asset = getInvestmentAsset(ticker);
  if (!asset) return { character, ok: false, reason: 'Investment asset not found.' };

  const finance = getSanitizedFinanceState(character);
  const holdings = getActiveHoldings(character);
  const existing = holdings.find((h) => h.ticker === asset.ticker);
  if (!existing || existing.shares <= 0) {
    return { character, ok: false, reason: `You do not own any ${asset.ticker}.` };
  }

  const market = getEffectiveMarketState(character);
  const price = market.prices[asset.ticker] ?? asset.basePrice;
  const fullPositionValue = existing.shares * price;

  if (
    rawDollarAmountOrAll !== 'all' &&
    fullPositionValue >= MIN_TRADE_AMOUNT &&
    (!Number.isFinite(rawDollarAmountOrAll) || rawDollarAmountOrAll < MIN_TRADE_AMOUNT)
  ) {
    return {
      character,
      ok: false,
      reason: `Minimum partial sell order is $${MIN_TRADE_AMOUNT}.`,
    };
  }

  const { sharesToSell, fee, netProceeds } = previewSellTrade(
    price,
    asset.feeRate,
    existing.shares,
    rawDollarAmountOrAll,
  );

  if (sharesToSell <= 0) {
    return { character, ok: false, reason: 'Enter a valid sell amount.' };
  }

  const soldRatio = Math.min(1, sharesToSell / existing.shares);
  const costBasisSold = Math.round(existing.totalInvested * soldRatio);
  const realizedDelta = netProceeds - costBasisSold;

  const remainingShares = roundShares(existing.shares - sharesToSell);
  const nextHoldings: InvestmentHolding[] =
    remainingShares < 0.0001
      ? holdings.filter((h) => h.ticker !== asset.ticker)
      : holdings.map((h) =>
          h.ticker === asset.ticker
            ? {
                ...h,
                shares: remainingShares,
                totalInvested: Math.max(0, Math.round(h.totalInvested - costBasisSold)),
              }
            : h,
        );

  const nextFinance: PlayerFinanceState = {
    ...finance,
    marketState: market,
    holdings: nextHoldings,
    realizedGains: Math.round((finance.realizedGains ?? 0) + realizedDelta),
  };

  const nextCash = Math.round(character.cash + netProceeds);
  const updated = stampPlayerNetWorth({
    ...character,
    cash: nextCash,
    finance: nextFinance,
    timeline: [
      ...character.timeline,
      tradeEvent(
        character,
        `Sold ${asset.ticker}`,
        `Sold ${sharesToSell} ${asset.ticker} for $${netProceeds.toLocaleString()} net ($${fee.toLocaleString()} fee).`,
        '💵',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Sold ${sharesToSell} ${asset.ticker} for $${netProceeds.toLocaleString()} net.`,
  };
}

export function calculatePortfolioSummary(character: CharacterProfile): PortfolioSummary {
  const finance = getSanitizedFinanceState(character);
  const holdings = getActiveHoldings(character);
  const market = getEffectiveMarketState(character);
  const holdingsWithMetrics: HoldingWithMetrics[] = [];

  let totalMarketValue = 0;
  let totalCostBasis = 0;
  let estimatedAnnualDividends = 0;

  for (const holding of holdings) {
    const asset = getInvestmentAsset(holding.ticker);
    if (!asset) continue;
    const currentPrice = market.prices[asset.ticker] ?? asset.basePrice;
    const marketValue = Math.round(holding.shares * currentPrice);
    const costBasis = Math.round(holding.totalInvested);
    const unrealizedGain = marketValue - costBasis;
    const unrealizedGainPct =
      costBasis > 0 ? Number(((unrealizedGain / costBasis) * 100).toFixed(1)) : 0;
    const estimatedAnnualDividend = Math.round(
      holding.shares * currentPrice * asset.dividendYield,
    );
    const oneYearChangePct = getTickerOneYearChangePct(market, asset.ticker);

    totalMarketValue += marketValue;
    totalCostBasis += costBasis;
    estimatedAnnualDividends += estimatedAnnualDividend;

    holdingsWithMetrics.push({
      holding,
      asset,
      currentPrice,
      marketValue,
      costBasis,
      unrealizedGain,
      unrealizedGainPct,
      estimatedAnnualDividend,
      oneYearChangePct,
    });
  }

  const unrealizedGain = totalMarketValue - totalCostBasis;
  const unrealizedGainPct =
    totalCostBasis > 0 ? Number(((unrealizedGain / totalCostBasis) * 100).toFixed(1)) : 0;

  return {
    totalMarketValue,
    totalCostBasis,
    unrealizedGain,
    unrealizedGainPct,
    realizedGains: Math.round(finance.realizedGains ?? 0),
    estimatedAnnualDividends,
    holdingCount: holdingsWithMetrics.length,
    holdingsWithMetrics,
  };
}
