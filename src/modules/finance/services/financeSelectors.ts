import type { CharacterProfile } from '../../../types/game';
import { SAVINGS_ANNUAL_APY } from '../data/bankingCatalog';
import { getInvestmentAsset } from '../data/investmentCatalog';
import type {
  ActiveApartmentLease,
  CertificateOfDeposit,
  CreditStanding,
  InvestmentHolding,
  OwnedVehicle,
  PersonalLoan,
  PlayerFinanceState,
} from '../types';

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createEmptyFinanceState(): PlayerFinanceState {
  return {
    savingsAccountActive: false,
    cds: [],
    loans: [],
    activeLease: null,
    creditMissedPayments: 0,
  };
}

export function isValidCd(value: unknown): value is CertificateOfDeposit {
  if (!isPlainRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.trim() === '') return false;
  if (typeof value.label !== 'string' || value.label.trim() === '') return false;
  if (!finiteNumber(value.principal) || value.principal <= 0) return false;
  if (!finiteNumber(value.apy) || value.apy < 0) return false;
  if (!finiteNumber(value.termYears) || value.termYears < 1) return false;
  if (!finiteNumber(value.yearsRemaining) || value.yearsRemaining < 0) return false;
  if (!finiteNumber(value.openedAtAge) || value.openedAtAge < 0) return false;
  return true;
}

export function isValidPersonalLoan(value: unknown): value is PersonalLoan {
  if (!isPlainRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.trim() === '') return false;
  if (typeof value.label !== 'string' || value.label.trim() === '') return false;
  if (!finiteNumber(value.originalPrincipal) || value.originalPrincipal <= 0) return false;
  if (!finiteNumber(value.principal) || value.principal <= 0) return false;
  if (!finiteNumber(value.apr) || value.apr < 0) return false;
  if (!finiteNumber(value.annualPayment) || value.annualPayment < 0) return false;
  if (!finiteNumber(value.yearsRemaining) || value.yearsRemaining < 0) return false;
  if (!finiteNumber(value.missedPayments) || value.missedPayments < 0) return false;
  if (!finiteNumber(value.openedAtAge) || value.openedAtAge < 0) return false;
  return true;
}

export function isValidApartmentLease(value: unknown): value is ActiveApartmentLease {
  if (!isPlainRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.trim() === '') return false;
  if (typeof value.catalogId !== 'string' || value.catalogId.trim() === '') return false;
  if (typeof value.name !== 'string' || value.name.trim() === '') return false;
  if (!finiteNumber(value.annualRent) || value.annualRent <= 0) return false;
  if (!finiteNumber(value.startedAtAge) || value.startedAtAge < 0) return false;
  if (!finiteNumber(value.happinessBonus)) return false;
  return true;
}

function isValidHolding(value: unknown): value is InvestmentHolding {
  if (!isPlainRecord(value)) return false;
  if (typeof value.ticker !== 'string' || value.ticker.trim() === '') return false;
  if (!finiteNumber(value.shares) || value.shares <= 0) return false;
  if (!finiteNumber(value.avgCostBasis) || value.avgCostBasis < 0) return false;
  if (!finiteNumber(value.totalInvested) || value.totalInvested < 0) return false;
  return true;
}

function isValidOwnedVehicle(value: unknown): value is OwnedVehicle {
  if (!isPlainRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.trim() === '') return false;
  if (typeof value.catalogId !== 'string' || value.catalogId.trim() === '') return false;
  if (typeof value.name !== 'string' || value.name.trim() === '') return false;
  if (!finiteNumber(value.purchasePrice) || value.purchasePrice < 0) return false;
  if (!finiteNumber(value.marketValue) || value.marketValue < 0) return false;
  if (!finiteNumber(value.annualUpkeep) || value.annualUpkeep < 0) return false;
  if (!finiteNumber(value.condition) || value.condition < 0) return false;
  if (!finiteNumber(value.purchaseAge) || value.purchaseAge < 0) return false;
  return true;
}

export function getSanitizedFinanceState(
  character: Pick<CharacterProfile, 'finance'>,
): PlayerFinanceState {
  const raw = character.finance;
  if (!raw || typeof raw !== 'object') {
    return createEmptyFinanceState();
  }

  const cds = Array.isArray(raw.cds) ? raw.cds.filter(isValidCd) : [];
  const loans = Array.isArray(raw.loans) ? raw.loans.filter(isValidPersonalLoan) : [];
  const activeLease = isValidApartmentLease(raw.activeLease) ? raw.activeLease : null;
  const creditMissedPayments =
    finiteNumber(raw.creditMissedPayments) && raw.creditMissedPayments >= 0
      ? Math.trunc(raw.creditMissedPayments)
      : 0;

  return {
    savingsAccountActive: Boolean(raw.savingsAccountActive),
    cds,
    loans,
    activeLease,
    creditMissedPayments,
    ...(raw.marketState ? { marketState: raw.marketState } : {}),
    ...(Array.isArray(raw.holdings) ? { holdings: raw.holdings.filter(isValidHolding) } : {}),
    ...(finiteNumber(raw.realizedGains) ? { realizedGains: raw.realizedGains } : {}),
    ...(Array.isArray(raw.vehicles) ? { vehicles: raw.vehicles.filter(isValidOwnedVehicle) } : {}),
    ...(finiteNumber(raw.lastYearPassiveIncome)
      ? { lastYearPassiveIncome: Math.max(0, Math.round(raw.lastYearPassiveIncome)) }
      : {}),
  };
}

export function getActiveCds(
  character: Pick<CharacterProfile, 'finance'>,
): CertificateOfDeposit[] {
  if (!character.finance) return [];
  return getSanitizedFinanceState(character).cds;
}

export function getActivePersonalLoans(
  character: Pick<CharacterProfile, 'finance'>,
): PersonalLoan[] {
  if (!character.finance) return [];
  return getSanitizedFinanceState(character).loans;
}

export function getActiveApartmentLease(
  character: Pick<CharacterProfile, 'finance'>,
): ActiveApartmentLease | null {
  if (!character.finance) return null;
  return getSanitizedFinanceState(character).activeLease;
}

export function getActiveHoldings(
  character: Pick<CharacterProfile, 'finance'>,
): InvestmentHolding[] {
  if (!character.finance) return [];
  return getSanitizedFinanceState(character).holdings ?? [];
}

export function getOwnedVehicles(
  character: Pick<CharacterProfile, 'finance'>,
): OwnedVehicle[] {
  if (!character.finance) return [];
  return getSanitizedFinanceState(character).vehicles ?? [];
}

export function getTotalCdPrincipal(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  let total = 0;
  for (const cd of getActiveCds(character)) {
    total += cd.principal;
  }
  return Math.round(total);
}

export function getTotalPersonalLoanPrincipal(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  let total = 0;
  for (const loan of getActivePersonalLoans(character)) {
    total += loan.principal;
  }
  return Math.round(total);
}

export function getTotalInvestmentsMarketValue(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  const holdings = character.finance?.holdings;
  const prices = character.finance?.marketState?.prices;
  if (!Array.isArray(holdings) || holdings.length === 0) return 0;

  let total = 0;
  for (const holding of holdings) {
    if (!isValidHolding(holding)) continue;
    const price =
      prices && finiteNumber(prices[holding.ticker]) && prices[holding.ticker] > 0
        ? prices[holding.ticker]
        : holding.avgCostBasis;
    total += holding.shares * price;
  }
  return Math.round(total);
}

export function getTotalVehiclesMarketValue(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  const vehicles = character.finance?.vehicles;
  if (!Array.isArray(vehicles) || vehicles.length === 0) return 0;

  let total = 0;
  for (const vehicle of vehicles) {
    if (!isValidOwnedVehicle(vehicle)) continue;
    total += vehicle.marketValue;
  }
  return Math.round(total);
}

export function getCreditMissedPayments(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  if (!character.finance) return 0;
  return getSanitizedFinanceState(character).creditMissedPayments;
}

/**
 * Estimates annual dividends and bond coupon payouts across current investment holdings.
 */
export function estimateAnnualDividendIncome(
  character: Pick<CharacterProfile, 'finance'>,
): number {
  const holdings = getActiveHoldings(character);
  if (holdings.length === 0) return 0;
  const prices = character.finance?.marketState?.prices;
  let total = 0;

  for (const holding of holdings) {
    const asset = getInvestmentAsset(holding.ticker);
    if (!asset || asset.dividendYield <= 0) continue;
    const price =
      prices && finiteNumber(prices[holding.ticker]) && prices[holding.ticker] > 0
        ? prices[holding.ticker]
        : holding.avgCostBasis;
    total += holding.shares * price * asset.dividendYield;
  }

  return Math.round(total);
}

/**
 * Estimates recurring annual passive income from opt-in savings interest, active CDs,
 * and investment dividends/bond coupons. Returns 0 when Finance is uninitialized.
 */
export function estimateAnnualPassiveIncome(
  character: Pick<CharacterProfile, 'bankBalance' | 'finance'>,
): number {
  if (!character.finance) return 0;
  const sanitized = getSanitizedFinanceState(character);
  let total = 0;

  if (sanitized.savingsAccountActive) {
    const bank = finiteNumber(character.bankBalance) ? Math.max(0, character.bankBalance) : 0;
    total += bank * SAVINGS_ANNUAL_APY;
  }

  for (const cd of sanitized.cds) {
    total += cd.principal * cd.apy;
  }

  return Math.round(total) + estimateAnnualDividendIncome(character);
}

export function deriveCreditStanding(
  missedPayments: number,
  hasFraudConviction: boolean,
  debtToIncomeRatio: number | null,
): CreditStanding {
  if (hasFraudConviction || missedPayments >= 3) return 'poor';
  if (missedPayments >= 1 || (debtToIncomeRatio !== null && debtToIncomeRatio > 3.0)) {
    return 'fair';
  }
  if (debtToIncomeRatio !== null && debtToIncomeRatio > 1.5) return 'good';
  return 'excellent';
}
