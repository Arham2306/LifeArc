import type {
  CharacterProfile,
  LifeEvent,
  StatEffects,
  StressBreakdownNotice,
} from '../../../types/game';
import { createId } from '../../../utils/id';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import type { ActiveBusinessProfile } from '../../business/types';
import type { CareerHistoryEntry } from '../../career/types';
import {
  calculatePersonalLiabilitiesForUnderwriting,
  estimateAnnualUnderwritingIncome,
  getTotalLegalDebt,
  hasPendingCourtCase,
  isCurrentlyIncarcerated,
  isOnProbation,
} from '../../crime/services/crimeSelectors';
import type { SchoolStage } from '../../education/types';
import {
  applyStressInducedHeartCondition,
  hasUntreatedHeartCondition,
} from '../../healthcare/services/healthcareService';

export type StressTierId = 'calm' | 'strained' | 'high' | 'burnout';

export interface StressTierMeta {
  id: StressTierId;
  label: string;
  badgeVariant: 'emerald' | 'amber' | 'rose';
  strokeColor: string;
  summary: string;
}

export interface StressDriverItem {
  id: string;
  label: string;
  delta: number;
  category: 'pressure' | 'relief';
}

export interface StressYearContext {
  nextAge: number;
  isIncarceratedForYear: boolean;
  isUnhoused: boolean;
  educationStage: SchoolStage;
  hasAcademicProbation: boolean;
  hasActiveJob: boolean;
  jobSalary: number;
  jobPerformance: number;
  isRetired: boolean;
  business: ActiveBusinessProfile | null;
  missedLoanPaymentThisYear: boolean;
  parentDiedThisYear: boolean;
  activeConditionCount: number;
  activeAddictionCount: number;
  hasPendingCourt: boolean;
  isOnProbation: boolean;
  hasClosePartner: boolean;
  youngChildrenCount: number;
  petCount: number;
  practicedHobbyThisYear: boolean;
}

export interface StressYearResult {
  previousStress: number;
  nextStress: number;
  stressDelta: number;
  tier: StressTierId;
  drivers: StressDriverItem[];
  healthDelta: number;
  happinessDelta: number;
  looksDelta: number;
  jobPerformanceDelta: number;
  gradesDelta: number;
  events: LifeEvent[];
}

export const STRESS_CHILDHOOD_CAP = 30;
export const STRESS_CHILDHOOD_CUTOFF_AGE = 12;
export const STRESS_BREAKDOWN_THRESHOLD = 100;
export const STRESS_EXHAUSTION_UNLOCK_THRESHOLD = 90;
export const STRESS_HEART_ATTACK_DEATH_CAUSE = 'Stress-induced heart attack';
export const STRESS_EXHAUSTION_LOCK_MESSAGE =
  'You are completely burned out (Stress 90+). Unwind with rest, meditation, hobbies, or therapy before taking on heavy strain.';

const HIGHER_ED_STAGES: ReadonlySet<SchoolStage> = new Set([
  'university',
  'professional_school',
]);

const SCHOOL_STAGES: ReadonlySet<SchoolStage> = new Set([
  'elementary',
  'middle_school',
  'high_school',
  'university',
  'professional_school',
]);

function clampStress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Normalizes `character.stats.stress` (0..100), returning 0 when omitted on legacy saves.
 */
export function getCharacterStress(
  character: Pick<CharacterProfile, 'stats'>,
): number {
  return clampStress(character.stats?.stress ?? 0);
}

export function getStressTier(stress: number): StressTierId {
  const s = clampStress(stress);
  if (s < 35) return 'calm';
  if (s < 65) return 'strained';
  if (s < 85) return 'high';
  return 'burnout';
}

export function getStressTierMeta(stress: number): StressTierMeta {
  const tier = getStressTier(stress);
  if (tier === 'calm') {
    return {
      id: 'calm',
      label: 'Calm',
      badgeVariant: 'emerald',
      strokeColor: '#15803d',
      summary: 'Balanced headspace — zero annual stress penalties.',
    };
  }
  if (tier === 'strained') {
    return {
      id: 'strained',
      label: 'Strained',
      badgeVariant: 'amber',
      strokeColor: '#ca8a04',
      summary: 'Noticeable pressure (-2 Happiness/yr). Prioritize rest or hobbies.',
    };
  }
  if (tier === 'high') {
    return {
      id: 'high',
      label: 'High Stress',
      badgeVariant: 'amber',
      strokeColor: '#ea580c',
      summary:
        'Taking a toll (-4 Health, -6 Happiness, -2 Looks, -5% Performance/yr).',
    };
  }
  return {
    id: 'burnout',
    label: 'Burnout',
    badgeVariant: 'rose',
    strokeColor: '#be123c',
    summary:
      'Severe overload (-8 Health, -12 Happiness, -4 Looks, -10% Performance/yr). Step back or seek therapy.',
  };
}

/**
 * Computes itemized yearly pressure drivers and relief buffers from character & year context.
 */
export function computeStressDrivers(
  character: CharacterProfile,
  context: StressYearContext,
): StressDriverItem[] {
  const drivers: StressDriverItem[] = [
    {
      id: 'baseline_recovery',
      label: 'Baseline Rest & Recovery',
      delta: -2,
      category: 'relief',
    },
  ];

  // Education workload & academic standing (suspended while incarcerated)
  const isEnrolled = SCHOOL_STAGES.has(context.educationStage);
  const isHigherEd = HIGHER_ED_STAGES.has(context.educationStage);
  if (isEnrolled && !context.isIncarceratedForYear) {
    const courseworkDelta = isHigherEd
      ? 8
      : context.educationStage === 'high_school'
        ? 5
        : context.educationStage === 'middle_school'
          ? 2
          : 0;
    if (courseworkDelta > 0) {
      drivers.push({
        id: 'school_coursework',
        label: isHigherEd
          ? 'University / Grad Coursework'
          : context.educationStage === 'high_school'
            ? 'High School Coursework'
            : 'Middle School Coursework',
        delta: courseworkDelta,
        category: 'pressure',
      });
    }

    if (context.hasAcademicProbation) {
      drivers.push({
        id: 'academic_probation',
        label: 'Academic Probation',
        delta: 10,
        category: 'pressure',
      });
    }

    if (isHigherEd && context.hasActiveJob) {
      drivers.push({
        id: 'working_student',
        label: 'Working While in Higher Ed',
        delta: 6,
        category: 'pressure',
      });
    }
  }

  // Career, unemployment & business workload (suspended while incarcerated)
  if (context.hasActiveJob && !context.isIncarceratedForYear) {
    const jobStress =
      context.jobSalary >= 120000 ? 13 : context.jobSalary >= 50000 ? 9 : 6;
    drivers.push({
      id: 'active_job',
      label: context.jobSalary >= 120000 ? 'Executive / High-Pressure Career' : 'Job Responsibilities',
      delta: jobStress,
      category: 'pressure',
    });

    if (context.jobPerformance < 40) {
      drivers.push({
        id: 'low_job_performance',
        label: 'Struggling at Work (< 40% Perf)',
        delta: 6,
        category: 'pressure',
      });
    }
  } else if (
    context.nextAge >= 22 &&
    !isEnrolled &&
    !context.isRetired &&
    !context.business &&
    !context.isIncarceratedForYear
  ) {
    drivers.push({
      id: 'adult_unemployed',
      label: 'Adult Unemployment Uncertainty',
      delta: 8,
      category: 'pressure',
    });
  }

  if (context.isRetired) {
    drivers.push({
      id: 'retired',
      label: 'Retirement Freedom',
      delta: -6,
      category: 'relief',
    });
  }

  if (context.business && !context.isIncarceratedForYear) {
    const extraBranches = Math.max(0, (context.business.locationsCount || 1) - 1);
    drivers.push({
      id: 'business_owner',
      label:
        extraBranches > 0
          ? `Running Business (${extraBranches + 1} Locations)`
          : 'Running a Business',
      delta: 10 + extraBranches * 3,
      category: 'pressure',
    });

    const netProfit = context.business.lastFiscalReport?.netProfit ?? 0;
    if (context.business.morale < 40 || netProfit < 0) {
      drivers.push({
        id: 'business_trouble',
        label: netProfit < 0 ? 'Unprofitable Business Year' : 'Low Staff Morale',
        delta: 8,
        category: 'pressure',
      });
    }
  }

  // Housing & personal debt load
  if (context.isUnhoused) {
    drivers.push({
      id: 'unhoused',
      label: 'Unhoused / No Stable Shelter',
      delta: 18,
      category: 'pressure',
    });
  }

  const liabilities = calculatePersonalLiabilitiesForUnderwriting(character);
  const underwritingIncome = estimateAnnualUnderwritingIncome(character);
  if (liabilities > 0 && underwritingIncome > 0) {
    const dti = liabilities / underwritingIncome;
    if (dti > 4.0) {
      drivers.push({
        id: 'severe_dti',
        label: 'Severe Debt Burden (> 4x Income)',
        delta: 14,
        category: 'pressure',
      });
    } else if (dti > 2.5) {
      drivers.push({
        id: 'elevated_dti',
        label: 'Heavy Debt Load (> 2.5x Income)',
        delta: 8,
        category: 'pressure',
      });
    }
  } else if (liabilities >= 10000 && !context.isIncarceratedForYear) {
    drivers.push({
      id: 'unbacked_debt',
      label: 'Debt Without Steady Income',
      delta: 8,
      category: 'pressure',
    });
  }

  const livesIndependently = character.housing
    ? character.housing.arrangement !== 'with_parents'
    : context.nextAge >= 22;
  if (
    context.nextAge >= 18 &&
    !context.isIncarceratedForYear &&
    livesIndependently &&
    character.cash < 1000
  ) {
    drivers.push({
      id: 'financial_squeeze',
      label: 'Tight Cash / Living Paycheck to Paycheck',
      delta: 6,
      category: 'pressure',
    });
  }

  if (character.stats.happiness < 35) {
    drivers.push({
      id: 'low_mood',
      label: 'Low Mood & Emotional Strain',
      delta: 4,
      category: 'pressure',
    });
  }

  if (character.stats.health < 40) {
    drivers.push({
      id: 'poor_health',
      label: 'Low Energy / Poor Health',
      delta: 4,
      category: 'pressure',
    });
  }

  if (context.missedLoanPaymentThisYear) {
    drivers.push({
      id: 'missed_loan_payment',
      label: 'Missed Personal Loan Payment',
      delta: 8,
      category: 'pressure',
    });
  }

  if (getTotalLegalDebt(character) > 0) {
    drivers.push({
      id: 'legal_debt',
      label: 'Unpaid Court Fines / Restitution',
      delta: 8,
      category: 'pressure',
    });
  }

  // Health, addictions & legal trouble
  if (context.activeConditionCount > 0) {
    drivers.push({
      id: 'medical_conditions',
      label: `Active Health Condition${context.activeConditionCount > 1 ? 's' : ''}`,
      delta: Math.min(12, context.activeConditionCount * 5),
      category: 'pressure',
    });
  }

  if (context.activeAddictionCount > 0) {
    drivers.push({
      id: 'active_addictions',
      label: `Untreated Addiction${context.activeAddictionCount > 1 ? 's' : ''}`,
      delta: context.activeAddictionCount * 8,
      category: 'pressure',
    });
  }

  if (context.hasPendingCourt) {
    drivers.push({
      id: 'pending_court',
      label: 'Awaiting Criminal Trial',
      delta: 12,
      category: 'pressure',
    });
  }

  if (context.isIncarceratedForYear) {
    drivers.push({
      id: 'incarcerated',
      label: 'Serving Prison Sentence',
      delta: 12,
      category: 'pressure',
    });
  } else if (context.isOnProbation) {
    drivers.push({
      id: 'probation',
      label: 'Active Probation Supervision',
      delta: 5,
      category: 'pressure',
    });
  }

  if (context.parentDiedThisYear) {
    drivers.push({
      id: 'parent_grief',
      label: 'Family Loss & Grief',
      delta: 18,
      category: 'pressure',
    });
  }

  // Relationships, parenting, pets & hobbies
  if (context.hasClosePartner) {
    drivers.push({
      id: 'partner_support',
      label: 'Supportive Partner',
      delta: -3,
      category: 'relief',
    });
  }

  if (context.youngChildrenCount > 0) {
    drivers.push({
      id: 'parenting_young',
      label: `Raising Young Child${context.youngChildrenCount > 1 ? 'ren' : ''}`,
      delta: Math.min(12, context.youngChildrenCount * 4),
      category: 'pressure',
    });
  }

  if (context.petCount > 0) {
    drivers.push({
      id: 'pet_comfort',
      label: `Companion Pet${context.petCount > 1 ? 's' : ''}`,
      delta: -Math.min(2, context.petCount),
      category: 'relief',
    });
  }

  if (context.practicedHobbyThisYear) {
    drivers.push({
      id: 'hobby_outlet',
      label: 'Creative / Hobby Outlet',
      delta: -2,
      category: 'relief',
    });
  }

  return drivers;
}

/**
 * Builds a diagnostic breakdown snapshot directly from a character's current state.
 */
export function getStressBreakdown(character: CharacterProfile): {
  stress: number;
  tier: StressTierId;
  meta: StressTierMeta;
  drivers: StressDriverItem[];
  projectedAnnualDelta: number;
} {
  const stress = getCharacterStress(character);
  const meta = getStressTierMeta(stress);
  const activeConditionCount = Array.isArray(character.healthcare?.conditions)
    ? character.healthcare.conditions.filter(
        (c) =>
          c &&
          typeof c === 'object' &&
          ((c as { status?: string }).status === 'undiagnosed' ||
            (c as { status?: string }).status === 'known'),
      ).length
    : 0;
  const petCount = Array.isArray(character.pets?.animals)
    ? character.pets.animals.filter(
        (a) => a && typeof a === 'object' && (a as { status?: string }).status === 'living',
      ).length
    : 0;
  const practicedHobbyThisYear = Array.isArray(character.lifestyle?.hobbies)
    ? character.lifestyle.hobbies.some(
        (h) =>
          h &&
          typeof h === 'object' &&
          (h as { lastActionAge?: number | null }).lastActionAge === character.age,
      )
    : false;
  const activeAddictionCount = character.activities?.addictions?.length ?? 0;

  const context: StressYearContext = {
    nextAge: character.age + 1,
    isIncarceratedForYear: isCurrentlyIncarcerated(character),
    isUnhoused: character.housing?.arrangement === 'unhoused',
    educationStage: character.education?.currentStage ?? 'none',
    hasAcademicProbation: (character.education?.academicProbationYears ?? 0) > 0,
    hasActiveJob: Boolean(character.career?.currentJob),
    jobSalary: character.career?.currentJob?.salary ?? 0,
    jobPerformance: character.career?.currentJob?.performance ?? 100,
    isRetired:
      character.occupation === 'Retired' ||
      character.occupation === 'Retired Entrepreneur' ||
      (!character.career?.currentJob &&
        Boolean(character.career?.history?.some((h) => h.reasonForLeaving === 'retired'))),
    business: character.business ?? null,
    missedLoanPaymentThisYear: false,
    parentDiedThisYear: false,
    activeConditionCount,
    activeAddictionCount,
    hasPendingCourt: hasPendingCourtCase(character),
    isOnProbation: isOnProbation(character),
    hasClosePartner: Boolean(character.partner && character.partner.relationship >= 70),
    youngChildrenCount: (character.children || []).filter((c) => c.isAlive && c.age < 12).length,
    petCount,
    practicedHobbyThisYear,
  };

  const drivers = computeStressDrivers(character, context);
  if (!context.isIncarceratedForYear && character.activities?.diet === 'mediterranean') {
    drivers.push({
      id: 'diet_mediterranean',
      label: 'Mediterranean Diet',
      delta: -2,
      category: 'relief',
    });
  }
  const projectedAnnualDelta = drivers.reduce((sum, item) => sum + item.delta, 0);

  return {
    stress,
    tier: meta.id,
    meta,
    drivers,
    projectedAnnualDelta,
  };
}

/**
 * Evaluates annual Stress changes and downstream tier penalties during Age Up.
 */
export function evaluateAnnualStressForYear(
  character: CharacterProfile,
  context: StressYearContext,
): StressYearResult {
  const previousStress = getCharacterStress(character);
  const drivers = computeStressDrivers(character, context);
  const rawNet = drivers.reduce((sum, d) => sum + d.delta, 0);
  const cap = context.nextAge < STRESS_CHILDHOOD_CUTOFF_AGE ? STRESS_CHILDHOOD_CAP : 100;
  const nextStress = Math.min(cap, Math.max(0, Math.round(previousStress + rawNet)));
  const stressDelta = nextStress - previousStress;
  const tier = getStressTier(nextStress);

  let healthDelta = 0;
  let happinessDelta = 0;
  let looksDelta = 0;
  let jobPerformanceDelta = 0;
  let gradesDelta = 0;
  const events: LifeEvent[] = [];

  if (tier === 'strained') {
    happinessDelta = -2;
  } else if (tier === 'high') {
    healthDelta = -4;
    happinessDelta = -6;
    looksDelta = -2;
    jobPerformanceDelta = -5;
    gradesDelta = -4;
    events.push({
      id: createId(),
      age: context.nextAge,
      year: character.birthYear + context.nextAge,
      title: 'High Stress Warning',
      message:
        'Chronic stress is wearing down your energy, mood, and focus. Consider meditating, taking a hobby break, or visiting therapy.',
      category: 'health',
      icon: '😰',
    });
  } else if (tier === 'burnout') {
    healthDelta = -8;
    happinessDelta = -12;
    looksDelta = -4;
    jobPerformanceDelta = -10;
    gradesDelta = -8;
    events.push({
      id: createId(),
      age: context.nextAge,
      year: character.birthYear + context.nextAge,
      title: 'Burnout Crisis!',
      message:
        'You hit severe burnout this year — exhaustion hurt your health, appearance, happiness, and performance.',
      category: 'misfortune',
      icon: '🔥',
    });
  }

  return {
    previousStress,
    nextStress,
    stressDelta,
    tier,
    drivers,
    healthDelta,
    happinessDelta,
    looksDelta,
    jobPerformanceDelta,
    gradesDelta,
    events,
  };
}

const clampStat = (value: number): number =>
  Math.min(100, Math.max(0, Math.round(value)));

const ACTIVE_STUDENT_STAGES: ReadonlySet<SchoolStage> = new Set([
  'elementary',
  'middle_school',
  'high_school',
  'university',
  'professional_school',
]);

/**
 * Returns true while a character is locked by burnout exhaustion (Stress >= 100
 * or locked after hitting 100 until Stress recovers below 90).
 */
export function isStressExhaustionLocked(
  character: Pick<CharacterProfile, 'stats' | 'stressExhaustionLocked'>,
): boolean {
  const stress = getCharacterStress(character);
  if (stress >= STRESS_BREAKDOWN_THRESHOLD) return true;
  return Boolean(character.stressExhaustionLocked) && stress >= STRESS_EXHAUSTION_UNLOCK_THRESHOLD;
}

/** Clears the pending 100-Stress Breaking Point modal payload once acknowledged. */
export function acknowledgeStressBreakdown(character: CharacterProfile): CharacterProfile {
  return {
    ...character,
    pendingStressBreakdown: null,
  };
}

/**
 * Evaluates and applies consequences when a character hits 100 Stress mid-year or on Age Up:
 * - Immediate Health/Happiness collapse and ER bill ($500–$1,200 when adult and not in prison)
 * - Locks high-strain actions until Stress drops below 90 (`stressExhaustionLocked`)
 * - Applies cross-module fallout on Age Up (job performance / firing, grades, partner/parents)
 * - Fair fatal stress-induced heart attack check only when ignored at low Health, with
 *   an untreated Tired Heart, or across repeated 100-Stress years
 * - Otherwise rolls for a non-fatal undiagnosed Tired Heart condition
 */
export function evaluateStressBreakingPoint(
  character: CharacterProfile,
  options: {
    trigger: 'mid_year' | 'age_up';
    age: number;
    rng?: () => number;
  },
): {
  character: CharacterProfile;
  triggered: boolean;
  notice: StressBreakdownNotice | null;
} {
  const rng = options.rng ?? Math.random;
  if (
    !character.isAlive ||
    options.age < STRESS_CHILDHOOD_CUTOFF_AGE ||
    getCharacterStress(character) < STRESS_BREAKDOWN_THRESHOLD
  ) {
    return { character, triggered: false, notice: null };
  }

  if (options.trigger === 'mid_year' && character.lastStressBreakdownAge === options.age) {
    return {
      character: character.stressExhaustionLocked
        ? character
        : { ...character, stressExhaustionLocked: true },
      triggered: false,
      notice: null,
    };
  }

  const nextConsecutivePeakYears =
    options.trigger === 'age_up'
      ? (character.consecutivePeakStressYears ?? 0) + 1
      : (character.consecutivePeakStressYears ?? 0);

  const hadUntreatedHeart = hasUntreatedHeartCondition(character);

  const prevHealth = character.stats.health;
  const prevHappiness = character.stats.happiness;
  const rawHealthHit = options.trigger === 'mid_year' ? -10 : -6;
  const rawHappinessHit = options.trigger === 'mid_year' ? -12 : -8;
  const nextHealth = clampStat(prevHealth + rawHealthHit);
  const nextHappiness = clampStat(prevHappiness + rawHappinessHit);

  const currentCash = Number.isFinite(character.cash) ? Math.max(0, character.cash) : 0;
  const erBillPaid =
    options.age < 16 || isCurrentlyIncarcerated(character)
      ? 0
      : Math.min(currentCash, Math.round(500 + rng() * 700));
  const nextCash = Math.max(0, currentCash - erBillPaid);

  const appliedEffects: StatEffects = {};
  if (nextHealth !== prevHealth) appliedEffects.health = nextHealth - prevHealth;
  if (nextHappiness !== prevHappiness) appliedEffects.happiness = nextHappiness - prevHappiness;
  if (erBillPaid > 0) appliedEffects.cash = -erBillPaid;

  const falloutDetails: string[] = [];
  let updatedCareer = character.career;
  let updatedOccupation = character.occupation;
  let updatedEducation = character.education;
  let updatedPartner = character.partner;
  let updatedRelationships = character.relationships;
  let updatedParents = character.parents;

  if (options.trigger === 'age_up') {
    if (character.career?.currentJob) {
      const job = character.career.currentJob;
      const nextPerf = clampStat(job.performance - 15);
      if (nextPerf !== job.performance) {
        appliedEffects.jobPerformance = nextPerf - job.performance;
      }
      if (nextPerf < 15) {
        const firedEntry: CareerHistoryEntry = {
          id: createId(),
          jobId: job.jobId,
          title: job.title,
          companyName: job.companyName,
          type: job.type,
          startAge: job.hiredAge,
          endAge: options.age,
          finalSalary: job.salary,
          reasonForLeaving: 'fired',
        };
        updatedCareer = {
          ...character.career,
          currentJob: null,
          history: [...character.career.history, firedEntry],
        };
        if (!character.business) {
          updatedOccupation = 'Unemployed';
        }
        falloutDetails.push(`Fired from ${job.companyName} after burning out on the job.`);
      } else {
        updatedCareer = {
          ...character.career,
          currentJob: {
            ...job,
            performance: nextPerf,
          },
        };
        falloutDetails.push('Burnout tanked your work performance (-15%).');
      }
    }

    if (ACTIVE_STUDENT_STAGES.has(character.education.currentStage)) {
      const nextGrades = clampStat(character.education.grades - 10);
      if (nextGrades !== character.education.grades) {
        appliedEffects.grades = nextGrades - character.education.grades;
      }
      updatedEducation = {
        ...character.education,
        grades: nextGrades,
      };
      falloutDetails.push('Exhaustion dragged down your grades (-10%).');
    }

    const activeLivingPartner =
      character.partner ??
      character.relationships.find(
        (r) =>
          (r.relationshipType === 'partner' || r.relationshipType === 'spouse') &&
          r.age >= 0,
      ) ??
      null;

    if (activeLivingPartner) {
      const nextRel = clampStat(activeLivingPartner.relationship - 12);
      if (character.partner) {
        updatedPartner = {
          ...character.partner,
          relationship: nextRel,
        };
      }
      updatedRelationships = character.relationships.map((rel) =>
        rel.id === activeLivingPartner.id ? { ...rel, relationship: nextRel } : rel,
      );
      falloutDetails.push(
        `Snapped at ${activeLivingPartner.firstName} under pressure (-12 Relationship).`,
      );
    } else if (character.parents.father.isAlive || character.parents.mother.isAlive) {
      const fatherAlive = character.parents.father.isAlive;
      const motherAlive = character.parents.mother.isAlive;
      updatedParents = {
        ...character.parents,
        father: fatherAlive
          ? {
              ...character.parents.father,
              relationship: clampStat(character.parents.father.relationship - 10),
            }
          : character.parents.father,
        mother: motherAlive
          ? {
              ...character.parents.mother,
              relationship: clampStat(character.parents.mother.relationship - 10),
            }
          : character.parents.mother,
      };
      appliedEffects.parents = -10;
      falloutDetails.push('Strained your relationship with your parents (-10 Parents).');
    }
  }

  let updatedChar: CharacterProfile = {
    ...character,
    occupation: updatedOccupation,
    cash: nextCash,
    stats: {
      ...character.stats,
      health: nextHealth,
      happiness: nextHappiness,
    },
    career: updatedCareer,
    education: updatedEducation,
    partner: updatedPartner,
    relationships: updatedRelationships,
    parents: updatedParents,
    stressExhaustionLocked: true,
    lastStressBreakdownAge: options.age,
    consecutivePeakStressYears: nextConsecutivePeakYears,
  };

  // Fatal stress-induced heart attack check (only when danger is ignored or health hits 0)
  const fatalEligible =
    nextHealth <= 0 ||
    nextHealth < 25 ||
    (hadUntreatedHeart && (nextConsecutivePeakYears >= 2 || nextHealth < 45)) ||
    (nextConsecutivePeakYears >= 3 && options.age >= 35);

  let isFatal = false;
  if (fatalEligible) {
    if (nextHealth <= 0) {
      isFatal = true;
    } else {
      const fatalChance = Math.min(
        0.85,
        0.25 +
          (hadUntreatedHeart ? 0.25 : 0) +
          (nextHealth < 25 ? 0.2 : 0) +
          (nextConsecutivePeakYears >= 3 ? 0.15 : 0) +
          (options.age >= 50 ? 0.1 : 0),
      );
      isFatal = rng() < fatalChance;
    }
  }

  const eventYear = character.birthYear + options.age;

  if (isFatal) {
    const collapseEvent: LifeEvent = {
      id: createId(),
      age: options.age,
      year: eventYear,
      title: 'Fatal Stress Collapse',
      message:
        'At 100 Stress, your body gave out under relentless overload and triggered a fatal heart attack.',
      category: 'misfortune',
      icon: '💔',
    };
    const deathEvent: LifeEvent = {
      id: createId(),
      age: options.age,
      year: eventYear,
      title: 'Rest in Peace',
      message: `You died at age ${options.age}. Cause of death: ${STRESS_HEART_ATTACK_DEATH_CAUSE}.`,
      category: 'misfortune',
      icon: '🪦',
    };
    const fatalNotice: StressBreakdownNotice = {
      trigger: options.trigger,
      title: 'Breaking Point!',
      subtitle: `Age ${options.age} • Fatal Stress Collapse`,
      message: `Chronic overload led to a ${STRESS_HEART_ATTACK_DEATH_CAUSE.toLowerCase()}.`,
      erBillPaid,
      triggeredHeartCondition: false,
      falloutDetails,
      statEffects: appliedEffects,
      fatal: true,
    };

    const deceased = stampPlayerNetWorth({
      ...updatedChar,
      isAlive: false,
      causeOfDeath: STRESS_HEART_ATTACK_DEATH_CAUSE,
      stats: { ...updatedChar.stats, health: 0 },
      pendingStressBreakdown: null,
      timeline: [...updatedChar.timeline, collapseEvent, deathEvent],
    });

    return {
      character: deceased,
      triggered: true,
      notice: fatalNotice,
    };
  }

  // Non-fatal medical risk: chance of undiagnosed Tired Heart
  let triggeredHeartCondition = false;
  const heartChance = options.age >= 40 ? 0.5 : 0.35;
  if (rng() < heartChance) {
    const heartRes = applyStressInducedHeartCondition(updatedChar, options.age);
    if (heartRes.acquired) {
      updatedChar = heartRes.character;
      triggeredHeartCondition = true;
      falloutDetails.push(
        'Developed symptoms of a Tired Heart — visit the Doctor to get checked.',
      );
    }
  }

  const billText =
    erBillPaid > 0 ? ` Emergency urgent care cost $${erBillPaid.toLocaleString()}.` : '';
  const summaryMessage =
    `You pushed yourself to 100 Stress and hit a breaking point.${billText} Heavy strain actions are locked until you unwind Stress below 90.`;

  const notice: StressBreakdownNotice = {
    trigger: options.trigger,
    title: 'Breaking Point!',
    subtitle: `Stress 100/100 • Burnout Collapse`,
    message: summaryMessage,
    erBillPaid,
    triggeredHeartCondition,
    falloutDetails,
    statEffects: appliedEffects,
  };

  const breakdownEvent: LifeEvent = {
    id: createId(),
    age: options.age,
    year: eventYear,
    title: 'Breaking Point!',
    message:
      falloutDetails.length > 0
        ? `${summaryMessage} ${falloutDetails.join(' ')}`
        : summaryMessage,
    category: 'health',
    icon: '🚨',
  };

  const finalized = stampPlayerNetWorth({
    ...updatedChar,
    pendingStressBreakdown: notice,
    timeline: [...updatedChar.timeline, breakdownEvent],
  });

  return {
    character: finalized,
    triggered: true,
    notice,
  };
}
