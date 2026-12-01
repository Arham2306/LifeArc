import { isStatDeltaBeneficial } from '../../../constants/stats';
import type { CharacterProfile } from '../../../types/game';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth, stampPlayerNetWorth } from '../../assets/services/assetService';
import { createInitialCareerState } from '../../career/services/careerService';
import { createInitialEducation } from '../../education/services/educationService';
import { applyEffects } from '../services/statService';
import {
  STRESS_CHILDHOOD_CAP,
  evaluateAnnualStressForYear,
  getCharacterStress,
  getStressBreakdown,
  getStressTier,
  getStressTierMeta,
} from '../services/stressService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeCharacter(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const base: CharacterProfile = {
    id: 'char_stress_test',
    firstName: 'Sam',
    lastName: 'Parker',
    gender: 'male',
    age: 26,
    birthYear: 2000,
    country: 'United States',
    city: 'Seattle',
    occupation: 'Software Engineer',
    cash: 25000,
    bankBalance: 0,
    netWorth: 25000,
    isAlive: true,
    stats: {
      health: 80,
      happiness: 75,
      smarts: 80,
      looks: 75,
      karma: 75,
    },
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Tom',
        lastName: 'Parker',
        age: 56,
        occupation: 'Engineer',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Laura',
        lastName: 'Parker',
        age: 54,
        occupation: 'Teacher',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      wealth: 'comfortable',
    },
    education: {
      ...createInitialEducation(),
      grades: 80,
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

// 1. Legacy stress: undefined safety & exact applyEffects clamping
{
  const legacy = makeCharacter();
  assert(legacy.stats.stress === undefined, 'legacy character fixture omits stress');
  assert(getCharacterStress(legacy) === 0, 'getCharacterStress normalizes undefined to 0');

  const increased = applyEffects(legacy, { stress: 42 });
  assert(increased.character.stats.stress === 42, 'applyEffects initializes stress from 0 -> 42');
  assert(increased.applied.stress === 42, 'applied delta tracks exact stress change');

  const relieved = applyEffects(increased.character, { stress: -60 });
  assert(relieved.character.stats.stress === 0, 'stress clamps cleanly at 0');

  const maxed = applyEffects(increased.character, { stress: 120 });
  assert(maxed.character.stats.stress === 100, 'stress clamps cleanly at 100');
}

// 2. Inverted polarity helper & tier metadata
{
  assert(isStatDeltaBeneficial('stress', -10), '-10 Stress is beneficial (emerald)');
  assert(!isStatDeltaBeneficial('stress', 8), '+8 Stress is harmful (rose)');
  assert(isStatDeltaBeneficial('health', 5), '+5 Health is beneficial');
  assert(!isStatDeltaBeneficial('happiness', -4), '-4 Happiness is harmful');

  assert(getStressTier(15) === 'calm', '15 -> calm');
  assert(getStressTier(45) === 'strained', '45 -> strained');
  assert(getStressTier(72) === 'high', '72 -> high');
  assert(getStressTier(90) === 'burnout', '90 -> burnout');
  assert(getStressTierMeta(15).strokeColor === '#15803d', 'calm ring color is green');
  assert(getStressTierMeta(90).strokeColor === '#be123c', 'burnout ring color is crimson');
}

// 3. Childhood safety cap keeps children <= 30 Stress
{
  const child = makeCharacter({
    age: 8,
    occupation: 'Elementary School Student',
    stats: { health: 80, happiness: 70, smarts: 60, looks: 65, karma: 90, stress: 25 },
    education: {
      ...createInitialEducation(),
      currentStage: 'elementary',
      studyPace: 'grind',
      grades: 80,
    },
  });
  const result = evaluateAnnualStressForYear(child, {
    nextAge: 9,
    isIncarceratedForYear: false,
    isUnhoused: true, // extreme test fixture to ensure cap holds
    studyPace: 'grind',
    educationStage: 'elementary',
    hasAcademicProbation: false,
    hasActiveJob: false,
    jobSalary: 0,
    jobPerformance: 100,
    isRetired: false,
    business: null,
    missedLoanPaymentThisYear: false,
    parentDiedThisYear: true,
    activeConditionCount: 1,
    activeAddictionCount: 0,
    hasPendingCourt: false,
    isOnProbation: false,
    hasClosePartner: false,
    youngChildrenCount: 0,
    petCount: 0,
    practicedHobbyThisYear: false,
  });
  assert(
    result.nextStress === STRESS_CHILDHOOD_CAP,
    `childhood stress capped at ${STRESS_CHILDHOOD_CAP} (got ${result.nextStress})`,
  );
  assert(result.tier === 'calm', 'childhood stress cap keeps tier calm');
  assert(result.healthDelta === 0, 'calm tier deals 0 health penalty');
}

// 4. Overloaded hustler hits Burnout -> Health/Happiness/Looks/Performance penalties + crisis event
{
  const hustler = makeCharacter({
    age: 24,
    cash: 50000,
    stats: { health: 82, happiness: 72, smarts: 80, looks: 74, karma: 70, stress: 78 },
    education: {
      ...createInitialEducation(),
      currentStage: 'university',
      studyPace: 'grind',
      grades: 75,
      studentDebt: 60000,
      academicProbationYears: 1,
    },
    career: {
      ...createInitialCareerState(),
      currentJob: {
        jobId: 'analyst',
        title: 'Senior Analyst',
        companyName: 'Apex Corp',
        field: 'business_finance',
        type: 'full_time',
        salary: 65000,
        yearsInJob: 2,
        performance: 70,
        hiredAge: 22,
        icon: '💼',
      },
    },
    housing: {
      arrangement: 'rented_accommodation',
      moveOutDeadlineAge: 21,
      yearsUnhoused: 0,
      age18PromptShown: true,
      age19ReminderLogged: true,
      age20WarningShown: true,
      movedOutPromptShown: true,
      pendingNotice: null,
    },
  });

  const breakdown = getStressBreakdown(hustler);
  assert(breakdown.projectedAnnualDelta > 15, 'overloaded hustler has high positive stress delta');
  assert(
    breakdown.drivers.some((d) => d.id === 'study_grind') &&
      breakdown.drivers.some((d) => d.id === 'working_student'),
    'breakdown identifies grind pace and working student load',
  );

  const aged = ageUpCharacter(hustler);
  assert((aged.stats.stress ?? 0) >= 85, `expected burnout stress >=85, got ${aged.stats.stress}`);
  assert(aged.stats.health < 82, 'burnout reduced health');
  assert(aged.stats.happiness < 72, 'burnout reduced happiness');
  assert(
    aged.timeline.some((e) => e.title === 'Burnout Crisis!'),
    'burnout crisis event recorded on timeline',
  );
  assert(aged.netWorth === calculatePlayerNetWorth(aged), 'netWorth invariant preserved');
}

// 5. Calm retired adult with supportive partner, pet & hobby stays relaxed with 0 burnout
{
  const balanced = makeCharacter({
    age: 42,
    occupation: 'Retired',
    stats: { health: 78, happiness: 76, smarts: 80, looks: 74, karma: 80, stress: 14 },
    career: {
      ...createInitialCareerState(),
      history: [
        {
          id: 'hist_ret',
          jobId: 'analyst',
          title: 'Senior Analyst',
          companyName: 'Apex Corp',
          type: 'full_time',
          startAge: 24,
          endAge: 40,
          finalSalary: 95000,
          reasonForLeaving: 'retired',
        },
      ],
    },
    housing: {
      arrangement: 'rented_accommodation',
      moveOutDeadlineAge: 21,
      yearsUnhoused: 0,
      age18PromptShown: true,
      age19ReminderLogged: true,
      age20WarningShown: true,
      movedOutPromptShown: true,
      pendingNotice: null,
    },
    partner: {
      id: 'partner_1',
      firstName: 'Alex',
      lastName: 'Kim',
      gender: 'female',
      age: 41,
      role: 'Wife',
      relationshipType: 'spouse',
      relationship: 88,
      originStory: 'College sweetheart',
      stageMet: 'university',
      romanticStage: 'married',
    },
    pets: {
      animals: [
        {
          id: 'pet_1',
          name: 'Mochi',
          species: 'pet_dog',
          temperament: 'playful',
          petAge: 3,
          adoptedAtAge: 39,
          health: 95,
          attachment: 80,
          lastFedAge: 42,
          lastPlayedAge: 42,
          lastVetAge: 42,
          lastMoment: 'Went for a walk',
          status: 'living',
        },
      ],
    },
    lifestyle: {
      possessions: [],
      hobbies: [{ id: 'music', level: 3, lastActionAge: 42 }],
    },
  });

  const breakdown = getStressBreakdown(balanced);
  assert(breakdown.projectedAnnualDelta < 0, 'retired + partner + pet + hobby yields net relief');
  const aged = ageUpCharacter(balanced);
  assert((aged.stats.stress ?? 0) === 0, 'stress recovers down to 0 Calm');
}

console.log('stressAndBalance.test.ts passed');
