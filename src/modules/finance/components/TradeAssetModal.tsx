import React, { useState } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import { Modal } from '../../../components/ui/Modal';
import type { CharacterProfile } from '../../../types/game';
import { MIN_TRADE_AMOUNT, type InvestmentAssetListing } from '../data/investmentCatalog';
import {
  buyInvestment,
  previewBuyTrade,
  previewSellTrade,
  sellInvestment,
} from '../services/investmentService';
import { getTickerOneYearChangePct } from '../services/marketService';
import type { FinanceActionResult, InvestmentHolding, MarketState } from '../types';
import { AssetPriceChart } from './AssetPriceChart';

interface TradeAssetModalProps {
  asset: InvestmentAssetListing;
  holding: InvestmentHolding | null;
  marketState: MarketState;
  character: CharacterProfile;
  incarcerated: boolean;
  onClose: () => void;
  onTradeSuccess: (updated: CharacterProfile, message: string) => void;
}

function formatPrice(price: number): string {
  if (price < 10) return `$${price.toFixed(2)}`;
  if (price < 1000) return `$${price.toFixed(2)}`;
  return `$${Math.round(price).toLocaleString()}`;
}

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

export const TradeAssetModal: React.FC<TradeAssetModalProps> = ({
  asset,
  holding,
  marketState,
  character,
  incarcerated,
  onClose,
  onTradeSuccess,
}) => {
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const [amountInput, setAmountInput] = useState('500');
  const [sellAllFlag, setSellAllFlag] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentPrice = marketState.prices[asset.ticker] ?? asset.basePrice;
  const history = marketState.priceHistory[asset.ticker] ?? [currentPrice];
  const changePct = getTickerOneYearChangePct(marketState, asset.ticker);
  const heldValue = holding ? Math.round(holding.shares * currentPrice) : 0;
  const costBasis = holding ? Math.round(holding.totalInvested) : 0;
  const unrealized = heldValue - costBasis;
  const unrealizedPct =
    costBasis > 0 ? Number(((unrealized / costBasis) * 100).toFixed(1)) : 0;

  const numericAmount = Math.max(0, Math.round(Number(amountInput) || 0));
  const buyPreview = previewBuyTrade(currentPrice, asset.feeRate, numericAmount);
  const sellPreview = previewSellTrade(
    currentPrice,
    asset.feeRate,
    holding?.shares ?? 0,
    sellAllFlag ? 'all' : numericAmount,
  );

  const executeTrade = () => {
    setError(null);
    let res: FinanceActionResult;
    if (mode === 'buy') {
      res = buyInvestment(character, asset.ticker, numericAmount);
    } else {
      res = sellInvestment(
        character,
        asset.ticker,
        sellAllFlag ? 'all' : numericAmount,
      );
    }

    if (!res.ok) {
      setError(res.reason ?? 'Order could not be completed.');
      return;
    }

    onTradeSuccess(res.character, res.message ?? 'Trade executed.');
    onClose();
  };

  return (
    <Modal
      isOpen
      title={`${asset.ticker} • ${asset.name}`}
      onClose={onClose}
      maxWidth="lg"
      actions={
        <>
          <CartoonButton
            variant={mode === 'buy' ? 'emerald' : 'amber'}
            fullWidth
            disabled={
              incarcerated ||
              (mode === 'buy' && (numericAmount < MIN_TRADE_AMOUNT || character.cash < numericAmount)) ||
              (mode === 'sell' && (!holding || sellPreview.sharesToSell <= 0))
            }
            onClick={executeTrade}
          >
            {mode === 'buy'
              ? `Confirm Buy (${money(numericAmount)})`
              : sellAllFlag
                ? `Sell All ${asset.ticker}`
                : `Confirm Sell (${money(sellPreview.grossProceeds)})`}
          </CartoonButton>
          <CartoonButton variant="white" fullWidth onClick={onClose}>
            Cancel
          </CartoonButton>
        </>
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-lg font-black font-mono text-slate-950">
            {formatPrice(currentPrice)}
          </div>
          <div className="text-[10px] font-bold text-slate-500">
            {asset.sector} • {asset.riskLabel} Risk • {(asset.feeRate * 100).toFixed(2)}% fee
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {asset.dividendYield > 0 && (
            <Badge variant="sky" size="xs">
              {(asset.dividendYield * 100).toFixed(1)}% Yield
            </Badge>
          )}
          <Badge variant={changePct >= 0 ? 'emerald' : 'rose'} size="xs">
            {changePct >= 0 ? '+' : ''}
            {changePct}% 1Y
          </Badge>
        </div>
      </div>

      <AssetPriceChart
        ticker={asset.ticker}
        points={history}
        currentAge={character.age}
        positive={changePct >= 0}
        avgCostBasis={holding?.avgCostBasis ?? null}
      />

      <p className="text-[11px] font-bold text-slate-600">{asset.description}</p>

      {holding && (
        <div className="rounded-xl border-2 border-slate-900 bg-sky-50 p-2.5 text-[11px] font-bold text-slate-700 grid grid-cols-3 gap-2">
          <div>
            <div className="text-[10px] text-slate-500">Owned</div>
            <div className="font-mono text-slate-950">{holding.shares.toFixed(4)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Value</div>
            <div className="font-mono text-slate-950">{money(heldValue)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">P&amp;L</div>
            <div
              className={`font-mono font-black ${
                unrealized >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {unrealized >= 0 ? '+' : ''}
              {unrealizedPct}%
            </div>
          </div>
        </div>
      )}

      {/* Buy / Sell Mode Toggle */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setMode('buy');
            setSellAllFlag(false);
            setError(null);
          }}
          className={`px-3 py-1.5 rounded-xl border-2 border-slate-900 text-xs font-black cursor-pointer ${
            mode === 'buy' ? 'bg-emerald-400 text-slate-950' : 'bg-white text-slate-700'
          }`}
        >
          Buy
        </button>
        <button
          type="button"
          disabled={!holding}
          onClick={() => {
            setMode('sell');
            setSellAllFlag(true);
            setAmountInput(String(Math.max(0, heldValue)));
            setError(null);
          }}
          className={`px-3 py-1.5 rounded-xl border-2 border-slate-900 text-xs font-black cursor-pointer disabled:opacity-40 ${
            mode === 'sell' ? 'bg-amber-400 text-slate-950' : 'bg-white text-slate-700'
          }`}
        >
          Sell
        </button>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1.5">
        {mode === 'buy'
          ? [
              { label: '$250', val: 250 },
              { label: '$1k', val: 1000 },
              { label: '$5k', val: 5000 },
              { label: '50% Cash', val: Math.max(MIN_TRADE_AMOUNT, Math.round(character.cash * 0.5)) },
              { label: 'Max Cash', val: Math.max(0, Math.round(character.cash)) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setAmountInput(String(preset.val));
                  setError(null);
                }}
                className="px-2 py-1 rounded-lg border border-slate-900 bg-slate-100 hover:bg-slate-200 text-[10px] font-black text-slate-900 cursor-pointer"
              >
                {preset.label}
              </button>
            ))
          : [
              { label: '25%', frac: 0.25 },
              { label: '50%', frac: 0.5 },
              { label: '75%', frac: 0.75 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setSellAllFlag(false);
                  setAmountInput(String(Math.max(1, Math.round(heldValue * preset.frac))));
                  setError(null);
                }}
                className="px-2 py-1 rounded-lg border border-slate-900 bg-slate-100 hover:bg-slate-200 text-[10px] font-black text-slate-900 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
        {mode === 'sell' && (
          <button
            type="button"
            onClick={() => {
              setSellAllFlag(true);
              setAmountInput(String(Math.max(0, heldValue)));
              setError(null);
            }}
            className={`px-2 py-1 rounded-lg border border-slate-900 text-[10px] font-black cursor-pointer ${
              sellAllFlag ? 'bg-amber-300 text-slate-950' : 'bg-slate-100 text-slate-900'
            }`}
          >
            Sell All
          </button>
        )}
      </div>

      <input
        type="number"
        min={1}
        step={50}
        value={amountInput}
        onChange={(e) => {
          setSellAllFlag(false);
          setAmountInput(e.target.value);
          setError(null);
        }}
        aria-label="Order dollar amount"
        className="w-full rounded-xl border-2 border-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-950 bg-white"
      />

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] font-bold text-slate-600 flex flex-col gap-1">
        {mode === 'buy' ? (
          <>
            <div className="flex justify-between">
              <span>Brokerage fee ({(asset.feeRate * 100).toFixed(2)}%)</span>
              <span className="font-mono text-slate-900">{money(buyPreview.fee)}</span>
            </div>
            <div className="flex justify-between">
              <span>Estimated shares</span>
              <span className="font-mono text-slate-950">{buyPreview.shares.toFixed(4)}</span>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-between">
              <span>Shares to sell</span>
              <span className="font-mono text-slate-950">
                {sellPreview.sharesToSell.toFixed(4)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Fee &amp; Net cash proceeds</span>
              <span className="font-mono text-emerald-800">
                {money(sellPreview.netProceeds)} (-{money(sellPreview.fee)})
              </span>
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="rounded-xl border-2 border-rose-700 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900">
          {error}
        </div>
      )}
    </Modal>
  );
};
