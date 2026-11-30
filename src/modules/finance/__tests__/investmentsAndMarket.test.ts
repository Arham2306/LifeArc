import type { CharacterProfile } from '../../../types/game';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth, stampPlayerNetWorth } from '../../assets/services/assetService';
import { createInitialCareerState } from '../../career/services/careerService';
import {
  createEmptyCrimeState,
  estimateAnnualUnderwritingIncome,
} from '../../crime/services/crimeSelectors';
import { createInitialEducation } from '../../education/services/educationService';
import { INVESTMENT_CATALOG } from '../data/investmentCatalog';
import {
  estimateAnnualDividendIncome,
  getTotalInvestmentsMarketValue,
} from '../services/financeSelectors';
import {
  buyInvestment,
  calculatePortfolioSummary,
  sellInvestment,
} from '../services/investmentService';
import {
  advanceMarketForYear,
  createInitialMarketState,
  createSeededRng,
  getEffectiveMarketState,
} from '../services/marketService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeInvestor(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const base: CharacterProfile = {
    id: 'char_investor',
    firstName: 'Maya',
    lastName: 'Lin',
    gender: 'female',
    age: 26,
    birthYear: 2000,
    country: 'United States',
    city: 'Seattle',
    occupation: 'Software Engineer',
    cash: 100000,
    bankBalance: 0,
    netWorth: 100000,
    isAlive: true,
    stats: {
      health: 85,
      happiness: 75,
      smarts: 88,
      looks: 75,
      karma: 75,
    },
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Ken',
        lastName: 'Lin',
        age: 56,
        occupation: 'Architect',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Sue',
        lastName: 'Lin',
        age: 54,
        occupation: 'Pharmacist',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      wealth: 'comfortable',
    },
    education: {
      ...createInitialEducation(),
      grades: 90,
      diplomas: ['High School Diploma', "Bachelor's Degree"],
    },
    career: createInitialCareerState(),
    relationships: [],
    timeline: [],
    seenEventIds: [],
    ...overrides,
  };
  return stampPlayerNetWorth(base);
}

function assertNetWorthSynced(person: CharacterProfile, label: string) {
  assert(
    person.netWorth === calculatePlayerNetWorth(person),
    `${label}: stored netWorth (${person.netWorth}) matches calculatePlayerNetWorth (${calculatePlayerNetWorth(person)})`,
  );
}

// 1. Deterministic initial market & multi-year market progression
{
  const m1 = createInitialMarketState(26, 'seed-alpha');
  const m2 = createInitialMarketState(26, 'seed-alpha');
  assert(
    Object.keys(m1.prices).length === INVESTMENT_CATALOG.length,
    'market covers every curated catalog ticker',
  );
  assert(m1.prices.VTIQ === m2.prices.VTIQ, 'seeded market is deterministic');
  assert(m1.priceHistory.BITC.length === 4, 'initial history contains 4 data points');

  const rng = createSeededRng('cycle-test');
  let curr = m1;
  for (let yr = 1; yr <= 4; yr++) {
    const adv = advanceMarketForYear(curr, 26 + yr, rng);
    curr = adv.marketState;
    for (const ticker of Object.keys(curr.prices)) {
      assert(curr.prices[ticker] >= 0.01, `${ticker} price stays >= $0.01`);
      assert(curr.priceHistory[ticker].length <= 6, `${ticker} history capped at 6 points`);
    }
  }
}

// 2. Buying ETF/Stock/Crypto applies category fees, tracks weighted avg cost basis, and syncs netWorth
{
  const fixedMarket = createInitialMarketState(26, 'fixed-buy-test');
  fixedMarket.prices.VTIQ = 100;
  fixedMarket.prices.BITC = 20000;
  fixedMarket.prices.US10 = 100;

  const investor = makeInvestor({
    cash: 50000,
    finance: {
      savingsAccountActive: false,
      cds: [],
      loans: [],
      activeLease: null,
      creditMissedPayments: 0,
      marketState: fixedMarket,
      holdings: [],
    },
  });

  // Buy $10,000 VTIQ @ $100 with 0.5% fee ($50) -> net $9,950 -> 99.5 shares
  const buy1 = buyInvestment(investor, 'VTIQ', 10000);
  assert(buy1.ok, 'VTIQ buy succeeds');
  assert(buy1.character.cash === 40000, 'order amount deducted from wallet cash');
  const vtiq1 = buy1.character.finance!.holdings![0];
  assert(vtiq1.shares === 99.5, `expected 99.5 shares after 0.5% fee, got ${vtiq1.shares}`);
  assertNetWorthSynced(buy1.character, 'after 1st VTIQ buy');

  // Price rises to $120; buy another $6,000 -> fee $30, net $5,970 -> 49.75 shares
  const updatedMarketChar: CharacterProfile = {
    ...buy1.character,
    finance: {
      ...buy1.character.finance!,
      marketState: {
        ...buy1.character.finance!.marketState!,
        prices: {
          ...buy1.character.finance!.marketState!.prices,
          VTIQ: 120,
        },
      },
    },
  };
  const buy2 = buyInvestment(updatedMarketChar, 'VTIQ', 6000);
  assert(buy2.ok, '2nd VTIQ buy succeeds');
  const vtiq2 = buy2.character.finance!.holdings![0];
  assert(Math.abs(vtiq2.shares - 149.25) < 0.001, 'shares sum cleanly across buys');
  assert(vtiq2.avgCostBasis > 100 && vtiq2.avgCostBasis < 120, 'weighted avgCostBasis updated');
  assertNetWorthSynced(buy2.character, 'after 2nd VTIQ buy');

  // Crypto 1.5% fee vs Bond 0.25% fee check
  const buyCrypto = buyInvestment(buy2.character, 'BITC', 10000);
  assert(buyCrypto.ok, 'BITC buy succeeds');
  const bitc = buyCrypto.character.finance!.holdings!.find((h) => h.ticker === 'BITC')!;
  assert(bitc.totalInvested === 9850, `crypto 1.5% fee leaves $9,850 net (got ${bitc.totalInvested})`);

  const buyBond = buyInvestment(buyCrypto.character, 'US10', 10000);
  assert(buyBond.ok, 'US10 bond buy succeeds');
  const us10 = buyBond.character.finance!.holdings!.find((h) => h.ticker === 'US10')!;
  assert(us10.totalInvested === 9975, `bond 0.25% fee leaves $9,975 net (got ${us10.totalInvested})`);
}

// 3. Selling partial and full positions computes realized gains & cleans up empty holdings
{
  const m = createInitialMarketState(26, 'sell-test');
  m.prices.APEX = 100;
  const start = makeInvestor({
    cash: 20000,
    finance: {
      savingsAccountActive: false,
      cds: [],
      loans: [],
      activeLease: null,
      creditMissedPayments: 0,
      marketState: m,
      holdings: [],
    },
  });

  const bought = buyInvestment(start, 'APEX', 10000).character; // $9,950 net -> 99.5 shares @ $100
  // Price doubles to $200
  const doubled: CharacterProfile = {
    ...bought,
    finance: {
      ...bought.finance!,
      marketState: {
        ...bought.finance!.marketState!,
        prices: {
          ...bought.finance!.marketState!.prices,
          APEX: 200,
        },
      },
    },
  };

  const summaryBefore = calculatePortfolioSummary(doubled);
  assert(summaryBefore.totalMarketValue === 19900, 'doubled holding worth $19,900');
  assert(summaryBefore.unrealizedGain === 9950, 'unrealized gain matches appreciation');

  // Partial sell $4,000
  const partial = sellInvestment(doubled, 'APEX', 4000);
  assert(partial.ok, 'partial sell succeeds');
  assert((partial.character.finance?.realizedGains ?? 0) > 1500, 'realized profit tracked on partial sell');
  assertNetWorthSynced(partial.character, 'after partial sell');

  // Sell all remaining
  const full = sellInvestment(partial.character, 'APEX', 'all');
  assert(full.ok, 'full sell succeeds');
  assert(getTotalInvestmentsMarketValue(full.character) === 0, 'all shares cleared after Sell All');
  assert(full.character.finance?.holdings?.length === 0, 'holdings array empty after Sell All');
  assertNetWorthSynced(full.character, 'after Sell All');
}

// 4. Age Up pays annual dividends & bond coupons into cash, advances market, and boosts underwriting
{
  const m = createInitialMarketState(26, 'dividend-test');
  m.prices.DIVD = 100;
  m.prices.US10 = 100;
  const investor = makeInvestor({
    cash: 50000,
    bankBalance: 25000,
    finance: {
      savingsAccountActive: false,
      cds: [],
      loans: [],
      activeLease: null,
      creditMissedPayments: 0,
      marketState: m,
      holdings: [],
    },
  });

  const afterBuy = buyInvestment(investor, 'DIVD', 40000).character;
  const estDiv = estimateAnnualDividendIncome(afterBuy);
  assert(estDiv > 1400, `expected annual dividend estimate > $1,400, got ${estDiv}`);

  const underwritingIncome = estimateAnnualUnderwritingIncome(afterBuy);
  assert(underwritingIncome === estDiv, 'unemployed dividend investor counts dividends in underwriting');

  const cashBeforeAgeUp = afterBuy.cash;
  const aged = ageUpCharacter(afterBuy);
  assert(
    aged.cash > cashBeforeAgeUp,
    `Age Up paid dividends into wallet cash (${cashBeforeAgeUp} -> ${aged.cash})`,
  );
  assert(aged.bankBalance === 25000, 'bankBalance stays untouched when savings APY not opted in');
  assert(
    (aged.finance?.marketState?.lastUpdatedAge ?? 0) === 27,
    'market state advanced to age 27',
  );
  assertNetWorthSynced(aged, 'after dividend Age Up');
}

// 5. Incarceration locks buying/selling while keeping effective market state read-only pure
{
  const start = makeInvestor({
    cash: 15000,
    crime: {
      ...createEmptyCrimeState(),
      prison: {
        facilityName: 'Federal Annex',
        securityLevel: 'minimum',
        chargeTitle: 'Wire Fraud',
        yearsTotal: 2,
        yearsServed: 0,
        yearsRemaining: 2,
        behaviorScore: 80,
        paroleEligibleAtServed: 1,
        actionsTakenThisYear: 0,
        lastActionAge: null,
        lastProgressedAge: null,
      },
    },
  });

  const eff1 = getEffectiveMarketState(start);
  const eff2 = getEffectiveMarketState(start);
  assert(eff1.prices.TECH === eff2.prices.TECH, 'getEffectiveMarketState is render-pure');
  assert(!buyInvestment(start, 'VTIQ', 1000).ok, 'buyInvestment blocked while in prison');
  assert(!sellInvestment(start, 'VTIQ', 'all').ok, 'sellInvestment blocked while in prison');
}

console.log('investmentsAndMarket.test.ts passed');
