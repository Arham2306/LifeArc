import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isStatDeltaBeneficial } from '../../../constants/stats';
import type { CharacterProfile } from '../../../types/game';
import { ActivitiesScreen } from '../../activities/components/ActivitiesScreen';
import { attendRehab } from '../../activities/services/addictionService';
import { performMindBodyAction, setCharacterDiet } from '../../activities/services/activitiesService';
import { goClubbing } from '../../activities/services/nightlifeService';
import { undergoPlasticSurgery } from '../../activities/services/surgeryService';
import { takeVacation } from '../../activities/services/travelLicenseService';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth, stampPlayerNetWorth } from '../../assets/services/assetService';
import { executeBusinessAction, exitBusiness, foundBusiness } from '../../business/services/businessService';
import {
  createInitialCareerState,
  performAskForPromotion,
  performRetire,
  performSlackOff,
  performSocializeWithCoworkers,
  performWorkHarder,
} from '../../career/services/careerService';
import { createEmptyCrimeState } from '../../crime/services/crimeSelectors';
import { applyCourtOutcome, attemptCrime } from '../../crime/services/crimeService';
import type { PendingCourtCase } from '../../crime/types';
import {
  createInitialEducation,
  performDropOut,
  performStudyHarder,
  takeAcademicPrepCourse,
} from '../../education/services/educationService';
import {
  buyPossession,
  cookMeal,
  createArt,
  formatStatEffectBadgeItems,
  formatStatEffectBadges,
  readBook,
  validPossessions,
} from '../../lifestyle/services/lifestyleService';
import { adoptPet, livingPets, playWithPet } from '../../pets/services/petService';
import { executeSocialAction } from '../../relationships/services/relationshipService';
import { DATE_VENUES } from '../../romance/data/romanticInteractions';
import { divorceService } from '../../romance/services/divorceService';
import { romanceService } from '../../romance/services/romanceService';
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

// 6. Phase 3B Activities stress wiring & Option A tuning
{
  const stressedBase = makeCharacter({
    age: 26,
    cash: 25000,
    stats: { health: 70, happiness: 60, smarts: 75, looks: 70, karma: 70, stress: 60 },
    activities: {
      diet: 'mediterranean',
      dietLastProgressedAge: null,
      gymMembershipActive: false,
      gymMembershipAge: null,
      martialArts: {},
      annualActionCounts: {},
      lastActionAge: null,
      licenses: {},
      lastDriversTestAge: null,
      lastVacationAge: null,
      lastEmigrationAge: null,
      plasticSurgeryCount: 0,
      addictions: [{ id: 'alcohol', severity: 35, acquiredAtAge: 25, lastProgressedAge: null }],
      lastRehabAge: null,
      pendingClaims: [],
    },
  });

  const walk = performMindBodyAction(stressedBase, 'walk_jog');
  assert(
    walk.succeeded &&
      walk.character.stats.health === 73 &&
      walk.character.stats.happiness === 61 &&
      walk.character.stats.stress === 54,
    'walk_jog Option A awards +3 Health, +1 Happiness, -6 Stress'
  );

  const meditate = performMindBodyAction(walk.character, 'meditate');
  assert(
    meditate.succeeded &&
      meditate.character.stats.happiness === 63 &&
      meditate.character.stats.karma === 72 &&
      meditate.character.stats.stress === 44,
    'meditate Option A awards +2 Happiness, +2 Karma, -10 Stress'
  );

  const gym = performMindBodyAction(meditate.character, 'gym_workout');
  assert(gym.succeeded && gym.character.stats.stress === 39, 'gym_workout relieves -5 Stress');

  const spa = performMindBodyAction(gym.character, 'spa_day');
  assert(
    spa.succeeded &&
      spa.character.stats.happiness === 69 &&
      spa.character.stats.stress === 25,
    'spa_day relieves -14 Stress'
  );

  const therapy = performMindBodyAction(
    makeCharacter({
      age: 26,
      cash: 500,
      stats: { health: 70, happiness: 60, smarts: 75, looks: 70, karma: 70, stress: 50 },
    }),
    'therapy_session'
  );
  assert(
    therapy.succeeded &&
      therapy.costPaid === 150 &&
      therapy.character.stats.happiness === 64 &&
      therapy.character.stats.stress === 32,
    'therapy_session costs $150 and relieves -18 Stress'
  );

  const vac = takeVacation(stressedBase, 'tropical_resort', 'economy', 'solo');
  assert(vac.succeeded && vac.character.stats.stress === 40, 'tropical_resort vacation relieves -20 Stress');

  const rehab = attendRehab(stressedBase, 'alcohol', 'standard', () => 0.1);
  assert(rehab.succeeded && rehab.character.stats.stress === 45, 'standard rehab relieves -15 Stress');

  const electricNight = goClubbing(stressedBase, () => 0.1);
  assert(
    electricNight.succeeded && electricNight.character.stats.stress === 54,
    'goClubbing Electric Night relieves -6 Stress'
  );

  const barScuffle = goClubbing(stressedBase, () => 0.65);
  assert(
    barScuffle.succeeded && barScuffle.character.stats.stress === 72,
    'goClubbing Bar Scuffle adds +12 Stress'
  );

  const botchedSurgery = undergoPlasticSurgery(stressedBase, 'rhinoplasty', 'budget', () => 0.0);
  assert(
    botchedSurgery.succeeded && botchedSurgery.character.stats.stress === 75,
    'botched plastic surgery adds +15 Stress'
  );

  // Mediterranean diet annual progression lowers Stress by -3 on Age Up
  const medDietChar = setCharacterDiet(
    makeCharacter({
      age: 26,
      cash: 5000,
      stats: { health: 75, happiness: 70, smarts: 75, looks: 70, karma: 70, stress: 25 },
      occupation: 'Retired',
      career: {
        ...createInitialCareerState(),
        history: [
          {
            id: 'h_ret_med',
            jobId: 'analyst',
            title: 'Analyst',
            companyName: 'Apex',
            type: 'full_time',
            startAge: 20,
            endAge: 26,
            finalSalary: 50000,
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
    }),
    'mediterranean'
  ).character;
  const agedMedDiet = ageUpCharacter(medDietChar);
  // 25 start - 6 baseline - 6 retired - 3 mediterranean diet = 10
  assert(agedMedDiet.stats.stress === 10, `Mediterranean diet adds -3 annual stress relief (got ${agedMedDiet.stats.stress})`);
}

// 7. Phase 3B Career, Education & Business Stress actions
{
  const worker = makeCharacter({
    age: 62,
    stats: { health: 80, happiness: 70, smarts: 85, looks: 75, karma: 75, stress: 40 },
    career: {
      currentJob: {
        jobId: 'software_developer',
        title: 'Software Developer',
        companyName: 'CloudCo',
        field: 'technology',
        type: 'full_time',
        salary: 95000,
        yearsInJob: 2,
        performance: 88,
        hiredAge: 60,
        icon: '💻',
      },
      history: [],
      totalCareerEarnings: 190000,
      rejectedJobIdsThisYear: [],
      yearActions: {
        workedHarder: false,
        slackedOff: false,
        askedForRaise: false,
        askedForPromotion: false,
        socializedWithCoworkers: false,
      },
    },
  });

  const worked = performWorkHarder(worker);
  assert(worked.character.stats.stress === 48, 'performWorkHarder adds +8 Stress');

  const slacked = performSlackOff(worked.character);
  assert(slacked.character.stats.stress === 40, 'performSlackOff relieves -8 Stress');

  const socialized = performSocializeWithCoworkers(slacked.character);
  assert(socialized.character.stats.stress === 36, 'performSocializeWithCoworkers relieves -4 Stress');

  const promo = performAskForPromotion(socialized.character);
  assert(promo.character.stats.stress === 40, 'performAskForPromotion adds +4 Stress');

  const retired = performRetire(promo.character);
  assert(retired.character.stats.stress === 25, 'performRetire relieves -15 Stress');

  // Education actions
  const student = makeCharacter({
    age: 19,
    cash: 2000,
    occupation: 'University Student',
    stats: { health: 80, happiness: 70, smarts: 80, looks: 75, karma: 75, stress: 30 },
    education: {
      ...createInitialEducation(),
      currentStage: 'university',
      schoolName: 'State University',
      grades: 72,
      diplomas: ['High School Diploma'],
      university: {
        universityName: 'State University',
        majorId: 'cs',
        majorName: 'Computer Science',
        degreeTitle: 'B.S. in Computer Science',
        year: 2,
        totalYears: 4,
        fundingType: 'student_loan',
        tuitionPerYear: 12000,
      },
    },
  });
  const studied = performStudyHarder(student);
  assert(studied.character.stats.stress === 36, 'performStudyHarder adds +6 Stress');
  const dropped = performDropOut(studied.character);
  assert(dropped.character.stats.stress === 26, 'performDropOut relieves -10 Stress');

  const prep = takeAcademicPrepCourse({
    ...dropped.character,
    education: { ...dropped.character.education, grades: 62 },
  });
  assert(prep.ok && prep.character.stats.stress === 32, 'takeAcademicPrepCourse adds +6 Stress');

  // Business actions & exit
  const ceoBase = makeCharacter({
    age: 32,
    cash: 250000,
    stats: { health: 80, happiness: 75, smarts: 88, looks: 75, karma: 75, stress: 30 },
  });
  const founded = foundBusiness(ceoBase, {
    templateId: 'biz_coffee_shop',
    customName: 'Apex Brew',
    icon: '☕',
    fundingMethod: 'bootstrapped',
  });
  const matureBiz = {
    ...founded.business,
    yearsInOperation: 3,
    brandReputation: 85,
    qualityScore: 85,
    treasury: 250000,
  };
  const openedBranch = executeBusinessAction(matureBiz, founded.character, 'open_branch');
  assert(
    openedBranch.success && openedBranch.character.stats.stress === 40,
    'open_branch adds +10 Stress'
  );
  const downsized = executeBusinessAction(
    openedBranch.business,
    openedBranch.character,
    'downsize_workers',
    { count: 1 }
  );
  assert(
    downsized.success && downsized.character.stats.stress === 48,
    'downsize_workers adds +8 Stress'
  );
  const retreat = executeBusinessAction(
    downsized.business,
    downsized.character,
    'company_retreat'
  );
  assert(
    retreat.success && retreat.character.stats.stress === 42,
    'company_retreat relieves -6 Stress'
  );
  const ipo = exitBusiness(retreat.business, retreat.character, 'ipo');
  assert(ipo.character.stats.stress === 22, 'exitBusiness IPO relieves -20 Stress');
  const acq = exitBusiness(retreat.business, retreat.character, 'acquisition');
  assert(acq.character.stats.stress === 22, 'exitBusiness acquisition relieves -20 Stress');
}

// 8. Phase 3B Lifestyle, Pets, Relationships, Romance, Crime & UI badge formatting
{
  // Lifestyle starter vs upgrade + wellness book
  let lifestyleChar = makeCharacter({
    age: 24,
    cash: 5000,
    stats: { health: 75, happiness: 70, smarts: 70, looks: 70, karma: 70, stress: 40 },
  });
  lifestyleChar = buyPossession(lifestyleChar, 'kitchen_skillet').character;
  const cookedStarter = cookMeal(lifestyleChar);
  assert(cookedStarter.ok && cookedStarter.character.stats.stress === 35, 'starter hobby relieves -5 Stress');

  let upgradeChar = buyPossession(cookedStarter.character, 'art_studio_easel').character;
  const artUpgrade = createArt(upgradeChar);
  assert(artUpgrade.ok && artUpgrade.character.stats.stress === 28, 'upgrade hobby relieves -7 Stress');

  const boughtBook = buyPossession(artUpgrade.character, 'book_stoic_walk').character;
  const bookId = validPossessions(boughtBook).find((p) => p.catalogId === 'book_stoic_walk')!.id;
  const readStoic = readBook(boughtBook, bookId);
  assert(readStoic.ok && readStoic.character.stats.stress === 22, 'book_stoic_walk relieves -6 Stress');

  // Pets
  const petOwner = adoptPet(readStoic.character, 'pet_dog', 'playful', 'Biscuit').character;
  const petId = livingPets(petOwner)[0]!.id;
  const playedPet = playWithPet(petOwner, petId);
  assert(playedPet.ok && playedPet.character.stats.stress === 18, 'playWithPet relieves -4 Stress');

  // Relationships spend_time & outing
  const friend = {
    id: 'friend_stress_1',
    firstName: 'Maya',
    lastName: 'Chen',
    gender: 'female' as const,
    age: 24,
    role: 'Friend',
    relationshipType: 'friend' as const,
    relationship: 70,
    originStory: 'Neighbor',
    stageMet: 'adulthood' as const,
  };
  const socialBase: CharacterProfile = {
    ...playedPet.character,
    relationships: [friend],
  };
  const spentTime = executeSocialAction(
    socialBase,
    {
      id: friend.id,
      name: 'Maya Chen',
      role: 'Friend',
      type: 'friend',
      relationship: 70,
      isAlive: true,
      age: 24,
    },
    'spend_time'
  );
  assert(spentTime.character.stats.stress === 14, 'spend_time relieves -4 Stress');

  const outingRes = executeSocialAction(
    spentTime.character,
    {
      id: friend.id,
      name: 'Maya Chen',
      role: 'Friend',
      type: 'friend',
      relationship: 70,
      isAlive: true,
      age: 24,
    },
    'outing',
    undefined,
    'outing_movie'
  );
  assert(outingRes.character.stats.stress === 8, 'outing relieves -6 Stress');

  // Romance Date, Breakup, Divorce
  const partnerTarget = {
    ...friend,
    id: 'partner_stress_1',
    role: 'Wife',
    relationshipType: 'spouse' as const,
    romanticStage: 'married' as const,
    romanceMeter: 80,
    partnerStats: {
      craziness: 20,
      generosity: 70,
      looks: 75,
      smarts: 75,
      fertility: 60,
      yearsTogether: 4,
    },
  };
  const dateOutcome = romanceService.executeDate(socialBase, partnerTarget, DATE_VENUES[0]);
  assert(dateOutcome.result.stressDelta === -6, 'calm romantic date yields -6 stressDelta');

  const talkOutcome = romanceService.executeRomanticTalk(socialBase, partnerTarget, {
    id: 'talk_1',
    topic: 'Future Dreams',
    dialogue: 'Where do you see us in 5 years?',
    minRomance: 0,
    reaction: 'smiled warmly.',
  });
  assert(talkOutcome.result.stressDelta === -4, 'romantic deep talk yields -4 stressDelta');

  const breakupOutcome = romanceService.executeBreakup(socialBase, partnerTarget);
  assert(breakupOutcome.result.stressDelta === 18, 'breakup yields +18 stressDelta');

  const divorced = divorceService.executeDivorce(
    { ...socialBase, partner: partnerTarget, relationships: [partnerTarget] },
    partnerTarget,
    'standard'
  );
  assert(divorced.updatedCharacter.stats.stress === 36, 'divorce adds +18 Stress (18 -> 36)');

  // Crime arrest & court conviction
  const arrestBase = makeCharacter({
    age: 24,
    cash: 2000,
    stats: { health: 80, happiness: 70, smarts: 60, looks: 70, karma: 60, stress: 25 },
    crime: createEmptyCrimeState(),
  });
  // Pick a high-visibility crime where detection happens or verify arrest path
  let arrestDetectedChar: CharacterProfile | null = null;
  for (let i = 0; i < 40; i++) {
    const res = attemptCrime({ ...arrestBase, age: 24 + (i % 5), id: `arrest-seed-${i}` }, 'bank_heist');
    if (res.ok && res.pendingCase) {
      arrestDetectedChar = res.character;
      break;
    }
  }
  assert(
    arrestDetectedChar !== null && arrestDetectedChar.stats.stress === 40,
    'crime arrest adds +15 Stress (25 -> 40)'
  );

  const syntheticCase: PendingCourtCase = {
    id: 'case-stress-1',
    crimeId: 'shoplifting',
    title: 'Shoplifting',
    tier: 'petty',
    offenseClass: 'misdemeanor',
    jurisdiction: 'adult',
    arrestedAtAge: 24,
    arrestedAtYear: 2026,
    executionSucceeded: false,
    injured: false,
    attemptedPayout: 0,
    baseFine: 300,
    baseSentenceYears: 1,
    legalStatus: 'pending_trial',
    exposure: 'witness_known',
    offendedOnProbation: false,
    arrestHappinessApplied: -5,
    arrestHealthApplied: 0,
    institutionalReportFiled: false,
  };
  const convicted = applyCourtOutcome(
    { ...arrestBase, stats: { ...arrestBase.stats, stress: 40 } },
    syntheticCase,
    'public_defender',
    'probation'
  );
  assert(convicted.ok && convicted.character.stats.stress === 55, 'court conviction adds +15 Stress');

  // Badge formatting & ActivitiesScreen SSR Stress chips
  const formattedStrings = formatStatEffectBadges({ happiness: 2, stress: -7 });
  assert(
    formattedStrings.join(', ') === '+2 Happiness, -7 Stress',
    'formatStatEffectBadges formats Stress cleanly'
  );
  const badgeItems = formatStatEffectBadgeItems({ stress: -5 });
  assert(badgeItems[0]?.positive === true, 'formatStatEffectBadgeItems marks -Stress as positive');

  const mindBodyHtml = renderToStaticMarkup(
    React.createElement(ActivitiesScreen, {
      character: makeCharacter({ age: 24, cash: 500 }),
      onUpdateCharacter: () => {},
      onBackToMenu: () => {},
      initialTab: 'mind_body',
    })
  );
  assert(
    mindBodyHtml.includes('-10 Stress') && mindBodyHtml.includes('-18 Stress'),
    'ActivitiesScreen Mind & Body SSR renders Stress relief badges'
  );
}

console.log('stressAndBalance.test.ts passed');
