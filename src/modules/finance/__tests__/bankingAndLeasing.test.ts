import type { CharacterProfile } from '../../../types/game';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth } from '../../assets/services/assetService';
import { getHousingSummary } from '../../assets/services/housingService';
import { createInitialCareerState } from '../../career/services/careerService';
import {
  createEmptyCrimeState,
  estimateAnnualUnderwritingIncome,
  evaluateFinancingEligibility,
} from '../../crime/services/crimeSelectors';
import { createInitialEducation } from '../../education/services/educationService';
import { SAVINGS_ANNUAL_APY } from '../data/bankingCatalog';
import {
  applyForPersonalLoan,
  breakCertificateOfDeposit,
  cancelApartmentLease,
  depositToSavings,
  getPlayerCreditSummary,
  openCertificateOfDeposit,
  repayPersonalLoan,
  signApartmentLease,
  withdrawFromSavings,
} from '../services/bankingService';
import {
  getTotalCdPrincipal,
  getTotalPersonalLoanPrincipal,
} from '../services/financeSelectors';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeAdult(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const base: CharacterProfile = {
    id: 'char_finance_test',
    firstName: 'Jordan',
    lastName: 'Hale',
    gender: 'male',
    age: 24,
    birthYear: 2002,
    country: 'United States',
    city: 'Austin',
    occupation: 'Accountant',
    cash: 50000,
    bankBalance: 0,
    netWorth: 50000,
    isAlive: true,
    stats: {
      health: 80,
      happiness: 70,
      smarts: 80,
      looks: 70,
      karma: 70,
    },
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'David',
        lastName: 'Hale',
        age: 54,
        occupation: 'Engineer',
        isAlive: true,
        relationship: 75,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Claire',
        lastName: 'Hale',
        age: 52,
        occupation: 'Teacher',
        isAlive: true,
        relationship: 75,
        generosity: 60,
      },
      wealth: 'comfortable',
    },
    education: {
      ...createInitialEducation(),
      grades: 82,
      diplomas: ['High School Diploma', "Bachelor's Degree"],
    },
    career: {
      ...createInitialCareerState(),
      currentJob: {
        jobId: 'acct_1',
        title: 'Accountant',
        companyName: 'Ledger & Co.',
        field: 'business_finance',
        type: 'full_time',
        salary: 72000,
        yearsInJob: 2,
        performance: 75,
        hiredAge: 22,
        icon: '📊',
      },
    },
    relationships: [],
    timeline: [],
    seenEventIds: [],
    ...overrides,
  };
  return {
    ...base,
    netWorth: calculatePlayerNetWorth(base),
  };
}

function assertNetWorthSynced(person: CharacterProfile, label: string) {
  assert(
    person.netWorth === calculatePlayerNetWorth(person),
    `${label}: stored netWorth (${person.netWorth}) matches calculatePlayerNetWorth (${calculatePlayerNetWorth(person)})`,
  );
}

// 1. Backward compatibility: untouched bankBalance does not earn surprise APY when finance is undefined
{
  const c = makeAdult({
    age: 28,
    cash: 15000,
    bankBalance: 50000,
    finance: undefined,
  });

  const aged = ageUpCharacter(c);
  assert(aged.finance === undefined, 'finance stays undefined on untouched character');
  assert(aged.bankBalance === 50000, `bankBalance remains 50000 (got ${aged.bankBalance})`);
  assertNetWorthSynced(aged, 'untouched bankBalance');
}

// 2. High-Yield Savings deposit, withdraw, and opt-in yearly APY accrual preserve netWorth
{
  const start = makeAdult({ cash: 40000, bankBalance: 0 });
  const dep = depositToSavings(start, 20000);
  assert(dep.ok, 'deposit succeeds');
  assert(dep.character.cash === 20000, 'cash decreased by deposit');
  assert(dep.character.bankBalance === 20000, 'bankBalance increased by deposit');
  assert(dep.character.finance?.savingsAccountActive === true, 'savingsAccountActive flipped on');
  assert(dep.character.netWorth === start.netWorth, 'netWorth preserved across transfer');
  assertNetWorthSynced(dep.character, 'after deposit');

  const wd = withdrawFromSavings(dep.character, 5000);
  assert(wd.ok, 'withdraw succeeds');
  assert(wd.character.cash === 25000, 'cash increased by withdraw');
  assert(wd.character.bankBalance === 15000, 'bankBalance decreased by withdraw');
  assertNetWorthSynced(wd.character, 'after withdraw');

  const aged = ageUpCharacter(wd.character);
  const expectedBank = 15000 + Math.round(15000 * SAVINGS_ANNUAL_APY);
  assert(
    aged.bankBalance === expectedBank,
    `aged bankBalance expected ${expectedBank}, got ${aged.bankBalance}`,
  );
  assertNetWorthSynced(aged, 'after APY accrual');
}

// 3. Certificates of Deposit mature on Age Up and charge 5% penalty on early break
{
  const start = makeAdult({ cash: 30000, bankBalance: 0 });

  const opened1y = openCertificateOfDeposit(start, 'cd_1y', 5000);
  assert(opened1y.ok, '1y CD opened');
  assert(opened1y.character.cash === 25000, 'CD principal deducted from cash');
  assert(getTotalCdPrincipal(opened1y.character) === 5000, 'CD principal counted in portfolio');
  assert(opened1y.character.netWorth === start.netWorth, 'CD open preserves net worth');
  assertNetWorthSynced(opened1y.character, 'after opening 1y CD');

  // Remove salary/job so only CD payout adds cleanly vs baseline
  const retiredForMaturity = {
    ...opened1y.character,
    career: createInitialCareerState(),
  };
  const expectedPayout = Math.round(5000 * Math.pow(1 + 0.052, 1));
  const aged = ageUpCharacter(retiredForMaturity);
  assert(getTotalCdPrincipal(aged) === 0, 'matured CD removed from active list');
  assert((aged.finance?.cds.length ?? -1) === 0, 'CD array empty after maturity');
  assert(
    aged.cash === 25000 + expectedPayout,
    `expected cash ${25000 + expectedPayout} after CD maturity, got ${aged.cash}`,
  );
  assertNetWorthSynced(aged, 'after 1y CD maturity');

  // Early break test on 3y CD
  const opened3y = openCertificateOfDeposit(start, 'cd_3y', 10000);
  assert(opened3y.ok, '3y CD opened');
  const cdId = opened3y.character.finance!.cds[0].id;
  const broken = breakCertificateOfDeposit(opened3y.character, cdId);
  assert(broken.ok, 'breaking CD succeeds');
  assert(broken.character.cash === 20000 + 9500, '5% early withdrawal penalty deducted');
  assert(getTotalCdPrincipal(broken.character) === 0, 'broken CD removed');
  assertNetWorthSynced(broken.character, 'after breaking CD');
}

// 4. Personal loans enforce underwriting, pay down on Age Up, track missed payments, and allow early payoff
{
  const fraudster = makeAdult({
    crime: {
      ...createEmptyCrimeState(),
      records: [
        {
          id: 'rec_fraud',
          crimeId: 'fraud_scam',
          title: 'Fraud & Scam',
          tier: 'mid',
          offenseClass: 'felony',
          jurisdiction: 'adult',
          age: 22,
          year: 2024,
          outcome: 'fined',
          executionSucceeded: true,
          detected: true,
          injured: false,
          attemptedPayout: 10000,
          payout: 0,
          fineImposed: 5000,
          finePaid: 5000,
          attorneyFeePaid: 1000,
          sentenceYears: 0,
          sealed: false,
          expunged: false,
        },
      ],
    },
  });
  const fraudDenied = applyForPersonalLoan(fraudster, 'personal_loan');
  assert(!fraudDenied.ok, 'financial fraud conviction blocks personal loan');

  const borrower = makeAdult({ cash: 5000 });
  const approved = applyForPersonalLoan(borrower, 'personal_loan');
  assert(approved.ok, 'eligible borrower approved for personal loan');
  assert(approved.character.cash === 15000, 'loan proceeds credited to cash');
  assert(getTotalPersonalLoanPrincipal(approved.character) === 10000, 'loan liability recorded');
  assert(approved.character.netWorth === borrower.netWorth, 'borrowing preserves netWorth');
  assertNetWorthSynced(approved.character, 'after taking personal loan');

  // Age Up pays down principal
  const afterYear = ageUpCharacter(approved.character);
  assert(getTotalPersonalLoanPrincipal(afterYear) < 10000, 'scheduled loan payment reduces principal');
  assert(afterYear.finance?.creditMissedPayments === 0, 'on-time payment keeps missed payments at 0');
  assertNetWorthSynced(afterYear, 'after 1st loan payment');

  // Broke unemployed borrower misses payment -> capitalized interest + missed payment count
  const brokeBorrower = {
    ...approved.character,
    cash: 0,
    career: createInitialCareerState(),
  };
  const missedOnce = ageUpCharacter(brokeBorrower);
  assert(missedOnce.finance?.creditMissedPayments === 1, 'missed payment counter increments');
  assert(getTotalPersonalLoanPrincipal(missedOnce) > 10000, 'unpaid interest capitalizes');

  // 3 missed payments block new loans and yield poor credit
  const ruinedCredit = {
    ...approved.character,
    finance: {
      ...approved.character.finance!,
      creditMissedPayments: 3,
    },
  };
  const check = evaluateFinancingEligibility(ruinedCredit, 'personal_loan', 2500);
  assert(!check.eligible, '3 missed payments block additional personal loans');
  assert(getPlayerCreditSummary(ruinedCredit).standing === 'poor', 'standing degrades to poor');

  // Early full payoff
  const richBorrower = { ...approved.character, cash: 25000 };
  const loanId = richBorrower.finance!.loans[0].id;
  const paid = repayPersonalLoan(richBorrower, loanId, 10000);
  assert(paid.ok, 'early loan payoff succeeds');
  assert(getTotalPersonalLoanPrincipal(paid.character) === 0, 'loan principal cleared');
  assert(paid.character.cash === 15000, 'cash reduced by payoff');
  assertNetWorthSynced(paid.character, 'after early loan payoff');
}

// 5. Apartment leasing satisfies independent housing, isolates bankBalance, and evicts cleanly on non-payment
{
  const twentyYearOld = makeAdult({
    age: 20,
    cash: 25000,
    bankBalance: 30000,
    career: createInitialCareerState(),
    housing: {
      arrangement: 'with_parents',
      moveOutDeadlineAge: 21,
      yearsUnhoused: 0,
      age18PromptShown: true,
      age19ReminderLogged: true,
      age20WarningShown: true,
      movedOutPromptShown: false,
      pendingNotice: null,
    },
  });

  const leased = signApartmentLease(twentyYearOld, 'city_studio');
  assert(leased.ok, 'apartment lease signed');
  // 25% move-in deposit of $9,600 = $2,400 deducted from cash only
  assert(leased.character.cash === 22600, 'move-in deposit deducted from cash');
  assert(leased.character.bankBalance === 30000, 'bankBalance untouched by move-in deposit');
  assert(
    leased.character.housing?.arrangement === 'rented_accommodation',
    'housing arrangement transitions to rented_accommodation',
  );
  assert(getHousingSummary(leased.character).status === 'housed', 'housing status is housed');

  // Age Up from 20 -> 21: stays housed, pays $9,600 rent strictly from cash, never drains bankBalance
  const at21 = ageUpCharacter(leased.character);
  assert(at21.housing?.arrangement === 'rented_accommodation', 'remains rented at age 21');
  assert(at21.housing?.yearsUnhoused === 0, '0 yearsUnhoused while leasing');
  assert(at21.cash === 22600 - 9600, `annual rent paid from cash (got ${at21.cash})`);
  assert(at21.bankBalance === 30000, 'savings not opted-in stays exact 30000');

  // Cannot afford rent on next Age Up -> lease terminates and becomes unhoused in same tick
  const brokeTenant = { ...at21, cash: 100 };
  const evicted = ageUpCharacter(brokeTenant);
  assert(evicted.finance?.activeLease === null, 'unpaid rent ends lease');
  assert(evicted.housing?.arrangement === 'unhoused', 'eviction transitions to unhoused in same year');
  assert(evicted.housing?.yearsUnhoused === 1, 'unhoused year incremented on eviction');

  // Manual cancellation also updates housing cleanly
  const leasedAgain = signApartmentLease(makeAdult({ age: 25, cash: 20000 }), 'shared_room');
  assert(leasedAgain.ok, 'second apartment lease signed');
  const cancelled = cancelApartmentLease(leasedAgain.character);
  assert(cancelled.ok, 'lease cancellation succeeds');
  assert(cancelled.character.finance?.activeLease === null, 'activeLease cleared');
  assert(cancelled.character.housing?.arrangement === 'unhoused', 'cancelling past deadline marks unhoused');
}

// 6. Passive income counts toward underwriting & prison locks active finance actions while pausing rent
{
  const saver = makeAdult({
    cash: 10000,
    bankBalance: 200000,
    career: createInitialCareerState(),
  });
  const dep = depositToSavings(saver, 1000);
  assert(dep.ok, 'deposit succeeds');
  const passiveIncome = estimateAnnualUnderwritingIncome(dep.character);
  assert(passiveIncome >= 8000, `Expected savings APY underwriting income, got ${passiveIncome}`);

  const loanEligibility = evaluateFinancingEligibility(dep.character, 'personal_loan', 10000);
  assert(loanEligibility.eligible, 'passive income qualifies borrower for personal loan');

  // Prison lock + rent pause test
  const leased = signApartmentLease(makeAdult({ cash: 20000 }), 'city_studio').character;
  const incarceratedTenant: CharacterProfile = {
    ...leased,
    career: createInitialCareerState(),
    crime: {
      ...createEmptyCrimeState(),
      prison: {
        facilityName: 'State Correctional',
        securityLevel: 'medium',
        chargeTitle: 'Vehicle Theft',
        yearsTotal: 2,
        yearsServed: 0,
        yearsRemaining: 2,
        behaviorScore: 70,
        paroleEligibleAtServed: 1,
        actionsTakenThisYear: 0,
        lastActionAge: null,
        lastProgressedAge: null,
      },
    },
  };

  assert(!depositToSavings(incarceratedTenant, 500).ok, 'deposit locked in prison');
  assert(!openCertificateOfDeposit(incarceratedTenant, 'cd_1y', 2000).ok, 'CD locked in prison');
  assert(!applyForPersonalLoan(incarceratedTenant, 'starter_credit').ok, 'loan locked in prison');
  assert(!cancelApartmentLease(incarceratedTenant).ok, 'lease cancellation locked in prison');

  const agedInPrison = ageUpCharacter(incarceratedTenant);
  assert(agedInPrison.finance?.activeLease !== null, 'Prison pauses lease without eviction');
  assert(agedInPrison.cash === incarceratedTenant.cash, 'Rent not charged while incarcerated');
}

console.log('bankingAndLeasing.test.ts passed');
