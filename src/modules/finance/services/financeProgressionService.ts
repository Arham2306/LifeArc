import type { CharacterProfile, LifeEvent } from '../../../types/game';
import { createId } from '../../../utils/id';
import { SAVINGS_ANNUAL_APY } from '../data/bankingCatalog';
import { getInvestmentAsset } from '../data/investmentCatalog';
import { getVehicleListing } from '../data/vehicleCatalog';
import type {
  CertificateOfDeposit,
  OwnedVehicle,
  PersonalLoan,
  PlayerFinanceState,
} from '../types';
import { getSanitizedFinanceState } from './financeSelectors';
import { advanceMarketForYear, getEffectiveMarketState } from './marketService';

export interface FinanceYearInflowResult {
  passiveCashInflow: number;
  savingsInterestAdded: number;
  finance: PlayerFinanceState | undefined;
  events: LifeEvent[];
}

export interface FinanceYearOutflowOptions {
  isIncarceratedForYear?: boolean;
}

export interface FinanceYearOutflowResult {
  finance: PlayerFinanceState | undefined;
  cashSpent: number;
  happinessDelta: number;
  events: LifeEvent[];
}

function financeYearEvent(
  character: CharacterProfile,
  nextAge: number,
  title: string,
  message: string,
  icon: string,
  category: LifeEvent['category'] = 'money',
): LifeEvent {
  return {
    id: createId(),
    age: nextAge,
    year: character.birthYear + nextAge,
    title,
    message,
    category,
    icon,
  };
}

/**
 * Settles annual passive finance inflows (opt-in High-Yield Savings APY, CD maturities,
 * simulated market cycle progression, and stock/ETF/bond dividends).
 * Strictly no-ops when `character.finance` is undefined so legacy bankBalance fixtures stay untouched.
 */
export function settleFinanceInflowsForYear(
  character: CharacterProfile,
  nextAge: number,
  rng: () => number = Math.random,
): FinanceYearInflowResult {
  if (character.finance === undefined) {
    return {
      passiveCashInflow: 0,
      savingsInterestAdded: 0,
      finance: undefined,
      events: [],
    };
  }

  const finance = getSanitizedFinanceState(character);
  const events: LifeEvent[] = [];
  let savingsInterestAdded = 0;
  let passiveCashInflow = 0;
  let cdInterestEarned = 0;
  let dividendIncome = 0;

  const bank = Number.isFinite(character.bankBalance) ? Math.max(0, character.bankBalance) : 0;
  if (finance.savingsAccountActive && bank > 0) {
    savingsInterestAdded = Math.round(bank * SAVINGS_ANNUAL_APY);
    if (savingsInterestAdded >= 25) {
      events.push(
        financeYearEvent(
          character,
          nextAge,
          'Savings Interest Earned',
          `Your High-Yield Savings earned $${savingsInterestAdded.toLocaleString()} in interest.`,
          '🏦',
        ),
      );
    }
  }

  const remainingCds: CertificateOfDeposit[] = [];
  for (const cd of finance.cds) {
    const nextYearsRemaining = cd.yearsRemaining - 1;
    if (nextYearsRemaining <= 0) {
      const maturedPayout = Math.round(cd.principal * Math.pow(1 + cd.apy, cd.termYears));
      const interestPortion = Math.max(0, maturedPayout - cd.principal);
      passiveCashInflow += maturedPayout;
      cdInterestEarned += interestPortion;
      events.push(
        financeYearEvent(
          character,
          nextAge,
          'CD Matured',
          `Your ${cd.label} matured and paid $${maturedPayout.toLocaleString()} into wallet cash (+$${interestPortion.toLocaleString()} interest).`,
          '📜',
        ),
      );
    } else {
      remainingCds.push({
        ...cd,
        yearsRemaining: nextYearsRemaining,
      });
    }
  }

  let nextMarketState = finance.marketState;
  const holdings = finance.holdings ?? [];
  if (finance.marketState !== undefined || holdings.length > 0) {
    const marketAdvance = advanceMarketForYear(
      getEffectiveMarketState(character),
      nextAge,
      rng,
    );
    nextMarketState = marketAdvance.marketState;

    if (holdings.length > 0) {
      let rawDividends = 0;
      for (const holding of holdings) {
        const asset = getInvestmentAsset(holding.ticker);
        if (!asset || asset.dividendYield <= 0) continue;
        const updatedPrice = nextMarketState.prices[holding.ticker] ?? holding.avgCostBasis;
        rawDividends += holding.shares * updatedPrice * asset.dividendYield;
      }
      dividendIncome = Math.round(rawDividends);
      if (dividendIncome > 0) {
        passiveCashInflow += dividendIncome;
      }
      if (dividendIncome >= 25) {
        events.push(
          financeYearEvent(
            character,
            nextAge,
            'Dividends & Bond Coupons',
            `Collected $${dividendIncome.toLocaleString()} in dividends and bond coupon payouts.`,
            '📈',
          ),
        );
      }
      if (marketAdvance.headlineEvent) {
        events.push(
          financeYearEvent(
            character,
            nextAge,
            marketAdvance.headlineEvent.title,
            marketAdvance.headlineEvent.message,
            marketAdvance.headlineEvent.icon,
            marketAdvance.headlineEvent.category,
          ),
        );
      }
    }
  }

  return {
    passiveCashInflow,
    savingsInterestAdded,
    finance: {
      ...finance,
      cds: remainingCds,
      ...(nextMarketState !== undefined ? { marketState: nextMarketState } : {}),
      lastYearPassiveIncome: savingsInterestAdded + cdInterestEarned + dividendIncome,
    },
    events,
  };
}

/**
 * Settles annual apartment rent and scheduled personal loan payments from spendable cash.
 * Strictly no-ops when `character.finance` is undefined.
 */
export function settleFinanceOutflowsForYear(
  character: CharacterProfile,
  nextAge: number,
  spendableCash: number,
  options: FinanceYearOutflowOptions = {},
): FinanceYearOutflowResult {
  if (character.finance === undefined) {
    return {
      finance: undefined,
      cashSpent: 0,
      happinessDelta: 0,
      events: [],
    };
  }

  const finance = getSanitizedFinanceState(character);
  const events: LifeEvent[] = [];
  let remainingSpendable = Number.isFinite(spendableCash) ? Math.max(0, Math.round(spendableCash)) : 0;
  let cashSpent = 0;
  let happinessDelta = 0;

  let nextLease = finance.activeLease;
  if (nextLease) {
    if (options.isIncarceratedForYear) {
      // Rent is paused while incarcerated with no eviction penalty.
    } else if (remainingSpendable >= nextLease.annualRent) {
      remainingSpendable -= nextLease.annualRent;
      cashSpent += nextLease.annualRent;
      happinessDelta += nextLease.happinessBonus;
    } else {
      const endedName = nextLease.name;
      nextLease = null;
      events.push(
        financeYearEvent(
          character,
          nextAge,
          'Lease Terminated',
          `You could not afford the $${finance.activeLease!.annualRent.toLocaleString()} annual rent for ${endedName}, and your lease ended.`,
          '🏢',
          'misfortune',
        ),
      );
    }
  }

  const nextLoans: PersonalLoan[] = [];
  let creditMissedPayments = finance.creditMissedPayments;

  for (const loan of finance.loans) {
    const interest = Math.round(loan.principal * loan.apr);
    const payoffBalance = loan.principal + interest;
    const due =
      loan.yearsRemaining <= 1
        ? payoffBalance
        : Math.min(payoffBalance, Math.max(1, loan.annualPayment));

    if (remainingSpendable >= due) {
      remainingSpendable -= due;
      cashSpent += due;
      const newPrincipal = Math.max(0, payoffBalance - due);
      const newYearsRemaining = Math.max(0, loan.yearsRemaining - 1);

      if (newPrincipal <= 0) {
        events.push(
          financeYearEvent(
            character,
            nextAge,
            'Personal Loan Paid Off',
            `Finished paying off your ${loan.label}!`,
            '💳',
          ),
        );
      } else {
        nextLoans.push({
          ...loan,
          principal: newPrincipal,
          yearsRemaining: Math.max(1, newYearsRemaining),
        });
      }
    } else {
      creditMissedPayments += 1;
      nextLoans.push({
        ...loan,
        principal: payoffBalance,
        missedPayments: loan.missedPayments + 1,
        yearsRemaining: Math.max(1, loan.yearsRemaining),
      });
      events.push(
        financeYearEvent(
          character,
          nextAge,
          'Missed Loan Payment',
          `Missed the $${due.toLocaleString()} annual payment on ${loan.label}. Unpaid interest was added to your balance.`,
          '⚠️',
          'misfortune',
        ),
      );
    }
  }

  let nextVehicles: OwnedVehicle[] | undefined = finance.vehicles;
  if (Array.isArray(finance.vehicles) && finance.vehicles.length > 0) {
    const updatedVehicles: OwnedVehicle[] = [];
    for (const vehicle of finance.vehicles) {
      const catalog = getVehicleListing(vehicle.catalogId);
      const rate =
        catalog?.annualValueRate ?? (vehicle.category === 'collectible' ? 0.04 : -0.1);
      const rawValue = Math.round(vehicle.marketValue * (1 + rate));
      const minFloor =
        vehicle.category === 'collectible'
          ? vehicle.purchasePrice
          : Math.round(vehicle.purchasePrice * 0.15);
      const nextValue = Math.max(minFloor, rawValue);

      let nextCondition = vehicle.condition;
      if (remainingSpendable >= vehicle.annualUpkeep) {
        remainingSpendable -= vehicle.annualUpkeep;
        cashSpent += vehicle.annualUpkeep;
        if (vehicle.category !== 'collectible') {
          nextCondition = Math.max(10, vehicle.condition - 4);
        }
      } else {
        if (vehicle.category !== 'collectible') {
          nextCondition = Math.max(10, vehicle.condition - 15);
        }
        events.push(
          financeYearEvent(
            character,
            nextAge,
            'Deferred Upkeep',
            `Could not afford the $${vehicle.annualUpkeep.toLocaleString()} upkeep on ${vehicle.name}.`,
            '🔧',
            'misfortune',
          ),
        );
      }

      updatedVehicles.push({
        ...vehicle,
        marketValue: nextValue,
        condition: nextCondition,
      });
    }
    nextVehicles = updatedVehicles;
  }

  return {
    finance: {
      ...finance,
      activeLease: nextLease,
      loans: nextLoans,
      creditMissedPayments,
      ...(nextVehicles !== undefined ? { vehicles: nextVehicles } : {}),
    },
    cashSpent,
    happinessDelta,
    events,
  };
}
