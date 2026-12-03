import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StressBreakdownModal } from '../../../components/game/StressBreakdownModal';
import { VitalityCard } from '../../../components/game/VitalityCard';
import { ActionOutcomeModal } from '../../../components/ui/ActionOutcomeModal';
import { isStatDeltaBeneficial } from '../../../constants/stats';
import type { CharacterProfile, PersonProfile } from '../../../types/game';
import { ActivitiesScreen } from '../../activities/components/ActivitiesScreen';
import { attendRehab } from '../../activities/services/addictionService';
import { performMindBodyAction, setCharacterDiet } from '../../activities/services/activitiesService';
import { goClubbing } from '../../activities/services/nightlifeService';
import { undergoPlasticSurgery } from '../../activities/services/surgeryService';
import { takeVacation } from '../../activities/services/travelLicenseService';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth, stampPlayerNetWorth } from '../../assets/services/assetService';
import { resolvePostAgeUpModalStep } from '../../assets/services/housingService';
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
  applyStressInducedHeartCondition,
  consultDoctor,
  enrollCare,
  hasUntreatedHeartCondition,
  openConditions,
  startTreatment,
} from '../../healthcare/services/healthcareService';
import { STRESS_EVENTS } from '../../events/data/stressEvents';
import { getEligibleEvents } from '../../events/services/eventService';
import {
  buyPossession,
  cookMeal,
  createArt,
  formatStatEffectBadgeItems,
  formatStatEffectBadges,
  practiceHobby,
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
  STRESS_EXHAUSTION_LOCK_MESSAGE,
  STRESS_HEART_ATTACK_DEATH_CAUSE,
  acknowledgeStressBreakdown,
  evaluateAnnualStressForYear,
  evaluateStressBreakingPoint,
  getCharacterStress,
  getStressBreakdown,
  getStressTier,
  getStressTierMeta,
  isStressExhaustionLocked,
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
      grades: 80,
    },
  });
  const result = evaluateAnnualStressForYear(child, {
    nextAge: 9,
    isIncarceratedForYear: false,
    isUnhoused: true, // extreme test fixture to ensure cap holds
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
    breakdown.drivers.some((d) => d.id === 'school_coursework') &&
      breakdown.drivers.some((d) => d.id === 'working_student'),
    'breakdown identifies higher ed coursework and working student load',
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
      walk.character.stats.stress === 56,
    'walk_jog Option A awards +3 Health, +1 Happiness, -4 Stress'
  );

  const meditate = performMindBodyAction(walk.character, 'meditate');
  assert(
    meditate.succeeded &&
      meditate.character.stats.happiness === 63 &&
      meditate.character.stats.karma === 72 &&
      meditate.character.stats.stress === 50,
    'meditate Option A awards +2 Happiness, +2 Karma, -6 Stress'
  );

  const gym = performMindBodyAction(meditate.character, 'gym_workout');
  assert(gym.succeeded && gym.character.stats.stress === 47, 'gym_workout relieves -3 Stress');

  const spa = performMindBodyAction(gym.character, 'spa_day');
  assert(
    spa.succeeded &&
      spa.character.stats.happiness === 69 &&
      spa.character.stats.stress === 37,
    'spa_day relieves -10 Stress'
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
      therapy.character.stats.stress === 34,
    'therapy_session costs $150 and relieves -16 Stress'
  );

  const vac = takeVacation(stressedBase, 'tropical_resort', 'economy', 'solo');
  assert(vac.succeeded && vac.character.stats.stress === 42, 'tropical_resort vacation relieves -18 Stress');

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
  // 25 start - 2 baseline - 6 retired - 2 mediterranean diet = 15
  assert(agedMedDiet.stats.stress === 15, `Mediterranean diet adds -2 annual stress relief (got ${agedMedDiet.stats.stress})`);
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
  assert(slacked.character.stats.stress === 42, 'performSlackOff relieves -6 Stress');

  const socialized = performSocializeWithCoworkers(slacked.character);
  assert(socialized.character.stats.stress === 38, 'performSocializeWithCoworkers relieves -4 Stress');

  const promo = performAskForPromotion(socialized.character);
  assert(promo.character.stats.stress === 42, 'performAskForPromotion adds +4 Stress');

  const retired = performRetire(promo.character);
  assert(retired.character.stats.stress === 27, 'performRetire relieves -15 Stress');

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
  const studied1 = performStudyHarder(student);
  assert(studied1.character.stats.stress === 33, 'performStudyHarder adds +3 Stress per click');
  const studied2 = performStudyHarder(studied1.character);
  const studied3 = performStudyHarder(studied2.character);
  assert(studied3.character.stats.stress === 39, '3 Study Harder clicks add +9 Stress total');
  const studied4Blocked = performStudyHarder(studied3.character);
  assert(
    studied4Blocked.character.stats.stress === 39 &&
      studied4Blocked.outcome.title === 'Study Limit Reached',
    '4th Study Harder click in same year is blocked without adding Stress',
  );
  const dropped = performDropOut(studied3.character);
  assert(dropped.character.stats.stress === 29, 'performDropOut relieves -10 Stress');

  const prep = takeAcademicPrepCourse({
    ...dropped.character,
    education: { ...dropped.character.education, grades: 62 },
  });
  assert(prep.ok && prep.character.stats.stress === 35, 'takeAcademicPrepCourse adds +6 Stress');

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
  assert(cookedStarter.ok && cookedStarter.character.stats.stress === 37, 'starter hobby relieves -3 Stress');

  let upgradeChar = buyPossession(cookedStarter.character, 'art_studio_easel').character;
  const artUpgrade = createArt(upgradeChar);
  assert(artUpgrade.ok && artUpgrade.character.stats.stress === 33, 'upgrade hobby relieves -4 Stress');

  const boughtBook = buyPossession(artUpgrade.character, 'book_stoic_walk').character;
  const bookId = validPossessions(boughtBook).find((p) => p.catalogId === 'book_stoic_walk')!.id;
  const readStoic = readBook(boughtBook, bookId);
  assert(readStoic.ok && readStoic.character.stats.stress === 29, 'book_stoic_walk relieves -4 Stress');

  // Pets
  const petOwner = adoptPet(readStoic.character, 'pet_dog', 'playful', 'Biscuit').character;
  const petId = livingPets(petOwner)[0]!.id;
  const playedPet = playWithPet(petOwner, petId);
  assert(playedPet.ok && playedPet.character.stats.stress === 27, 'playWithPet relieves -2 Stress');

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
  assert(spentTime.character.stats.stress === 25, 'spend_time relieves -2 Stress');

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
  assert(outingRes.character.stats.stress === 21, 'outing relieves -4 Stress');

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
  assert(divorced.updatedCharacter.stats.stress === 45, 'divorce adds +18 Stress (27 -> 45)');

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
    mindBodyHtml.includes('Meditate') &&
      mindBodyHtml.includes('Therapy Session') &&
      !mindBodyHtml.includes('-6 Stress') &&
      !mindBodyHtml.includes('-16 Stress'),
    'ActivitiesScreen Mind & Body SSR renders simplified rows without pre-click Stress badges'
  );

  const outcomeModalHtml = renderToStaticMarkup(
    React.createElement(ActionOutcomeModal, {
      isOpen: true,
      onClose: () => {},
      title: 'Therapy Session',
      message: 'Structured counseling to work through emotional weight and stress.',
      statEffects: { happiness: 4, stress: -16 },
    })
  );
  assert(
    outcomeModalHtml.includes('Happiness') &&
      outcomeModalHtml.includes('>+4<') &&
      outcomeModalHtml.includes('Stress') &&
      outcomeModalHtml.includes('>-16<'),
    'ActionOutcomeModal renders post-activity Happiness +4 and Stress -16 stat chips'
  );
}

// 9. Phase 3C StressBreakdownModal & VitalityCard interactive SSR checks
{
  const medHighStressChar = setCharacterDiet(
    makeCharacter({
      age: 30,
      cash: 5000,
      stats: { health: 75, happiness: 65, smarts: 80, looks: 70, karma: 70, stress: 72 },
      career: {
        currentJob: {
          jobId: 'exec',
          title: 'Director',
          companyName: 'Nimbus',
          field: 'technology',
          type: 'full_time',
          salary: 140000,
          yearsInJob: 3,
          performance: 85,
          hiredAge: 27,
          icon: '💼',
        },
        history: [],
        totalCareerEarnings: 300000,
        rejectedJobIdsThisYear: [],
        yearActions: {
          workedHarder: false,
          slackedOff: false,
          askedForRaise: false,
          askedForPromotion: false,
          socializedWithCoworkers: false,
        },
      },
    }),
    'mediterranean'
  ).character;

  const modalHtml = renderToStaticMarkup(
    React.createElement(StressBreakdownModal, {
      character: medHighStressChar,
      isOpen: true,
      onClose: () => {},
      onOpenActivities: () => {},
      onOpenLifestyle: () => {},
    })
  );
  assert(
    modalHtml.includes('72/100') &&
      modalHtml.includes('High Stress') &&
      modalHtml.includes('Mediterranean Diet') &&
      modalHtml.includes('-2/yr') &&
      modalHtml.includes('Ways to Unwind') &&
      modalHtml.includes('Open Everyday Activities') &&
      modalHtml.includes('Open Lifestyle &amp; Hobbies'),
    'StressBreakdownModal renders tier, drivers, Mediterranean relief, and quick navigation buttons'
  );

  const childModalHtml = renderToStaticMarkup(
    React.createElement(StressBreakdownModal, {
      character: makeCharacter({
        age: 8,
        occupation: 'Elementary Student',
        stats: { health: 80, happiness: 80, smarts: 60, looks: 70, karma: 75, stress: 12 },
      }),
      isOpen: true,
      onClose: () => {},
    })
  );
  assert(
    childModalHtml.includes('Childhood protection active'),
    'StressBreakdownModal shows childhood cap protection note under Age 12'
  );

  const hudHtml = renderToStaticMarkup(
    React.createElement(VitalityCard, {
      stats: medHighStressChar.stats,
      onSelectStress: () => {},
    })
  );
  assert(
    hudHtml.includes('<button') && hudHtml.includes('Stress: 72% (High Stress)'),
    'VitalityCard renders interactive Stress button when onSelectStress is provided'
  );
}

// 10. Phase 3C High-Stress & Burnout interactive events (`minStress` gating)
{
  const baseEmployed = makeCharacter({
    age: 30,
    stats: { health: 75, happiness: 70, smarts: 80, looks: 75, karma: 70, stress: 20 },
    career: {
      currentJob: {
        jobId: 'analyst',
        title: 'Analyst',
        companyName: 'Vertex',
        field: 'business_finance',
        type: 'full_time',
        salary: 85000,
        yearsInJob: 2,
        performance: 80,
        hiredAge: 28,
        icon: '💼',
      },
      history: [],
      totalCareerEarnings: 170000,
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

  const stressIds = new Set(STRESS_EVENTS.map((e) => e.id));
  const calmEligible = getEligibleEvents(baseEmployed).filter((e) => stressIds.has(e.id));
  assert(calmEligible.length === 0, 'Calm character unlocks 0 Stress/Burnout events');

  const highStressIds = new Set(
    getEligibleEvents({
      ...baseEmployed,
      stats: { ...baseEmployed.stats, stress: 72 },
    })
      .filter((e) => stressIds.has(e.id))
      .map((e) => e.id)
  );
  assert(
    highStressIds.has('stress_sleepless_spiral') &&
      highStressIds.has('stress_doctors_burnout_warning') &&
      highStressIds.has('stress_mental_health_day') &&
      !highStressIds.has('stress_executive_breaking_point') &&
      !highStressIds.has('stress_overdue_panic'),
    'Stress 72 employed unlocks sleepless spiral, doctor warning, and mental health day only'
  );

  const burnoutBiz = foundBusiness(
    {
      ...baseEmployed,
      cash: 100000,
      stats: { ...baseEmployed.stats, stress: 88 },
    },
    {
      templateId: 'biz_coffee_shop',
      customName: 'Stress Cafe',
      icon: '☕',
      fundingMethod: 'bootstrapped',
    }
  ).character;
  const burnoutEligible = getEligibleEvents(burnoutBiz).filter((e) => stressIds.has(e.id));
  assert(burnoutEligible.length === 5, 'Burnout (88) business owner unlocks all 5 Stress events');
}

// 11. Phase 3C 40-year multi-decade trajectory simulation (Age 18 -> 58)
{
  // Archetype B: Balanced adult stays out of Burnout and shows natural mid-life Looks aging
  let balanced = makeCharacter({
    age: 18,
    cash: 150000,
    occupation: 'Junior Analyst',
    stats: { health: 82, happiness: 78, smarts: 75, looks: 84, karma: 75, stress: 10 },
    career: {
      currentJob: {
        jobId: 'analyst',
        title: 'Analyst',
        companyName: 'Civic Co',
        field: 'business_finance',
        type: 'full_time',
        salary: 65000,
        yearsInJob: 1,
        performance: 82,
        hiredAge: 18,
        icon: '💼',
      },
      history: [],
      totalCareerEarnings: 0,
      rejectedJobIdsThisYear: [],
      yearActions: {
        workedHarder: false,
        slackedOff: false,
        askedForRaise: false,
        askedForPromotion: false,
        socializedWithCoworkers: false,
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
    partner: {
      id: 'bal_partner',
      firstName: 'Taylor',
      lastName: 'Reed',
      gender: 'female',
      age: 18,
      role: 'Wife',
      relationshipType: 'spouse',
      relationship: 90,
      originStory: 'High school sweetheart',
      stageMet: 'high_school',
      romanticStage: 'married',
    },
  });
  balanced = buyPossession(balanced, 'instrument_keyboard').character;
  balanced = adoptPet(balanced, 'pet_dog', 'steady', 'Sunny').character;

  let balancedPeakStress = 0;
  for (let yr = 0; yr < 40; yr++) {
    const petId = livingPets(balanced)[0]?.id;
    if (petId) {
      balanced = playWithPet(balanced, petId).character;
    }
    if (balanced.partner) {
      balanced = executeSocialAction(
        balanced,
        {
          id: balanced.partner.id,
          name: `${balanced.partner.firstName} ${balanced.partner.lastName}`,
          role: balanced.partner.role,
          type: 'friend',
          relationship: balanced.partner.relationship,
          isAlive: true,
          age: balanced.partner.age,
        },
        'spend_time'
      ).character;
    }
    balanced = practiceHobby(balanced, 'music').character;
    balanced = performMindBodyAction(balanced, 'walk_jog').character;
    balanced = performMindBodyAction(balanced, 'meditate').character;
    balanced = ageUpCharacter(balanced);
    balancedPeakStress = Math.max(balancedPeakStress, balanced.stats.stress ?? 0);
  }
  assert(balanced.isAlive && balanced.age === 58, 'Balanced adult survives 40 years to Age 58');
  assert(
    balancedPeakStress < 65 && (balanced.stats.stress ?? 0) < 35,
    `Balanced adult stays out of High Stress (<65) and ends Calm (<35) across 40 years (peak: ${balancedPeakStress}, final: ${balanced.stats.stress})`
  );
  assert(
    balanced.stats.looks < 84,
    `Balanced adult shows natural mid-life Looks aging by Age 58 (looks: ${balanced.stats.looks})`
  );

  // Archetype A: Overloaded hustler accumulates High Stress / Burnout, suffers toll, and recovers
  let hustler = makeCharacter({
    age: 18,
    cash: 150000,
    occupation: 'Senior Executive',
    stats: { health: 86, happiness: 78, smarts: 80, looks: 84, karma: 70, stress: 15 },
    career: {
      currentJob: {
        jobId: 'exec',
        title: 'Senior Executive',
        companyName: 'Apex Holdings',
        field: 'business_finance',
        type: 'full_time',
        salary: 145000,
        yearsInJob: 1,
        performance: 85,
        hiredAge: 18,
        icon: '💼',
      },
      history: [],
      totalCareerEarnings: 0,
      rejectedJobIdsThisYear: [],
      yearActions: {
        workedHarder: false,
        slackedOff: false,
        askedForRaise: false,
        askedForPromotion: false,
        socializedWithCoworkers: false,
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

  // Push 5 years of Work Harder + high-pressure salary -> reaches High Stress / Burnout without multi-year 100 neglect
  let hustlerPeakStress = 0;
  for (let yr = 0; yr < 5; yr++) {
    if (hustler.career.currentJob && !isStressExhaustionLocked(hustler)) {
      hustler = performWorkHarder(hustler).character;
    }
    hustler = ageUpCharacter(hustler);
    hustlerPeakStress = Math.max(hustlerPeakStress, hustler.stats.stress ?? 0);
  }
  assert(
    hustlerPeakStress >= 65,
    `Overloaded hustler climbs into High Stress / Burnout (>=65, got ${hustlerPeakStress})`
  );
  assert(
    hustler.stats.happiness < balanced.stats.happiness &&
      hustler.stats.health < balanced.stats.health,
    'Overloaded hustler suffers lower Health & Happiness than Balanced adult'
  );

  // Recovery year: Therapy (-16) + Meditate (-6) + Walk/Jog (+3 Health, -4 Stress) + Tropical Vacation (-18)
  const stressBeforeRecovery = hustler.stats.stress ?? 0;
  hustler = setCharacterDiet(hustler, 'mediterranean').character;
  hustler = performMindBodyAction(hustler, 'therapy_session').character;
  hustler = performMindBodyAction(hustler, 'walk_jog').character;
  hustler = performMindBodyAction(hustler, 'meditate').character;
  hustler = takeVacation(hustler, 'tropical_resort', 'economy', 'solo').character;
  const recoveryDrop = stressBeforeRecovery - (hustler.stats.stress ?? 0);
  assert(
    recoveryDrop >= 30,
    `Intentional recovery tools drop Stress by >= 30 points (dropped ${recoveryDrop})`
  );

  // Continue through Age 58 with balanced habits & medical care after the burnout wakeup call
  for (let yr = 5; yr < 40; yr++) {
    if (openConditions(hustler).length > 0) {
      hustler = consultDoctor(hustler).character;
      for (const cond of openConditions(hustler)) {
        const treated = startTreatment(hustler, cond.id);
        if (treated.ok) {
          hustler = treated.character;
        } else {
          hustler = enrollCare(hustler, cond.id).character;
        }
      }
    }
    hustler = performMindBodyAction(hustler, 'walk_jog').character;
    hustler = performMindBodyAction(hustler, 'gym_workout').character;
    hustler = performMindBodyAction(hustler, 'meditate').character;
    if ((hustler.stats.stress ?? 0) >= 40) {
      hustler = performMindBodyAction(hustler, 'therapy_session').character;
    }
    hustler = ageUpCharacter(hustler);
  }
  assert(
    hustler.isAlive && hustler.age === 58,
    `Recovered hustler reaches Age 58 alive (alive=${hustler.isAlive}, age=${hustler.age}, cause=${hustler.causeOfDeath ?? 'none'}, health=${hustler.stats.health})`
  );
}

// 12. Everyday non-zero Stress progression (students, regular jobs, debt & tight cash)
{
  // Steady University Student with student loans climbs meaningfully above 0
  let uniStudent = makeCharacter({
    age: 18,
    cash: 2500,
    occupation: 'University Student',
    stats: { health: 80, happiness: 70, smarts: 80, looks: 70, karma: 75, stress: 10 },
    education: {
      ...createInitialEducation(),
      currentStage: 'university',
      schoolName: 'State University',
      grades: 75,
      diplomas: ['High School Diploma'],
      studentDebt: 15000,
      university: {
        universityName: 'State University',
        majorId: 'cs',
        majorName: 'Computer Science',
        degreeTitle: 'B.S. in Computer Science',
        year: 1,
        totalYears: 4,
        fundingType: 'student_loan',
        tuitionPerYear: 12000,
      },
    },
    housing: {
      arrangement: 'with_parents',
      moveOutDeadlineAge: 21,
      yearsUnhoused: 0,
      age18PromptShown: true,
      age19ReminderLogged: false,
      age20WarningShown: false,
      movedOutPromptShown: false,
      pendingNotice: null,
    },
  });
  for (let i = 0; i < 3; i++) {
    uniStudent = ageUpCharacter(uniStudent);
  }
  assert(
    (uniStudent.stats.stress ?? 0) >= 35,
    `Steady uni student with loans builds realistic Stress (got ${uniStudent.stats.stress})`
  );

  // Normal mid-tier working adult without stress management climbs into Strained (40+)
  let normalWorker = makeCharacter({
    age: 24,
    cash: 5000,
    occupation: 'Analyst',
    stats: { health: 80, happiness: 72, smarts: 75, looks: 72, karma: 75, stress: 10 },
    career: {
      currentJob: {
        jobId: 'analyst',
        title: 'Analyst',
        companyName: 'Civic Co',
        field: 'business_finance',
        type: 'full_time',
        salary: 70000,
        yearsInJob: 1,
        performance: 80,
        hiredAge: 23,
        icon: '💼',
      },
      history: [],
      totalCareerEarnings: 0,
      rejectedJobIdsThisYear: [],
      yearActions: {
        workedHarder: false,
        slackedOff: false,
        askedForRaise: false,
        askedForPromotion: false,
        socializedWithCoworkers: false,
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
  for (let i = 0; i < 5; i++) {
    normalWorker = ageUpCharacter(normalWorker);
  }
  assert(
    (normalWorker.stats.stress ?? 0) >= 40,
    `Mid-tier worker ignoring Stress enters Strained tier >=40 (got ${normalWorker.stats.stress})`
  );

  // Tight cash + unbacked debt drivers surface clearly in breakdown
  const squeezedChar = makeCharacter({
    age: 23,
    cash: 250,
    occupation: 'Unemployed',
    stats: { health: 75, happiness: 65, smarts: 70, looks: 70, karma: 70, stress: 25 },
    education: { ...createInitialEducation(), studentDebt: 20000 },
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
  const squeezedBreakdown = getStressBreakdown(squeezedChar);
  assert(
    squeezedBreakdown.drivers.some((d) => d.id === 'unbacked_debt') &&
      squeezedBreakdown.drivers.some((d) => d.id === 'financial_squeeze'),
    'Zero-income debt and low cash appear as Stress drivers in breakdown'
  );
}

// 13. Balanced 100-Stress Breaking Point, Exhaustion Lock, Tired Heart, Age-Up Fallout & Fair Fatal Heart Attack
{
  // 13a. Mid-year 100-Stress collapse (adult ER bill + Health/Happiness hit + Exhaustion Lock + idempotent per age)
  const preBreakAdult = makeCharacter({
    age: 26,
    cash: 2000,
    bankBalance: 5000,
    netWorth: 7000,
    stats: { health: 80, happiness: 70, smarts: 80, looks: 75, karma: 75, stress: 100 },
    stressExhaustionLocked: true,
  });
  const midBp = evaluateStressBreakingPoint(preBreakAdult, {
    trigger: 'mid_year',
    age: 26,
    rng: () => 0.9, // skips fatal/heart roll, ER bill = 500 + 630 = 1130
  });
  assert(
    midBp.triggered &&
      midBp.character.isAlive &&
      midBp.character.stats.health === 70 &&
      midBp.character.stats.happiness === 58 &&
      midBp.character.cash === 870 &&
      midBp.notice?.erBillPaid === 1130 &&
      midBp.character.stressExhaustionLocked === true &&
      midBp.character.lastStressBreakdownAge === 26 &&
      Boolean(midBp.character.pendingStressBreakdown) &&
      midBp.character.netWorth === calculatePlayerNetWorth(midBp.character),
    'Mid-year 100-Stress collapse deducts -10 Health, -12 Happiness, ER bill, locks strain actions, and preserves netWorth'
  );

  // Double-trigger at same age is prevented
  const midRepeat = evaluateStressBreakingPoint(midBp.character, {
    trigger: 'mid_year',
    age: 26,
    rng: () => 0.9,
  });
  assert(
    !midRepeat.triggered && midRepeat.character.cash === midBp.character.cash,
    'Mid-year Breaking Point does not double-charge ER bill in the same age'
  );

  // Minor (< 16) gets $0 ER bill
  const teenBreak = evaluateStressBreakingPoint(
    makeCharacter({
      age: 14,
      cash: 200,
      stats: { health: 80, happiness: 70, smarts: 75, looks: 70, karma: 75, stress: 100 },
    }),
    { trigger: 'mid_year', age: 14, rng: () => 0.9 }
  );
  assert(
    teenBreak.triggered && teenBreak.notice?.erBillPaid === 0 && teenBreak.character.cash === 200,
    'Minors (<16) pay $0 ER bill on 100-Stress collapse'
  );

  // Acknowledge clears pending modal payload cleanly
  const acked = acknowledgeStressBreakdown(midBp.character);
  assert(acked.pendingStressBreakdown === null, 'acknowledgeStressBreakdown clears pendingStressBreakdown');

  // 13b. Exhaustion Lock blocks high-strain actions across Stress 90..100, allows unwinding, lifts below 90
  const lockedBiz = foundBusiness(
    { ...acked, cash: 50000 },
    {
      templateId: 'biz_coffee_shop',
      customName: 'Overload Coffee',
      icon: '☕',
      fundingMethod: 'bootstrapped',
    }
  ).business;
  const lockedStudentWorker = {
    ...acked,
    cash: 50000,
    stats: { ...acked.stats, stress: 95 },
    stressExhaustionLocked: true,
    education: {
      ...createInitialEducation(),
      currentStage: 'university' as const,
      schoolName: 'State University',
      grades: 75,
    },
    career: {
      ...createInitialCareerState(),
      currentJob: {
        jobId: 'analyst',
        title: 'Analyst',
        companyName: 'Apex Corp',
        field: 'business_finance' as const,
        type: 'full_time' as const,
        salary: 70000,
        yearsInJob: 1,
        performance: 80,
        hiredAge: 25,
        icon: '💼',
      },
    },
    business: {
      ...lockedBiz,
      yearsInOperation: 3,
      locationsCount: 1,
      treasury: 100000,
    },
  };
  assert(isStressExhaustionLocked(lockedStudentWorker), 'Exhaustion Lock remains active at Stress 95');

  const blockedStudy = performStudyHarder(lockedStudentWorker);
  assert(
    blockedStudy.outcome.title === 'Burnout Lock' &&
      blockedStudy.outcome.message === STRESS_EXHAUSTION_LOCK_MESSAGE,
    'Exhaustion Lock blocks performStudyHarder at Stress 95'
  );
  const blockedWork = performWorkHarder(lockedStudentWorker);
  assert(
    !blockedWork.isSuccess && blockedWork.message === STRESS_EXHAUSTION_LOCK_MESSAGE,
    'Exhaustion Lock blocks performWorkHarder at Stress 95'
  );
  const blockedGym = performMindBodyAction(lockedStudentWorker, 'gym_workout');
  assert(
    !blockedGym.succeeded && blockedGym.summary === STRESS_EXHAUSTION_LOCK_MESSAGE,
    'Exhaustion Lock blocks gym_workout at Stress 95'
  );
  const blockedExpand = executeBusinessAction(
    lockedStudentWorker.business!,
    lockedStudentWorker,
    'open_branch'
  );
  assert(
    !blockedExpand.success && blockedExpand.message === STRESS_EXHAUSTION_LOCK_MESSAGE,
    'Exhaustion Lock blocks open_branch at Stress 95'
  );

  // Unwinding actions remain available and unlock Exhaustion Lock once Stress < 90
  const relaxedMeditate = performMindBodyAction(lockedStudentWorker, 'meditate');
  assert(
    relaxedMeditate.succeeded &&
      relaxedMeditate.character.stats.stress === 89 &&
      !relaxedMeditate.character.stressExhaustionLocked &&
      !isStressExhaustionLocked(relaxedMeditate.character),
    'Meditating drops Stress below 90 (95 -> 89) and clears Exhaustion Lock'
  );
  const unlockedWork = performWorkHarder(relaxedMeditate.character);
  assert(unlockedWork.isSuccess, 'performWorkHarder unlocks once Stress drops below 90');

  // 13c. Tired Heart acquisition respects 2-condition cap and avoids duplicates
  const healthyAdult = makeCharacter({
    age: 32,
    cash: 2000,
    stats: { health: 75, happiness: 70, smarts: 80, looks: 75, karma: 75, stress: 100 },
  });
  const heartTriggerBp = evaluateStressBreakingPoint(healthyAdult, {
    trigger: 'mid_year',
    age: 32,
    rng: () => 0.1, // triggers Tired Heart (< 0.35), non-fatal because healthy first collapse
  });
  assert(
    heartTriggerBp.character.isAlive &&
      heartTriggerBp.notice?.triggeredHeartCondition === true &&
      hasUntreatedHeartCondition(heartTriggerBp.character) &&
      openConditions(heartTriggerBp.character).some((c) => c.catalogId === 'heart'),
    'Healthy first 100-Stress collapse does not kill and can induce an undiagnosed Tired Heart condition'
  );
  const dupHeart = applyStressInducedHeartCondition(heartTriggerBp.character, 32);
  assert(!dupHeart.acquired, 'applyStressInducedHeartCondition never duplicates an open heart condition');

  // 13d. Age-Up at 100 Stress applies cross-module fallout (job firing/perf, grades, partner sync)
  const partnerNpc: PersonProfile = {
    id: 'partner-bp',
    firstName: 'Jordan',
    lastName: 'Reed',
    role: 'Spouse',
    age: 29,
    gender: 'female',
    relationship: 80,
    relationshipType: 'spouse',
    originStory: 'Met at university',
    stageMet: 'university',
  };
  const ageUpBpChar = makeCharacter({
    age: 30,
    cash: 2000,
    occupation: 'Junior Analyst',
    stats: { health: 75, happiness: 70, smarts: 80, looks: 75, karma: 75, stress: 100 },
    career: {
      ...createInitialCareerState(),
      currentJob: {
        jobId: 'jr_analyst',
        title: 'Junior Analyst',
        companyName: 'Civic Co',
        field: 'business_finance',
        type: 'full_time',
        salary: 55000,
        yearsInJob: 1,
        performance: 20, // -15 -> 5 < 15 => fired for burnout
        hiredAge: 29,
        icon: '💼',
      },
    },
    education: {
      ...createInitialEducation(),
      currentStage: 'university',
      grades: 76,
    },
    partner: partnerNpc,
    relationships: [partnerNpc],
  });
  const ageUpBp = evaluateStressBreakingPoint(ageUpBpChar, {
    trigger: 'age_up',
    age: 30,
    rng: () => 0.9,
  });
  assert(
    ageUpBp.triggered &&
      ageUpBp.character.career.currentJob === null &&
      ageUpBp.character.career.history[0]?.reasonForLeaving === 'fired' &&
      ageUpBp.character.occupation === 'Unemployed' &&
      ageUpBp.character.education.grades === 66 &&
      ageUpBp.character.partner?.relationship === 68 &&
      ageUpBp.character.relationships[0].relationship === 68 &&
      ageUpBp.character.consecutivePeakStressYears === 1,
    'Age-Up at 100 Stress applies job burnout firing, -10% student grades, and -12 synced partner relationship'
  );

  // 13e. Fair fatal stress-induced heart attack when ignored with untreated Tired Heart across repeated 100-Stress years
  const dangerousChronic = {
    ...heartTriggerBp.character,
    consecutivePeakStressYears: 1,
    stats: { ...heartTriggerBp.character.stats, health: 40, stress: 100 },
  };
  const fatalBp = evaluateStressBreakingPoint(dangerousChronic, {
    trigger: 'age_up',
    age: 33,
    rng: () => 0.05,
  });
  assert(
    fatalBp.triggered &&
      !fatalBp.character.isAlive &&
      fatalBp.character.causeOfDeath === STRESS_HEART_ATTACK_DEATH_CAUSE &&
      fatalBp.character.stats.health === 0 &&
      fatalBp.character.timeline.some((e) => e.title === 'Rest in Peace'),
    'Repeated 100-Stress collapse with untreated Tired Heart can trigger fatal Stress-induced heart attack'
  );

  // 13f. UI / queue priority checks for StressBreakdownModal Burnout Lock & resolvePostAgeUpModalStep
  const lockedModalHtml = renderToStaticMarkup(
    React.createElement(StressBreakdownModal, {
      character: lockedStudentWorker,
      isOpen: true,
      onClose: () => {},
    })
  );
  assert(
    lockedModalHtml.includes('Burnout Lock Active:'),
    'StressBreakdownModal SSR renders Burnout Lock Active callout when exhaustion-locked'
  );

  assert(
    resolvePostAgeUpModalStep({
      isDeathOpen: false,
      hasPrisonReleaseNotice: false,
      hasStressBreakdown: true,
      hasBabyNotice: true,
      hasSchoolNotice: true,
      isAdmissionsOpen: false,
      hasHousingNotice: true,
      hasFiscalReport: true,
      hasPendingEvent: true,
      isCourtBlocking: false,
    }) === 'stress_breakdown',
    'resolvePostAgeUpModalStep prioritizes stress_breakdown before baby, school, housing, fiscal, and event modals'
  );
}

console.log('stressAndBalance.test.ts passed');
