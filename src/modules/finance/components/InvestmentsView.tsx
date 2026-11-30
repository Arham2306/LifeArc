import React, { useState } from 'react';
import { Lock, TrendingUp } from 'lucide-react';
import { ActionOutcomeModal } from '../../../components/ui/ActionOutcomeModal';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import type { CharacterProfile } from '../../../types/game';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import {
  INVESTMENT_CATALOG,
  type InvestmentAssetListing,
} from '../data/investmentCatalog';
import { calculatePortfolioSummary } from '../services/investmentService';
import {
  getEffectiveMarketState,
  getMarketRegimeMeta,
  getTickerOneYearChangePct,
} from '../services/marketService';
import type { InvestmentCategory } from '../types';
import { TradeAssetModal } from './TradeAssetModal';

type FilterTab = 'all' | 'portfolio' | InvestmentCategory;

interface InvestmentsViewProps {
  character: CharacterProfile;
  onUpdateCharacter: (updated: CharacterProfile) => void;
}

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

function formatPrice(price: number): string {
  return price < 1000 ? `$${price.toFixed(2)}` : `$${Math.round(price).toLocaleString()}`;
}

const FILTER_TABS: ReadonlyArray<{ id: FilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'portfolio', label: 'My Portfolio' },
  { id: 'etf', label: 'ETFs' },
  { id: 'stock', label: 'Stocks' },
  { id: 'bond', label: 'Bonds' },
  { id: 'crypto', label: 'Crypto' },
];

export const InvestmentsView: React.FC<InvestmentsViewProps> = ({
  character,
  onUpdateCharacter,
}) => {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [selectedAsset, setSelectedAsset] = useState<InvestmentAssetListing | null>(null);
  const [outcomeMsg, setOutcomeMsg] = useState<string | null>(null);

  const incarcerated = isCurrentlyIncarcerated(character);
  const market = getEffectiveMarketState(character);
  const regimeMeta = getMarketRegimeMeta(market.regime);
  const portfolio = calculatePortfolioSummary(character);

  const holdingByTicker = new Map(
    portfolio.holdingsWithMetrics.map((item) => [item.asset.ticker, item]),
  );

  const filteredAssets = INVESTMENT_CATALOG.filter((asset) => {
    if (filter === 'all') return true;
    if (filter === 'portfolio') return holdingByTicker.has(asset.ticker);
    return asset.category === filter;
  });

  return (
    <div className="flex flex-col gap-3">
      {/* Portfolio KPI & Macro Regime Card */}
      <div className="rounded-2xl border-2 border-slate-900 bg-indigo-50 p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl border-2 border-slate-900 bg-indigo-300 flex items-center justify-center flex-shrink-0">
              <TrendingUp className="w-4 h-4 text-slate-950 stroke-[2.5]" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase text-indigo-900">
                Portfolio Value
              </div>
              <div className="text-base font-black font-mono text-slate-950">
                {money(portfolio.totalMarketValue)}
              </div>
            </div>
          </div>
          <Badge variant={regimeMeta.badgeVariant} size="xs">
            {regimeMeta.label}
          </Badge>
        </div>

        <p className="text-[11px] font-bold text-slate-600">{regimeMeta.summary}</p>

        <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-slate-600">
          <div className="rounded-xl border border-slate-200 bg-white p-2">
            <div>Unrealized</div>
            <div
              className={`font-mono font-black mt-0.5 ${
                portfolio.unrealizedGain >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {portfolio.unrealizedGain >= 0 ? '+' : ''}
              {money(portfolio.unrealizedGain)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-2">
            <div>Divs/yr</div>
            <div className="font-mono font-black text-emerald-700 mt-0.5">
              +{money(portfolio.estimatedAnnualDividends)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-2">
            <div>Realized</div>
            <div
              className={`font-mono font-black mt-0.5 ${
                portfolio.realizedGains >= 0 ? 'text-slate-950' : 'text-rose-700'
              }`}
            >
              {portfolio.realizedGains >= 0 ? '+' : ''}
              {money(portfolio.realizedGains)}
            </div>
          </div>
        </div>
      </div>

      {incarcerated && (
        <div className="rounded-2xl border-2 border-rose-800 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900 flex items-center gap-2">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span>Market trading is locked while incarcerated. Dividends still pay yearly.</span>
        </div>
      )}

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2.5 py-1.5 rounded-xl border-2 border-slate-900 text-[11px] font-black transition-all cursor-pointer ${
              filter === tab.id
                ? 'bg-indigo-400 text-slate-950 shadow-[1.5px_1.5px_0_#0f172a]'
                : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
            {tab.id === 'portfolio' && portfolio.holdingCount > 0
              ? ` (${portfolio.holdingCount})`
              : ''}
          </button>
        ))}
      </div>

      {/* Single-Column Ticker List */}
      <div className="flex flex-col gap-2">
        {filteredAssets.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center text-[11px] font-bold text-slate-500">
            You do not own any investments yet. Pick an ETF, stock, bond, or crypto below to start compounding wealth.
          </div>
        ) : (
          filteredAssets.map((asset) => {
            const price = market.prices[asset.ticker] ?? asset.basePrice;
            const changePct = getTickerOneYearChangePct(market, asset.ticker);
            const metrics = holdingByTicker.get(asset.ticker);

            return (
              <div
                key={asset.ticker}
                className="w-full rounded-2xl border-2 border-slate-900 bg-white p-3 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded-md border border-slate-900 bg-slate-100 text-[10px] font-black font-mono text-slate-950">
                        {asset.ticker}
                      </span>
                      <span className="text-xs font-black text-slate-950 truncate">
                        {asset.name}
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-slate-500 mt-0.5">
                      {asset.sector} • {asset.riskLabel} Risk
                      {asset.dividendYield > 0
                        ? ` • ${(asset.dividendYield * 100).toFixed(1)}% Yield`
                        : ''}
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-xs font-black font-mono text-slate-950">
                      {formatPrice(price)}
                    </div>
                    <Badge variant={changePct >= 0 ? 'emerald' : 'rose'} size="xs">
                      {changePct >= 0 ? '+' : ''}
                      {changePct}%
                    </Badge>
                  </div>
                </div>

                {metrics && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 flex items-center justify-between text-[10px] font-bold text-slate-700">
                    <span>
                      Held: {metrics.holding.shares.toFixed(4)} ({money(metrics.marketValue)})
                    </span>
                    <span
                      className={`font-mono font-black ${
                        metrics.unrealizedGain >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {metrics.unrealizedGain >= 0 ? '+' : ''}
                      {money(metrics.unrealizedGain)} ({metrics.unrealizedGainPct >= 0 ? '+' : ''}
                      {metrics.unrealizedGainPct}%)
                    </span>
                  </div>
                )}

                <CartoonButton
                  variant={metrics ? 'sky' : 'white'}
                  size="sm"
                  fullWidth
                  onClick={() => setSelectedAsset(asset)}
                >
                  {metrics ? `Trade ${asset.ticker}` : `Buy / Inspect ${asset.ticker}`}
                </CartoonButton>
              </div>
            );
          })
        )}
      </div>

      {selectedAsset && (
        <TradeAssetModal
          asset={selectedAsset}
          holding={holdingByTicker.get(selectedAsset.ticker)?.holding ?? null}
          marketState={market}
          character={character}
          incarcerated={incarcerated}
          onClose={() => setSelectedAsset(null)}
          onTradeSuccess={(updated, message) => {
            onUpdateCharacter(updated);
            setOutcomeMsg(message);
          }}
        />
      )}

      {outcomeMsg && (
        <ActionOutcomeModal
          isOpen
          onClose={() => setOutcomeMsg(null)}
          title="Order Executed"
          message={outcomeMsg}
          continueVariant="emerald"
        />
      )}
    </div>
  );
};
