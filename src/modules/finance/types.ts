import type { CharacterProfile } from '../../types/game';

export type MarketRegime = 'bull' | 'normal' | 'correction' | 'crash';

export type InvestmentCategory = 'etf' | 'stock' | 'bond' | 'crypto';

export type VehicleCategory = 'car' | 'watercraft' | 'aircraft' | 'collectible';

export type CreditStanding = 'excellent' | 'good' | 'fair' | 'poor';

export interface CertificateOfDeposit {
  id: string;
  label: string;
  principal: number;
  apy: number;
  termYears: number;
  yearsRemaining: number;
  openedAtAge: number;
}

export interface PersonalLoan {
  id: string;
  label: string;
  originalPrincipal: number;
  principal: number;
  apr: number;
  annualPayment: number;
  yearsRemaining: number;
  missedPayments: number;
  openedAtAge: number;
}

export interface ActiveApartmentLease {
  id: string;
  catalogId: string;
  name: string;
  annualRent: number;
  startedAtAge: number;
  happinessBonus: number;
}

export interface InvestmentHolding {
  ticker: string;
  shares: number;
  avgCostBasis: number;
  totalInvested: number;
}

export interface MarketState {
  regime: MarketRegime;
  regimeYearsRemaining: number;
  prices: Record<string, number>;
  priceHistory: Record<string, number[]>;
  lastUpdatedAge: number;
}

export interface OwnedVehicle {
  id: string;
  catalogId: string;
  name: string;
  category: VehicleCategory;
  purchasePrice: number;
  marketValue: number;
  annualUpkeep: number;
  condition: number;
  purchaseAge: number;
}

export interface PlayerFinanceState {
  savingsAccountActive: boolean;
  cds: CertificateOfDeposit[];
  loans: PersonalLoan[];
  activeLease: ActiveApartmentLease | null;
  creditMissedPayments: number;
  marketState?: MarketState;
  holdings?: InvestmentHolding[];
  realizedGains?: number;
  vehicles?: OwnedVehicle[];
  lastYearPassiveIncome?: number;
}

export interface FinanceActionResult {
  character: CharacterProfile;
  ok: boolean;
  reason?: string;
  message?: string;
}
