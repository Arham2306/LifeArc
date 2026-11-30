import type { InvestmentCategory } from '../types';

export interface InvestmentAssetListing {
  ticker: string;
  name: string;
  category: InvestmentCategory;
  sector: string;
  basePrice: number;
  expectedReturn: number;
  volatility: number;
  dividendYield: number;
  feeRate: number;
  riskLabel: 'Very Low' | 'Low' | 'Moderate' | 'High' | 'Very High' | 'Extreme';
  description: string;
}

export const MIN_TRADE_AMOUNT = 50;
export const MAX_PRICE_HISTORY_POINTS = 6;
export const EQUITY_FEE_RATE = 0.005;
export const BOND_FEE_RATE = 0.0025;
export const CRYPTO_FEE_RATE = 0.015;

export const INVESTMENT_CATALOG: readonly InvestmentAssetListing[] = [
  // 3 Index ETFs
  {
    ticker: 'VTIQ',
    name: 'Broad Market Index',
    category: 'etf',
    sector: 'Total Market ETF',
    basePrice: 100,
    expectedReturn: 0.08,
    volatility: 0.14,
    dividendYield: 0.018,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Moderate',
    description: 'Low-cost core index spanning major industries and steady long-term growth.',
  },
  {
    ticker: 'TECH',
    name: 'Global Tech Leaders',
    category: 'etf',
    sector: 'Technology ETF',
    basePrice: 140,
    expectedReturn: 0.11,
    volatility: 0.22,
    dividendYield: 0.006,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'High',
    description: 'Concentrated basket of top software, cloud, and semiconductor companies.',
  },
  {
    ticker: 'DIVD',
    name: 'Dividend Aristocrats',
    category: 'etf',
    sector: 'Income ETF',
    basePrice: 85,
    expectedReturn: 0.065,
    volatility: 0.1,
    dividendYield: 0.038,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Low',
    description: 'Mature cash-generating companies delivering dependable yearly dividends.',
  },

  // 6 Individual Stocks
  {
    ticker: 'APEX',
    name: 'Apex Devices',
    category: 'stock',
    sector: 'Consumer Tech',
    basePrice: 185,
    expectedReturn: 0.12,
    volatility: 0.24,
    dividendYield: 0.01,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'High',
    description: 'Flagship smartphone and ecosystem giant with global pricing power.',
  },
  {
    ticker: 'VITA',
    name: 'VitaGen Bio',
    category: 'stock',
    sector: 'Biotech',
    basePrice: 62,
    expectedReturn: 0.11,
    volatility: 0.38,
    dividendYield: 0,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Very High',
    description: 'Clinical biotech innovator with volatile trial catalysts and high upside.',
  },
  {
    ticker: 'GRID',
    name: 'TerraGrid Energy',
    category: 'stock',
    sector: 'Energy & Utilities',
    basePrice: 74,
    expectedReturn: 0.075,
    volatility: 0.2,
    dividendYield: 0.032,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Moderate',
    description: 'Power infrastructure operator paying strong energy dividends.',
  },
  {
    ticker: 'CART',
    name: 'MegaMart Retail',
    category: 'stock',
    sector: 'Consumer Defensive',
    basePrice: 92,
    expectedReturn: 0.07,
    volatility: 0.13,
    dividendYield: 0.021,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Low',
    description: 'Recession-resistant grocery and wholesale retail powerhouse.',
  },
  {
    ticker: 'VAULT',
    name: 'Meridian Bancorp',
    category: 'stock',
    sector: 'Financials',
    basePrice: 58,
    expectedReturn: 0.08,
    volatility: 0.18,
    dividendYield: 0.028,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Moderate',
    description: 'Major commercial bank sensitive to economic cycles with solid payouts.',
  },
  {
    ticker: 'NEURO',
    name: 'NeuroForge AI',
    category: 'stock',
    sector: 'Artificial Intelligence',
    basePrice: 48,
    expectedReturn: 0.16,
    volatility: 0.48,
    dividendYield: 0,
    feeRate: EQUITY_FEE_RATE,
    riskLabel: 'Extreme',
    description: 'High-beta AI compute startup capable of explosive bull runs or steep drops.',
  },

  // 2 Bonds
  {
    ticker: 'US10',
    name: '10-Year Treasury Bond',
    category: 'bond',
    sector: 'Government Bond',
    basePrice: 100,
    expectedReturn: 0.01,
    volatility: 0.04,
    dividendYield: 0.045,
    feeRate: BOND_FEE_RATE,
    riskLabel: 'Very Low',
    description: 'Sovereign defensive bond providing reliable annual coupon income.',
  },
  {
    ticker: 'CORP',
    name: 'Investment-Grade Corp Bond',
    category: 'bond',
    sector: 'Corporate Bond',
    basePrice: 100,
    expectedReturn: 0.015,
    volatility: 0.06,
    dividendYield: 0.058,
    feeRate: BOND_FEE_RATE,
    riskLabel: 'Low',
    description: 'Blue-chip corporate debt offering higher fixed annual coupon payouts.',
  },

  // 4 Cryptocurrencies
  {
    ticker: 'BITC',
    name: 'BitCoinX',
    category: 'crypto',
    sector: 'Layer-1 Crypto',
    basePrice: 24000,
    expectedReturn: 0.18,
    volatility: 0.55,
    dividendYield: 0,
    feeRate: CRYPTO_FEE_RATE,
    riskLabel: 'Very High',
    description: 'Flagship decentralized digital store of value with dramatic multi-year cycles.',
  },
  {
    ticker: 'ETHR',
    name: 'EtherChain',
    category: 'crypto',
    sector: 'Smart Contract Crypto',
    basePrice: 1800,
    expectedReturn: 0.17,
    volatility: 0.62,
    dividendYield: 0,
    feeRate: CRYPTO_FEE_RATE,
    riskLabel: 'Very High',
    description: 'Programmable smart-contract network driven by developer & DeFi demand.',
  },
  {
    ticker: 'SOLR',
    name: 'PulseNet',
    category: 'crypto',
    sector: 'High-Speed Crypto',
    basePrice: 65,
    expectedReturn: 0.2,
    volatility: 0.75,
    dividendYield: 0,
    feeRate: CRYPTO_FEE_RATE,
    riskLabel: 'Extreme',
    description: 'High-throughput altcoin with massive rallies and steep drawdowns.',
  },
  {
    ticker: 'DOGEY',
    name: 'ShibaRocket',
    category: 'crypto',
    sector: 'Meme Coin',
    basePrice: 0.25,
    expectedReturn: 0.15,
    volatility: 0.95,
    dividendYield: 0,
    feeRate: CRYPTO_FEE_RATE,
    riskLabel: 'Extreme',
    description: 'Speculative meme coin with lottery-style spikes and brutal crashes.',
  },
];

export function getInvestmentAsset(ticker: string): InvestmentAssetListing | undefined {
  return INVESTMENT_CATALOG.find((item) => item.ticker === ticker);
}

export function getInvestmentsByCategory(
  category: InvestmentCategory,
): InvestmentAssetListing[] {
  return INVESTMENT_CATALOG.filter((item) => item.category === category);
}
