import type { CharacterProfile, ChildProfile, LifeEvent, SiblingProfile, StatEffects } from '../../../types/game'
import { progressAutonomousYear } from '../../autonomy/services/autonomousYearService'
import { migrateToCanonicalWorldState } from '../../autonomy/services/migrationService'
import {
  resolveCharacterOccupation,
  resolveOccupationForAge,
  type OccupationResolutionOptions,
} from '../../character/services/occupationService'
import { applyEffects } from '../../character/services/statService'
import { progressPropertiesForYear } from '../../assets/services/assetService'
import {
  evaluateHousingForYear,
  HOMELESSNESS_DEATH_CAUSE,
} from '../../assets/services/housingService'
import {
  settleFinanceInflowsForYear,
  settleFinanceOutflowsForYear,
} from '../../finance/services/financeProgressionService'
import { progressPetsForYear } from '../../pets/services/petService'
import { progressHealthcareForYear } from '../../healthcare/services/healthcareService'
import { progressActivitiesForYear } from '../../activities/services/activitiesService'
import {
  hasPendingCourtCase,
  isCurrentlyIncarcerated,
  isOnProbation,
} from '../../crime/services/crimeSelectors'
import {
  STRESS_BREAKDOWN_THRESHOLD,
  STRESS_CHILDHOOD_CUTOFF_AGE,
  STRESS_EXHAUSTION_UNLOCK_THRESHOLD,
  evaluateAnnualStressForYear,
  evaluateStressBreakingPoint,
  getCharacterStress,
} from '../../character/services/stressService'
import { progressCrimeForYear } from '../../crime/services/crimeYearService'
import { progressEducationForYear } from '../../education/services/educationService'
import { progressCareerForYear } from '../../career/services/careerService'
import { progressBusinessForYear } from '../../business/services/businessService'
import { reproductionService } from '../../romance/services/reproductionService'
import { cohortService } from '../../relationships/services/cohortService'
import { getSiblingOccupation } from '../../character/services/familyService'
import { MALE_NAMES, FEMALE_NAMES } from '../../character/data/names'
import type { ActiveBusinessProfile } from '../../business/types'
import { createId } from '../../../utils/id'
import { chance, pickRandom, randomInt } from '../../../utils/random'
import { EARLY_MILESTONES, getMilestoneForAge } from '../data/milestones'

/** Resolves the character's occupation label based on age, education stage, active job, business, and retirement state. */
export function getOccupationForAge(
  age: number,
  currentOccupation?: string,
  educationStage?: string,
  activeJobTitle?: string,
  activeBusinessName?: string,
  options?: OccupationResolutionOptions
): string {
  return resolveOccupationForAge(
    age,
    currentOccupation,
    educationStage,
    activeJobTitle,
    activeBusinessName,
    options
  );
}

/** Yearly natural health change based on age. */
function getAgeHealthDelta(age: number): number {
  if (age < 45) return randomInt(-1, 1);
  if (age < 65) return randomInt(-3, 0);
  if (age < 80) return randomInt(-6, -1);
  return randomInt(-12, -3);
}

/** Yearly natural looks drift starting in mid-life. */
function getAgeLooksDelta(age: number): number {
  if (age < 40) return randomInt(-1, 1);
  if (age < 60) return -1;
  return -2;
}

/** Checks if a character passes away of natural old age this year. */
function rollNaturalOldAgeDeath(age: number, health: number): boolean {
  if (age < 75) return false;
  const baseProbability = (age - 72) * 0.035;
  const lowHealthPenalty = health < 35 ? (35 - health) * 0.01 : 0;
  return chance(Math.min(0.85, baseProbability + lowHealthPenalty));
}

/**
 * Advances a character by one year:
 * - Ages up parents
 * - Applies milestone effects and natural stat drift
 * - Checks for mortality (health hitting 0 or natural old age)
 * - Logs the milestone (and obituary entry if deceased)
 */
export function ageUpCharacter(character: CharacterProfile): CharacterProfile {
  if (!character.isAlive) return character;

  const nextAge = character.age + 1;
  const nextYear = character.birthYear + nextAge;
  const milestoneEffects = EARLY_MILESTONES[nextAge]?.statEffects ?? {};
  const milestone = {
    ...getMilestoneForAge(nextAge),
    year: nextYear,
  };

  const yearlyChanges: StatEffects = {
    happiness: (milestoneEffects.happiness ?? 0) + randomInt(-2, 2),
    health: (milestoneEffects.health ?? 0) + getAgeHealthDelta(nextAge),
    smarts: milestoneEffects.smarts ?? 0,
    looks: (milestoneEffects.looks ?? 0) + getAgeLooksDelta(nextAge),
  };

  // Age up parents alongside player (only if still living)
  let fatherPassedAway = false;
  let motherPassedAway = false;
  let newFatherAge = character.parents.father.age;
  let newMotherAge = character.parents.mother.age;
  let fatherAlive = character.parents.father.isAlive;
  let motherAlive = character.parents.mother.isAlive;

  if (fatherAlive) {
    newFatherAge += 1;
    if (newFatherAge >= 75) {
      // Natural mortality chance begins at age 75 and scales with age
      const fatherDeathChance = Math.min(0.85, (newFatherAge - 72) * 0.04);
      if (chance(fatherDeathChance)) {
        fatherAlive = false;
        fatherPassedAway = true;
      }
    }
  }

  if (motherAlive) {
    newMotherAge += 1;
    if (newMotherAge >= 75) {
      // Natural mortality chance begins at age 75 and scales with age
      const motherDeathChance = Math.min(0.85, (newMotherAge - 72) * 0.04);
      if (chance(motherDeathChance)) {
        motherAlive = false;
        motherPassedAway = true;
      }
    }
  }

  const updatedParents = {
    ...character.parents,
    father: {
      ...character.parents.father,
      age: newFatherAge,
      isAlive: fatherAlive,
    },
    mother: {
      ...character.parents.mother,
      age: newMotherAge,
      isAlive: motherAlive,
    },
  };

  const familyDeathEvents: LifeEvent[] = [];
  let griefHappinessDelta = 0;

  if (fatherPassedAway) {
    familyDeathEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Family Loss',
      message: `Your father, ${character.parents.father.firstName} ${character.parents.father.lastName}, passed away peacefully of old age at age ${newFatherAge}. You attended the memorial service to honor his memory.`,
      category: 'misfortune',
      icon: '🕊️',
    });
    griefHappinessDelta -= 25;
  }

  if (motherPassedAway) {
    familyDeathEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Family Loss',
      message: `Your mother, ${character.parents.mother.firstName} ${character.parents.mother.lastName}, passed away peacefully of old age at age ${newMotherAge}. You gathered with family to celebrate her life.`,
      category: 'misfortune',
      icon: '🕊️',
    });
    griefHappinessDelta -= 25;
  }

  // Age up active partner alongside player and collect spouse salary contribution
  let spouseCashContribution = 0;
  let updatedPartner = character.partner ? { ...character.partner } : null;

  if (!updatedPartner) {
    const candidatePartner = (character.relationships || []).find(
      (r) =>
        r.romanticStage === 'dating' ||
        r.romanticStage === 'engaged' ||
        r.romanticStage === 'married' ||
        r.relationshipType === 'dating' ||
        r.relationshipType === 'partner' ||
        r.relationshipType === 'spouse' ||
        ['Girlfriend', 'Boyfriend', 'Fiancé', 'Fiancée', 'Wife', 'Husband', 'Partner'].includes(r.role)
    );
    if (candidatePartner) {
      updatedPartner = { ...candidatePartner };
    }
  }

  if (updatedPartner) {
    const nextPartnerAge = updatedPartner.age + 1;
    const yearsTogether = (updatedPartner.partnerStats?.yearsTogether ?? 0) + 1;
    const isMarried = updatedPartner.romanticStage === 'married';

    if (isMarried) {
      const spouseSalary = updatedPartner.partnerStats?.annualIncome ?? 42000;
      spouseCashContribution = Math.floor(spouseSalary * 0.2); // 20% household contribution
    }

    // Subtle annual relationship decay if neglected (0 interactions this year)
    const actionsDoneWithPartner = (character.yearlySocialActions?.[updatedPartner.id] || []).length;
    let relDecay = 0;
    let romanceDecay = 0;
    if (actionsDoneWithPartner === 0) {
      relDecay = 3;
      romanceDecay = 3;
    }

    updatedPartner = {
      ...updatedPartner,
      age: nextPartnerAge,
      relationship: Math.max(10, updatedPartner.relationship - relDecay),
      romanceMeter: Math.max(0, (updatedPartner.romanceMeter ?? 0) - romanceDecay),
      partnerStats: {
        ...(updatedPartner.partnerStats || {
          craziness: 30,
          generosity: 50,
          looks: 60,
          smarts: 60,
          fertility: 50,
        }),
        yearsTogether,
      },
    };
  }

  // Age up friends, partners, and coworkers alongside player, and track neglect
  let agedRelationships = cohortService.ageContacts(character.relationships || [], character.age);
  if (updatedPartner) {
    let partnerFound = false;
    agedRelationships = agedRelationships.map((rel) => {
      if (rel.id === updatedPartner?.id) {
        partnerFound = true;
        return updatedPartner;
      }
      return rel;
    });
    if (!partnerFound) {
      agedRelationships.unshift(updatedPartner);
    }
  }

  // Pregnancy resolution (Childbirth upon age up)
  const babyChildBirthEvents: LifeEvent[] = [];
  let updatedChildren: ChildProfile[] = (character.children || []).map((child) => {
    const nextChildAge = child.age + 1;
    let occupation = child.occupation;
    let collegeTuitionStatus = child.collegeTuitionStatus;
    if (nextChildAge <= 1) occupation = 'Infant';
    else if (nextChildAge <= 4) occupation = 'Toddler';
    else if (nextChildAge <= 10) occupation = 'Elementary Student';
    else if (nextChildAge <= 13) occupation = 'Middle School Student';
    else if (nextChildAge <= 17) occupation = 'High School Student';
    else if (nextChildAge === 18 && occupation === 'High School Student') {
      if (child.smarts >= 35) {
        occupation = 'University Student';
        collegeTuitionStatus = 'requested';
      } else {
        occupation = 'Employed';
        collegeTuitionStatus = collegeTuitionStatus ?? 'unrequested';
      }
    } else if (nextChildAge >= 22 && occupation === 'University Student') {
      occupation = collegeTuitionStatus === 'paid' ? 'College Graduate' : 'Employed';
    } else if (nextChildAge >= 23 && occupation === 'College Graduate') {
      occupation = 'Employed';
    } else if (occupation === 'High School Student') {
      occupation = 'Employed';
    }

    return {
      ...child,
      age: nextChildAge,
      occupation,
      ...(collegeTuitionStatus !== undefined ? { collegeTuitionStatus } : {}),
    };
  });

  let childBirthHappinessDelta = 0;
  let isPregnantResolved = false;
  let newbornToAnnounce: ChildProfile | undefined = undefined;

  const partnerIsPregnant = !!updatedPartner?.partnerStats?.isPregnant;
  if (character.isPregnant || partnerIsPregnant) {
    const newborn = reproductionService.generateBaby(character, updatedPartner || undefined);
    updatedChildren = [...updatedChildren, newborn];
    childBirthHappinessDelta += 25;
    isPregnantResolved = true;
    newbornToAnnounce = newborn;

    if (updatedPartner?.partnerStats?.isPregnant) {
      updatedPartner = {
        ...updatedPartner,
        partnerStats: {
          ...updatedPartner.partnerStats,
          isPregnant: false,
        },
      };
    }

    babyChildBirthEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Baby Born! 👶',
      message: `You welcomed a beautiful newborn ${newborn.gender === 'female' ? 'daughter' : 'son'}, ${newborn.firstName} ${newborn.lastName}, into the world! Welcome to parenthood! 🍼✨`,
      category: 'milestone',
      icon: '👶',
    });
  }

  // Age up siblings alongside player
  let updatedSiblings = (character.siblings || []).map((sib) => {
    const nextSibAge = sib.age + 1;
    return {
      ...sib,
      age: nextSibAge,
      occupation: getSiblingOccupation(nextSibAge, sib.occupation),
    };
  });

  // Early-childhood dynamic baby sibling birth chance (Option A)
  const babySiblingEvents: LifeEvent[] = [];
  let babyHappinessDelta = 0;
  if (
    nextAge >= 1 &&
    nextAge <= 10 &&
    fatherAlive &&
    motherAlive &&
    newMotherAge <= 42 &&
    updatedSiblings.length < 4 &&
    chance(0.09)
  ) {
    const isBabyBrother = Math.random() < 0.5;
    const babyRole = isBabyBrother ? 'brother' : 'sister';
    const babyName = isBabyBrother ? pickRandom(MALE_NAMES) : pickRandom(FEMALE_NAMES);
    const newBabySibling: SiblingProfile = {
      id: createId(),
      role: babyRole,
      firstName: babyName,
      lastName: character.lastName,
      age: 0,
      gender: isBabyBrother ? 'male' : 'female',
      relationship: randomInt(85, 98),
      occupation: 'Infant',
      isAlive: true,
      birthOrder: 'younger',
    };
    updatedSiblings = [...updatedSiblings, newBabySibling];
    babyHappinessDelta += 5;
    babySiblingEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'New Baby Sibling!',
      message: `Your mother gave birth to a healthy baby ${babyRole}, ${babyName} ${character.lastName}! You are officially an older sibling.`,
      category: 'milestone',
      icon: '🍼',
    });
  }

  const incarceratedAtStart = isCurrentlyIncarcerated(character);

  // Progress schooling (suppressed while incarcerated)
  const eduProgress = incarceratedAtStart
    ? {
        education: {
          ...character.education,
          yearActions: {
            studiedHard: false,
            studyHarderCount: 0,
            slackedOff: false,
            askedForTutor: false,
          },
          activities: [],
        },
        events: [] as LifeEvent[],
        statEffects: {} as StatEffects,
      }
    : progressEducationForYear(character, nextAge);
  const eduEffects = eduProgress.statEffects ?? {};

  // Progress active career & annual salary payout (civilian salary suppressed while incarcerated)
  const careerProgress = incarceratedAtStart
    ? {
        career: {
          ...character.career,
          rejectedJobIdsThisYear: [],
          yearActions: {
            workedHarder: false,
            slackedOff: false,
            askedForRaise: false,
            askedForPromotion: false,
            socializedWithCoworkers: false,
          },
        },
        events: [] as LifeEvent[],
        netPayEarned: 0,
        studentLoanPaid: 0,
        remainingStudentDebt: character.education.studentDebt || 0,
        statEffects: {} as StatEffects,
      }
    : progressCareerForYear(
        { ...character, education: eduProgress.education },
        nextAge
      );

  // Progress active business & corporate financials (if player owns a company)
  let businessEvents: LifeEvent[] = [];
  let businessPayout = 0;
  let updatedBusiness: ActiveBusinessProfile | null = character.business ?? null;

  if (character.business) {
    const bizProgress = progressBusinessForYear(
      character.business,
      character,
      nextAge
    );
    updatedBusiness = bizProgress.business;
    businessPayout = bizProgress.netPayoutToPlayer;
    businessEvents = bizProgress.events;
  }

  // Stage Cohort Management & Drifting Apart
  const cohortEvents: LifeEvent[] = [];

  const existingClassmates = agedRelationships.filter(
    (r) => r.cohortType === 'classmate' || r.role.toLowerCase().includes('classmate')
  );

  const isElementaryEntry =
    (nextAge === 5 || nextAge === 6) && existingClassmates.length === 0;
  const isMiddleSchoolEntry = nextAge === 11;
  const isHighSchoolEntry = nextAge === 14;
  const isUniversityEntry =
    nextAge >= 18 &&
    eduProgress.education.currentStage === 'university' &&
    agedRelationships.filter((r) => r.stageMet === 'university').length === 0;
  const isPeriodicDriftCheck =
    !isMiddleSchoolEntry && !isHighSchoolEntry && nextAge > 6 && nextAge % 3 === 0;

  if (isElementaryEntry) {
    const classmates = cohortService.generateStageCohort(character, 'elementary', 6);
    agedRelationships = [...agedRelationships, ...classmates];
    cohortEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Elementary School Classmates! 🎒',
      message: `You started school and joined a homeroom class with ${classmates.slice(0, 3).map((c) => c.firstName).join(', ')}, and others!`,
      category: 'relationship',
      icon: '🎒',
    });
  } else if (isMiddleSchoolEntry) {
    const driftResult = cohortService.evaluateDriftingApart(
      { ...character, relationships: agedRelationships, partner: updatedPartner },
      true
    );
    agedRelationships = driftResult.updatedRelationships;
    cohortEvents.push(...driftResult.departedEvents);

    const newClassmates = cohortService.generateStageCohort(character, 'middle_school', 4);
    agedRelationships = [...agedRelationships, ...newClassmates];
    cohortEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'New Middle School Classmates! 🏫',
      message: `You started middle school and were introduced to new classmates including ${newClassmates.slice(0, 2).map((c) => c.firstName).join(' and ')}!`,
      category: 'relationship',
      icon: '🏫',
    });
  } else if (isHighSchoolEntry) {
    const driftResult = cohortService.evaluateDriftingApart(
      { ...character, relationships: agedRelationships, partner: updatedPartner },
      true
    );
    agedRelationships = driftResult.updatedRelationships;
    cohortEvents.push(...driftResult.departedEvents);

    const newClassmates = cohortService.generateStageCohort(character, 'high_school', 4);
    agedRelationships = [...agedRelationships, ...newClassmates];
    cohortEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'High School Peers! 🎓',
      message: `You entered high school! You were assigned homeroom with new peers including ${newClassmates.slice(0, 2).map((c) => c.firstName).join(' and ')}!`,
      category: 'relationship',
      icon: '🎓',
    });
  } else if (isUniversityEntry) {
    const uniPeers = cohortService.generateStageCohort(character, 'university', 4);
    agedRelationships = [...agedRelationships, ...uniPeers];
    cohortEvents.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Campus Life & Roommates! 🏛️',
      message: `You arrived on campus and met fellow students, including your dorm roommate ${uniPeers[0].firstName} ${uniPeers[0].lastName}!`,
      category: 'relationship',
      icon: '🏛️',
    });
  } else if (isPeriodicDriftCheck) {
    const driftResult = cohortService.evaluateDriftingApart(
      { ...character, relationships: agedRelationships, partner: updatedPartner },
      false
    );
    agedRelationships = driftResult.updatedRelationships;
    cohortEvents.push(...driftResult.departedEvents);
  }

  const financeInflows = settleFinanceInflowsForYear(character, nextAge);
  const incomingCash =
    (careerProgress.netPayEarned || 0) +
    businessPayout +
    spouseCashContribution +
    financeInflows.passiveCashInflow;
  const propertyYear = progressPropertiesForYear(character, incomingCash);
  const totalIncomingCash = incomingCash + (propertyYear.rentalIncomeEarned ?? 0);
  const cashOnHand = Number.isFinite(character.cash) ? Math.max(0, character.cash) : 0;
  const incomingPool = Number.isFinite(totalIncomingCash) ? Math.max(0, totalIncomingCash) : 0;
  const financeOutflowSpendable = Math.max(0, cashOnHand + incomingPool - propertyYear.cashSpent);
  const characterForFinanceOutflows =
    financeInflows.finance !== undefined
      ? { ...character, finance: financeInflows.finance }
      : character;
  const financeOutflows = settleFinanceOutflowsForYear(
    characterForFinanceOutflows,
    nextAge,
    financeOutflowSpendable,
    { isIncarceratedForYear: incarceratedAtStart }
  );
  const petSpendable = Math.max(0, financeOutflowSpendable - financeOutflows.cashSpent);
  const petYear = progressPetsForYear(character, petSpendable);
  const characterForHousing =
    financeOutflows.finance !== undefined
      ? { ...character, finance: financeOutflows.finance }
      : character;
  const housingYear = evaluateHousingForYear(characterForHousing, nextAge, {
    isIncarceratedForYear: incarceratedAtStart,
  });
  const activeConditionCount = Array.isArray(character.healthcare?.conditions)
    ? character.healthcare.conditions.filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          ((c as { status?: string }).status === 'undiagnosed' ||
            (c as { status?: string }).status === 'known')
      ).length
    : 0;
  const petCount = petYear.animals.filter(
    (animal) =>
      animal &&
      typeof animal === 'object' &&
      (animal as { status?: string }).status === 'living'
  ).length;
  const practicedHobbyThisYear = Array.isArray(character.lifestyle?.hobbies)
    ? character.lifestyle.hobbies.some(
        (h) =>
          h &&
          typeof h === 'object' &&
          (h as { lastActionAge?: number | null }).lastActionAge === character.age
      )
    : false;
  const stressYear = evaluateAnnualStressForYear(character, {
    nextAge,
    isIncarceratedForYear: incarceratedAtStart,
    isUnhoused: housingYear.housing.arrangement === 'unhoused',
    educationStage: eduProgress.education.currentStage,
    hasAcademicProbation: (eduProgress.education.academicProbationYears ?? 0) > 0,
    hasActiveJob: Boolean(careerProgress.career.currentJob),
    jobSalary: careerProgress.career.currentJob?.salary ?? 0,
    jobPerformance: careerProgress.career.currentJob?.performance ?? 100,
    isRetired:
      character.occupation === 'Retired' ||
      character.occupation === 'Retired Entrepreneur' ||
      (!careerProgress.career.currentJob &&
        careerProgress.career.history.some((h) => h.reasonForLeaving === 'retired')),
    business: updatedBusiness,
    missedLoanPaymentThisYear:
      (financeOutflows.finance?.creditMissedPayments ?? 0) >
      (character.finance?.creditMissedPayments ?? 0),
    parentDiedThisYear: fatherPassedAway || motherPassedAway,
    activeConditionCount,
    activeAddictionCount: character.activities?.addictions?.length ?? 0,
    hasPendingCourt: hasPendingCourtCase(character),
    isOnProbation: isOnProbation(character),
    hasClosePartner: Boolean(updatedPartner && updatedPartner.relationship >= 70),
    youngChildrenCount: updatedChildren.filter((c) => c.isAlive && c.age < 12).length,
    petCount,
    practicedHobbyThisYear,
  });
  const healthcareSpendable = Math.max(
    0,
    financeOutflowSpendable - financeOutflows.cashSpent - petYear.cashSpent
  );
  const externalHealthDelta =
    (yearlyChanges.health ?? 0) +
    (eduEffects.health ?? 0) +
    housingYear.healthDelta +
    stressYear.healthDelta;
  const healthcareYear = progressHealthcareForYear(
    character,
    healthcareSpendable,
    externalHealthDelta
  );
  const activitiesSpendable = Math.max(
    0,
    financeOutflowSpendable -
      financeOutflows.cashSpent -
      petYear.cashSpent -
      healthcareYear.cashSpent
  );
  const activitiesYear = progressActivitiesForYear(
    character,
    nextAge,
    activitiesSpendable,
    { isIncarceratedForYear: incarceratedAtStart }
  );
  const postExpenseSpendableCash = Math.max(
    0,
    activitiesSpendable - activitiesYear.cashSpent
  );
  const crimeYear = progressCrimeForYear(character, nextAge, {
    incomingCash: incomingPool,
    postExpenseSpendableCash,
  });

  const closeFriendCount = agedRelationships.filter((r) => r.relationship >= 60).length;
  const happinessEquilibriumDrift =
    nextAge >= 22 &&
    !incarceratedAtStart &&
    character.stats.happiness >= 85 &&
    (stressYear.nextStress >= 35 || (!updatedPartner && closeFriendCount < 2))
      ? -2
      : 0;

  const totalAnnualStressDelta =
    stressYear.stressDelta +
    (activitiesYear.stressDelta ?? 0) +
    (eduEffects.stress ?? 0);

  const combinedChanges: StatEffects = {
    happiness:
      (yearlyChanges.happiness ?? 0) +
      (eduEffects.happiness ?? 0) +
      (careerProgress.statEffects?.happiness ?? 0) +
      griefHappinessDelta +
      babyHappinessDelta +
      childBirthHappinessDelta +
      petYear.happinessDelta +
      housingYear.happinessDelta +
      financeOutflows.happinessDelta +
      stressYear.happinessDelta +
      happinessEquilibriumDrift +
      healthcareYear.happinessDelta +
      activitiesYear.happinessDelta +
      crimeYear.happinessDelta,
    health:
      (yearlyChanges.health ?? 0) +
      (eduEffects.health ?? 0) +
      housingYear.healthDelta +
      stressYear.healthDelta +
      healthcareYear.healthDelta +
      activitiesYear.healthDelta,
    smarts: (yearlyChanges.smarts ?? 0) + (eduEffects.smarts ?? 0),
    looks:
      (yearlyChanges.looks ?? 0) +
      (eduEffects.looks ?? 0) +
      stressYear.looksDelta +
      activitiesYear.looksDelta,
    ...(totalAnnualStressDelta !== 0 ? { stress: totalAnnualStressDelta } : {}),
    ...(stressYear.jobPerformanceDelta !== 0 && careerProgress.career.currentJob
      ? { jobPerformance: stressYear.jobPerformanceDelta }
      : {}),
    ...(stressYear.gradesDelta !== 0 && eduProgress.education.currentStage !== 'none'
      ? { grades: stressYear.gradesDelta }
      : {}),
    ...(activitiesYear.karmaDelta !== 0 || yearlyChanges.karma !== undefined
      ? { karma: (yearlyChanges.karma ?? 0) + activitiesYear.karmaDelta }
      : {}),
    parents: eduEffects.parents,
    cash:
      totalIncomingCash -
      propertyYear.cashSpent -
      financeOutflows.cashSpent -
      petYear.cashSpent -
      healthcareYear.cashSpent -
      activitiesYear.cashSpent -
      crimeYear.cashSpent,
  };

  const stillIncarceratedAfterAgeUp =
    crimeYear.crime?.prison !== null && (crimeYear.crime?.prison?.yearsRemaining ?? 0) > 0;
  const occupationBaseline = crimeYear.releasedFromPrison
    ? 'Unemployed'
    : character.occupation;

  const healthWithoutHeart = Math.round(
    character.stats.health +
      externalHealthDelta +
      activitiesYear.healthDelta +
      (healthcareYear.healthDelta - healthcareYear.heartHealthDelta)
  );
  const healthWithHeart = healthWithoutHeart + healthcareYear.heartHealthDelta;
  const heartDecisive =
    healthcareYear.heartHealthDelta < 0 &&
    healthWithoutHeart > 0 &&
    healthWithHeart <= 0;

  const { character: aged } = applyEffects(
    {
      ...character,
      age: nextAge,
      occupation: stillIncarceratedAfterAgeUp
        ? 'Incarcerated'
        : resolveCharacterOccupation(character, {
            age: nextAge,
            currentOccupationBaseline: occupationBaseline,
            educationStage: eduProgress.education.currentStage,
            professionalSchool: eduProgress.education.professionalSchool,
            activeJobTitle: careerProgress.career.currentJob?.title,
            business: updatedBusiness,
            prisonContext: crimeYear.releasedFromPrison ? character.crime?.prison ?? null : null,
          }),
      parents: updatedParents,
      siblings: updatedSiblings,
      relationships: agedRelationships,
      partner: updatedPartner,
      children: updatedChildren,
      isPregnant: isPregnantResolved ? false : character.isPregnant,
      newbornAnnouncement: newbornToAnnounce,
      yearlySocialActions: {},
      education: {
        ...eduProgress.education,
        studentDebt: careerProgress.remainingStudentDebt,
      },
      career: careerProgress.career,
      business: updatedBusiness,
      ...(healthcareYear.healthcare !== undefined
        ? { healthcare: healthcareYear.healthcare }
        : character.healthcare
        ? { healthcare: character.healthcare }
        : {}),
      ...(crimeYear.crime !== undefined
        ? { crime: crimeYear.crime }
        : character.crime
        ? { crime: character.crime }
        : {}),
      ...(character.assets ? { assets: { properties: propertyYear.properties } } : {}),
      bankBalance:
        (Number.isFinite(character.bankBalance) ? character.bankBalance : 0) +
        financeInflows.savingsInterestAdded,
      ...(financeOutflows.finance !== undefined
        ? { finance: financeOutflows.finance }
        : character.finance
        ? { finance: character.finance }
        : {}),
      housing: housingYear.housing,
      ...(activitiesYear.activities !== undefined
        ? { activities: activitiesYear.activities }
        : character.activities
        ? { activities: character.activities }
        : {}),
      ...(Array.isArray(character.pets?.animals) ? { pets: { animals: petYear.animals } } : {}),
      timeline: [
        ...character.timeline,
        milestone,
        ...babySiblingEvents,
        ...babyChildBirthEvents,
        ...familyDeathEvents,
        ...eduProgress.events,
        ...careerProgress.events,
        ...businessEvents,
        ...cohortEvents,
        ...petYear.events,
        ...(propertyYear.events ?? []),
        ...financeInflows.events,
        ...financeOutflows.events,
        ...housingYear.events,
        ...stressYear.events,
        ...healthcareYear.events,
        ...activitiesYear.events,
        ...crimeYear.events,
      ],
    },
    combinedChanges
  );

  // Evaluate 100-Stress Breaking Point after annual stat changes when still alive
  let resolvedAged = aged;
  if (
    resolvedAged.isAlive &&
    nextAge >= STRESS_CHILDHOOD_CUTOFF_AGE &&
    getCharacterStress(resolvedAged) >= STRESS_BREAKDOWN_THRESHOLD
  ) {
    const breakingPoint = evaluateStressBreakingPoint(resolvedAged, {
      trigger: 'age_up',
      age: nextAge,
    });
    resolvedAged = breakingPoint.character;
    if (!resolvedAged.isAlive) {
      return finishAgeUp(character, resolvedAged);
    }
  } else if (resolvedAged.isAlive) {
    const recoveredStress = getCharacterStress(resolvedAged);
    resolvedAged = {
      ...resolvedAged,
      consecutivePeakStressYears: 0,
      pendingStressBreakdown: null,
      ...(recoveredStress < STRESS_EXHAUSTION_UNLOCK_THRESHOLD &&
      resolvedAged.stressExhaustionLocked
        ? { stressExhaustionLocked: false }
        : {}),
    };
  }

  // Check if the character died from 0 health or natural old age
  const diedOfOldAge = resolvedAged.isAlive && rollNaturalOldAgeDeath(nextAge, resolvedAged.stats.health);
  if (!resolvedAged.isAlive || diedOfOldAge) {
    const nonHousingHealthDelta =
      (yearlyChanges.health ?? 0) +
      (eduEffects.health ?? 0) +
      stressYear.healthDelta +
      healthcareYear.healthDelta +
      activitiesYear.healthDelta;
    const survivedWithoutHousingLoss =
      Math.round(character.stats.health + nonHousingHealthDelta) > 0;
    const homelessnessDecisiveDeath =
      !resolvedAged.isAlive &&
      !diedOfOldAge &&
      !heartDecisive &&
      housingYear.healthDelta < 0 &&
      survivedWithoutHousingLoss;

    const cause = diedOfOldAge
      ? 'Passed away peacefully in sleep of old age'
      : heartDecisive
        ? 'A tired heart'
        : homelessnessDecisiveDeath
          ? HOMELESSNESS_DEATH_CAUSE
          : resolvedAged.causeOfDeath || 'Succumbed to poor health';

    const deathEvent: LifeEvent = {
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Rest in Peace',
      message: `You died at age ${nextAge}. Cause of death: ${cause}.`,
      category: 'misfortune',
      icon: '🪦',
    };

    return finishAgeUp(character, {
      ...resolvedAged,
      isAlive: false,
      causeOfDeath: cause,
      stats: { ...resolvedAged.stats, health: 0 },
      pendingStressBreakdown: null,
      timeline: [...resolvedAged.timeline, deathEvent],
    });
  }

  return finishAgeUp(character, resolvedAged);
}

/**
 * Stores the NPC year on the finished player profile.
 * Migration uses the incoming character, so the baseline year is the year already represented
 * by the world. The autonomous call then advances exactly one year.
 * A thrown pipeline discards this result and leaves the caller on the pre-turn character.
 */
function finishAgeUp(source: CharacterProfile, aged: CharacterProfile): CharacterProfile {
  const migrated = migrateToCanonicalWorldState(source);
  const baseline = migrated.worldState;
  if (!baseline) return aged;
  const worldState = progressAutonomousYear(baseline, source.birthYear + source.age + 1, source.id);
  return { ...aged, worldState };
}
