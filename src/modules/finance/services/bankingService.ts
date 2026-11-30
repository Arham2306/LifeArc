import type { CharacterProfile, LifeEvent } from '../../../types/game';
import { createId } from '../../../utils/id';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import {
  applyHousingOnLeaseEnded,
  applyHousingOnLeaseSigned,
} from '../../assets/services/housingService';
import {
  calculatePersonalLiabilitiesForUnderwriting,
  estimateAnnualUnderwritingIncome,
  evaluateFinancingEligibility,
  hasFinancialFraudConviction,
  isCurrentlyIncarcerated,
} from '../../crime/services/crimeSelectors';
import {
  APARTMENT_MOVE_IN_DEPOSIT_RATE,
  CD_EARLY_WITHDRAWAL_PENALTY_RATE,
  FINANCE_MIN_AGE,
  MAX_ACTIVE_CDS,
  MAX_ACTIVE_PERSONAL_LOANS,
  computeScheduledLoanAnnualPayment,
  getApartmentLeaseListing,
  getCdTier,
  getPersonalLoanTier,
} from '../data/bankingCatalog';
import type {
  ActiveApartmentLease,
  CertificateOfDeposit,
  CreditStanding,
  FinanceActionResult,
  PersonalLoan,
  PlayerFinanceState,
} from '../types';
import {
  deriveCreditStanding,
  getSanitizedFinanceState,
} from './financeSelectors';

function finiteAmount(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : null;
}

function financeEvent(
  character: CharacterProfile,
  title: string,
  message: string,
  icon: string,
  category: LifeEvent['category'] = 'money',
): LifeEvent {
  return {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title,
    message,
    category,
    icon,
  };
}

function fail(character: CharacterProfile, reason: string): FinanceActionResult {
  return { character, ok: false, reason };
}

function succeed(
  character: CharacterProfile,
  finance: PlayerFinanceState,
  event: LifeEvent | null,
  message: string,
  overrides: Partial<CharacterProfile> = {},
): FinanceActionResult {
  const updated = stampPlayerNetWorth({
    ...character,
    ...overrides,
    finance,
    timeline: event ? [...character.timeline, event] : character.timeline,
  });
  return { character: updated, ok: true, message };
}

function validateActiveFinanceAccess(
  character: CharacterProfile,
  actionLabel: string,
): string | null {
  if (!character.isAlive) {
    return `${actionLabel} is not available after death.`;
  }
  if (character.age < FINANCE_MIN_AGE) {
    return `${actionLabel} unlocks at age ${FINANCE_MIN_AGE}.`;
  }
  if (isCurrentlyIncarcerated(character)) {
    return `${actionLabel} is unavailable while incarcerated.`;
  }
  return null;
}

export function activateSavingsAccount(character: CharacterProfile): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'High-Yield Savings');
  if (blocked) return fail(character, blocked);

  const finance = getSanitizedFinanceState(character);
  if (finance.savingsAccountActive) {
    return { character, ok: true, message: 'High-Yield Savings is already active.' };
  }

  return succeed(
    character,
    { ...finance, savingsAccountActive: true },
    financeEvent(
      character,
      'High-Yield Savings Opened',
      'Activated your High-Yield Savings account earning 4.25% APY.',
      '🏦',
    ),
    'Activated High-Yield Savings (4.25% APY).',
  );
}

export function depositToSavings(
  character: CharacterProfile,
  rawAmount: number,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Savings deposits');
  if (blocked) return fail(character, blocked);

  const amount = finiteAmount(rawAmount);
  if (!amount) return fail(character, 'Enter a valid positive amount to deposit.');
  if (character.cash < amount) {
    return fail(
      character,
      `You need $${amount.toLocaleString()} in wallet cash to make that deposit.`,
    );
  }

  const finance = getSanitizedFinanceState(character);
  const nextCash = Math.round(character.cash - amount);
  const nextBank = Math.round((Number.isFinite(character.bankBalance) ? character.bankBalance : 0) + amount);

  return succeed(
    character,
    { ...finance, savingsAccountActive: true },
    financeEvent(
      character,
      'Savings Deposit',
      `Deposited $${amount.toLocaleString()} into High-Yield Savings.`,
      '🏦',
    ),
    `Deposited $${amount.toLocaleString()} into savings.`,
    { cash: nextCash, bankBalance: nextBank },
  );
}

export function withdrawFromSavings(
  character: CharacterProfile,
  rawAmount: number,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Savings withdrawals');
  if (blocked) return fail(character, blocked);

  const amount = finiteAmount(rawAmount);
  if (!amount) return fail(character, 'Enter a valid positive amount to withdraw.');
  const currentBank = Number.isFinite(character.bankBalance) ? character.bankBalance : 0;
  if (currentBank < amount) {
    return fail(
      character,
      `Your bank savings balance ($${Math.round(currentBank).toLocaleString()}) is below that withdrawal amount.`,
    );
  }

  const finance = getSanitizedFinanceState(character);
  const nextCash = Math.round(character.cash + amount);
  const nextBank = Math.round(currentBank - amount);

  return succeed(
    character,
    { ...finance, savingsAccountActive: true },
    financeEvent(
      character,
      'Savings Withdrawal',
      `Withdrew $${amount.toLocaleString()} from savings to wallet cash.`,
      '💵',
    ),
    `Withdrew $${amount.toLocaleString()} to wallet cash.`,
    { cash: nextCash, bankBalance: nextBank },
  );
}

export function openCertificateOfDeposit(
  character: CharacterProfile,
  tierId: string,
  rawAmount: number,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Certificates of Deposit');
  if (blocked) return fail(character, blocked);

  const tier = getCdTier(tierId);
  if (!tier) return fail(character, 'Selected CD product was not found.');

  const amount = finiteAmount(rawAmount);
  if (!amount) return fail(character, 'Enter a valid deposit amount for the CD.');
  if (amount < tier.minAmount) {
    return fail(
      character,
      `${tier.label} requires at least $${tier.minAmount.toLocaleString()}.`,
    );
  }
  if (amount > tier.maxAmount) {
    return fail(
      character,
      `${tier.label} accepts up to $${tier.maxAmount.toLocaleString()} per certificate.`,
    );
  }

  const finance = getSanitizedFinanceState(character);
  if (finance.cds.length >= MAX_ACTIVE_CDS) {
    return fail(character, `You can hold at most ${MAX_ACTIVE_CDS} active CDs at once.`);
  }
  if (character.cash < amount) {
    return fail(
      character,
      `You need $${amount.toLocaleString()} in wallet cash to open this CD.`,
    );
  }

  const newCd: CertificateOfDeposit = {
    id: createId(),
    label: tier.label,
    principal: amount,
    apy: tier.apy,
    termYears: tier.termYears,
    yearsRemaining: tier.termYears,
    openedAtAge: character.age,
  };

  const nextCash = Math.round(character.cash - amount);
  return succeed(
    character,
    { ...finance, cds: [...finance.cds, newCd] },
    financeEvent(
      character,
      'CD Opened',
      `Locked $${amount.toLocaleString()} in a ${tier.label} at ${(tier.apy * 100).toFixed(1)}% APY.`,
      '📜',
    ),
    `Opened ${tier.label} for $${amount.toLocaleString()}.`,
    { cash: nextCash },
  );
}

export function breakCertificateOfDeposit(
  character: CharacterProfile,
  cdId: string,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'CD withdrawal');
  if (blocked) return fail(character, blocked);

  const finance = getSanitizedFinanceState(character);
  const target = finance.cds.find((cd) => cd.id === cdId);
  if (!target) return fail(character, 'Selected CD could not be found.');

  const penalty = Math.round(target.principal * CD_EARLY_WITHDRAWAL_PENALTY_RATE);
  const payout = Math.max(0, target.principal - penalty);
  const nextCash = Math.round(character.cash + payout);

  return succeed(
    character,
    {
      ...finance,
      cds: finance.cds.filter((cd) => cd.id !== cdId),
    },
    financeEvent(
      character,
      'CD Broken Early',
      `Closed ${target.label} early for $${payout.toLocaleString()} after a $${penalty.toLocaleString()} penalty.`,
      '📜',
    ),
    `Closed ${target.label} early for $${payout.toLocaleString()} (5% penalty applied).`,
    { cash: nextCash },
  );
}

export function applyForPersonalLoan(
  character: CharacterProfile,
  tierId: string,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Personal loans');
  if (blocked) return fail(character, blocked);

  const tier = getPersonalLoanTier(tierId);
  if (!tier) return fail(character, 'Selected loan tier was not found.');

  const finance = getSanitizedFinanceState(character);
  if (finance.loans.length >= MAX_ACTIVE_PERSONAL_LOANS) {
    return fail(
      character,
      `You can hold at most ${MAX_ACTIVE_PERSONAL_LOANS} active personal loans at once.`,
    );
  }

  const underwriting = evaluateFinancingEligibility(character, 'personal_loan', tier.amount);
  if (!underwriting.eligible) {
    return fail(character, underwriting.reason ?? 'Personal loan application was declined.');
  }

  const annualPayment = computeScheduledLoanAnnualPayment(
    tier.amount,
    tier.apr,
    tier.termYears,
  );
  const newLoan: PersonalLoan = {
    id: createId(),
    label: tier.label,
    originalPrincipal: tier.amount,
    principal: tier.amount,
    apr: tier.apr,
    annualPayment,
    yearsRemaining: tier.termYears,
    missedPayments: 0,
    openedAtAge: character.age,
  };

  const nextCash = Math.round(character.cash + tier.amount);
  return succeed(
    character,
    { ...finance, loans: [...finance.loans, newLoan] },
    financeEvent(
      character,
      'Personal Loan Approved',
      `Borrowed $${tier.amount.toLocaleString()} via ${tier.label} at ${(tier.apr * 100).toFixed(0)}% APR.`,
      '💳',
    ),
    `Approved for $${tier.amount.toLocaleString()} (${tier.label}).`,
    { cash: nextCash },
  );
}

export function repayPersonalLoan(
  character: CharacterProfile,
  loanId: string,
  rawAmount: number,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Loan repayment');
  if (blocked) return fail(character, blocked);

  const finance = getSanitizedFinanceState(character);
  const target = finance.loans.find((loan) => loan.id === loanId);
  if (!target) return fail(character, 'Selected loan could not be found.');

  const requested = finiteAmount(rawAmount);
  if (!requested) return fail(character, 'Enter a valid payment amount.');

  const payment = Math.min(requested, target.principal);
  if (character.cash < payment) {
    return fail(
      character,
      `You need $${payment.toLocaleString()} in wallet cash to make this payment.`,
    );
  }

  const remaining = Math.round(target.principal - payment);
  const paidOff = remaining <= 0;
  const nextLoans = paidOff
    ? finance.loans.filter((loan) => loan.id !== loanId)
    : finance.loans.map((loan) =>
        loan.id === loanId ? { ...loan, principal: remaining } : loan,
      );

  const nextCash = Math.round(character.cash - payment);
  return succeed(
    character,
    { ...finance, loans: nextLoans },
    financeEvent(
      character,
      paidOff ? 'Personal Loan Paid Off' : 'Personal Loan Payment',
      paidOff
        ? `Paid off your ${target.label} ($${payment.toLocaleString()}).`
        : `Paid $${payment.toLocaleString()} toward ${target.label} ($${remaining.toLocaleString()} left).`,
      '💳',
    ),
    paidOff
      ? `Paid off ${target.label}!`
      : `Paid $${payment.toLocaleString()} toward ${target.label}.`,
    { cash: nextCash },
  );
}

export function signApartmentLease(
  character: CharacterProfile,
  catalogId: string,
): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Apartment leasing');
  if (blocked) return fail(character, blocked);

  const listing = getApartmentLeaseListing(catalogId);
  if (!listing) return fail(character, 'Selected apartment listing was not found.');

  const finance = getSanitizedFinanceState(character);
  if (finance.activeLease?.catalogId === listing.id) {
    return fail(character, `You already rent ${listing.name}.`);
  }

  const moveInDeposit = Math.round(listing.annualRent * APARTMENT_MOVE_IN_DEPOSIT_RATE);
  if (character.cash < moveInDeposit) {
    return fail(
      character,
      `Move-in deposit requires $${moveInDeposit.toLocaleString()} in wallet cash.`,
    );
  }

  const nextLease: ActiveApartmentLease = {
    id: createId(),
    catalogId: listing.id,
    name: listing.name,
    annualRent: listing.annualRent,
    startedAtAge: character.age,
    happinessBonus: listing.happinessBonus,
  };

  const nextFinance: PlayerFinanceState = {
    ...finance,
    activeLease: nextLease,
  };
  const nextHousing = applyHousingOnLeaseSigned({
    ...character,
    finance: nextFinance,
  });

  const nextCash = Math.round(character.cash - moveInDeposit);
  return succeed(
    character,
    nextFinance,
    financeEvent(
      character,
      'Apartment Lease Signed',
      `Moved into ${listing.name} ($${listing.annualRent.toLocaleString()}/yr, $${moveInDeposit.toLocaleString()} deposit).`,
      '🏢',
    ),
    `Signed lease for ${listing.name} ($${moveInDeposit.toLocaleString()} deposit paid).`,
    { cash: nextCash, housing: nextHousing },
  );
}

export function cancelApartmentLease(character: CharacterProfile): FinanceActionResult {
  const blocked = validateActiveFinanceAccess(character, 'Lease cancellation');
  if (blocked) return fail(character, blocked);

  const finance = getSanitizedFinanceState(character);
  if (!finance.activeLease) {
    return fail(character, 'You do not have an active apartment lease.');
  }

  const previousName = finance.activeLease.name;
  const nextFinance: PlayerFinanceState = {
    ...finance,
    activeLease: null,
  };
  const nextHousing = applyHousingOnLeaseEnded({
    ...character,
    finance: nextFinance,
  });

  return succeed(
    character,
    nextFinance,
    financeEvent(
      character,
      'Apartment Lease Ended',
      `Ended your lease for ${previousName}.`,
      '🏢',
    ),
    `Ended lease for ${previousName}.`,
    { housing: nextHousing },
  );
}

export interface PlayerCreditSummary {
  standing: CreditStanding;
  personalLiabilities: number;
  annualUnderwritingIncome: number;
  debtToIncomeRatio: number | null;
  missedPayments: number;
  hasFraudConviction: boolean;
}

export function getPlayerCreditSummary(character: CharacterProfile): PlayerCreditSummary {
  const finance = getSanitizedFinanceState(character);
  const personalLiabilities = calculatePersonalLiabilitiesForUnderwriting(character);
  const annualUnderwritingIncome = estimateAnnualUnderwritingIncome(character);
  const debtToIncomeRatio =
    annualUnderwritingIncome > 0
      ? Number((personalLiabilities / annualUnderwritingIncome).toFixed(2))
      : null;
  const fraud = hasFinancialFraudConviction(character);

  return {
    standing: deriveCreditStanding(
      finance.creditMissedPayments,
      fraud,
      debtToIncomeRatio,
    ),
    personalLiabilities,
    annualUnderwritingIncome,
    debtToIncomeRatio,
    missedPayments: finance.creditMissedPayments,
    hasFraudConviction: fraud,
  };
}
