import type { CharacterProfile, LifeEvent, StatEffects } from '../../../types/game'
import { stampPlayerNetWorth } from '../../assets/services/assetService'
import type {
  ActionOutcomeNotice,
  ActiveExtracurricular,
  ActiveSchoolStage,
  DisciplineId,
  DisciplineRecord,
  EducationProfile,
  ProfessionalSchoolProfile,
  ProfessionalSchoolTemplate,
  SchoolHistoryEntry,
  SchoolMilestoneNotice,
  StudyPace,
  TuitionFunding,
  UniversityMajor,
  UniversityProfile,
  YearlyStudentActions,
} from '../types'
import { SCHOOL_STAGE_CONFIG, generateSchoolName, getLetterGradeMeta } from '../data/schools'
import {
  DISCIPLINE_META,
  MAX_CONCURRENT_ACTIVITIES,
  createInitialDisciplines,
  getActivityTemplateById,
} from '../data/activities'
import {
  UNIVERSITY_TOTAL_YEARS,
  UNIVERSITY_YEAR_LABELS,
  generateUniversityName,
  getTuitionFundingMeta,
  getUniversityMajorById,
} from '../data/majors'
import {
  generateProfessionalSchoolName,
  getProfessionalSchoolById,
} from '../data/professionalSchools'
import { applyEffects } from '../../character/services/statService'
import {
  evaluateEducationConsequence,
  type EducationConsequenceDecision,
} from '../../crime/data/crimeConsequences'
import {
  hasActiveAdultConviction,
  hasActiveFelony,
  isCurrentlyIncarcerated,
  isOnProbation,
} from '../../crime/services/crimeSelectors'
import type {
  CrimeExposureLevel,
  CrimeOutcomeStatus,
  PendingCourtCase,
} from '../../crime/types'
import { createId } from '../../../utils/id'
import { chance, pickRandom, randomInt } from '../../../utils/random'

const clamp = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

export const UNIVERSITY_PASSING_GRADES = 55;
export const PROFESSIONAL_PASSING_GRADES = 62;

export const SCHOLARSHIP_UPKEEP_THRESHOLDS: Partial<Record<TuitionFunding, number>> = {
  scholarship_merit: 85,
  scholarship_partial: 78,
  scholarship_athletic: 68,
};

export interface StudyPaceMeta {
  id: StudyPace;
  label: string;
  shortDesc: string;
  gradeDelta: number;
  smartsBonus: number;
  happinessDeltaByStage: {
    elementary: number;
    middle_school: number;
    high_school: number;
    university: number;
    professional_school: number;
  };
  higherEdHealthDelta: number;
}

export const STUDY_PACE_META: Record<StudyPace, StudyPaceMeta> = {
  coast: {
    id: 'coast',
    label: 'Coast',
    shortDesc: '-3% grades/yr • +2 Happy (light effort)',
    gradeDelta: -3,
    smartsBonus: 0,
    happinessDeltaByStage: {
      elementary: 2,
      middle_school: 2,
      high_school: 2,
      university: 2,
      professional_school: 2,
    },
    higherEdHealthDelta: 0,
  },
  steady: {
    id: 'steady',
    label: 'Steady',
    shortDesc: 'Balanced pace • steady focus, mild fatigue',
    gradeDelta: 0,
    smartsBonus: 0,
    happinessDeltaByStage: {
      elementary: 0,
      middle_school: 0,
      high_school: -1,
      university: -2,
      professional_school: -3,
    },
    higherEdHealthDelta: 0,
  },
  grind: {
    id: 'grind',
    label: 'Grind',
    shortDesc: '+5% grades/yr • +1 Smarts • drains Happy/Health',
    gradeDelta: 5,
    smartsBonus: 1,
    happinessDeltaByStage: {
      elementary: -4,
      middle_school: -5,
      high_school: -5,
      university: -7,
      professional_school: -8,
    },
    higherEdHealthDelta: -2,
  },
};

export interface AcademicWorkloadSummary {
  stageRigor: number;
  stageRigorLabel: string | null;
  jobDrag: number;
  clubDrag: number;
  passingThreshold: number | null;
  scholarshipUpkeepThreshold: number | null;
}

export function setStudyPace(character: CharacterProfile, pace: StudyPace): CharacterProfile {
  return {
    ...character,
    education: {
      ...character.education,
      studyPace: pace,
    },
  };
}

export function getAcademicWorkloadSummary(character: CharacterProfile): AcademicWorkloadSummary {
  const edu = character.education;
  let stageRigor = 0;
  let stageRigorLabel: string | null = null;
  let passingThreshold: number | null = null;
  let activeFunding: TuitionFunding | undefined;

  if (edu.currentStage === 'university' && edu.university) {
    const major = getUniversityMajorById(edu.university.majorId);
    stageRigor = major?.rigor ?? 1;
    stageRigorLabel = stageRigor >= 3 ? 'Intense Rigor' : stageRigor === 2 ? 'High Rigor' : 'Standard Rigor';
    passingThreshold = UNIVERSITY_PASSING_GRADES;
    activeFunding = edu.university.fundingType;
  } else if (edu.currentStage === 'professional_school' && edu.professionalSchool) {
    const prof = getProfessionalSchoolById(edu.professionalSchool.schoolId);
    stageRigor = prof?.rigor ?? 2;
    stageRigorLabel =
      stageRigor >= 4
        ? 'Extreme Rigor'
        : stageRigor === 3
          ? 'Intense Rigor'
          : stageRigor === 2
            ? 'High Rigor'
            : 'Standard Rigor';
    passingThreshold = PROFESSIONAL_PASSING_GRADES;
    activeFunding = edu.professionalSchool.fundingType;
  }

  const workloadStage =
    edu.currentStage === 'high_school' ||
    edu.currentStage === 'university' ||
    edu.currentStage === 'professional_school';

  const currentJob = character.career?.currentJob;
  const jobDrag =
    workloadStage && currentJob
      ? currentJob.type === 'full_time'
        ? 4
        : 2
      : 0;

  const clubDrag =
    workloadStage &&
    edu.activities.length >= MAX_CONCURRENT_ACTIVITIES &&
    !edu.activities.some((a) => a.category === 'academics')
      ? 1
      : 0;

  const scholarshipUpkeepThreshold =
    activeFunding ? (SCHOLARSHIP_UPKEEP_THRESHOLDS[activeFunding] ?? null) : null;

  return {
    stageRigor,
    stageRigorLabel,
    jobDrag,
    clubDrag,
    passingThreshold,
    scholarshipUpkeepThreshold,
  };
}

export function createEmptyYearActions(): YearlyStudentActions {
  return {
    studiedHard: false,
    slackedOff: false,
    askedForTutor: false,
  };
}

/** Creates the initial education profile for a newborn at Age 0. */
export function createInitialEducation(): EducationProfile {
  return {
    currentStage: 'none',
    schoolName: null,
    stageStartAge: null,
    yearInStage: 0,
    totalYearsInStage: 0,
    gradeLevelLabel: null,
    grades: 0,
    popularity: 0,
    diplomas: [],
    history: [],
    yearActions: createEmptyYearActions(),
    activities: [],
    disciplines: createInitialDisciplines(),
    university: null,
    professionalSchool: null,
    studentDebt: 0,
    studyPace: 'steady',
    academicProbationYears: 0,
    scholarshipWarningIssued: false,
  };
}

type AcademicProgressStage =
  | 'elementary'
  | 'middle_school'
  | 'high_school'
  | 'university'
  | 'professional_school';

/**
 * Computes annual grade evolution and Study Pace stat effects based on school stage,
 * major/program rigor, student Smarts, active effort, and concurrent job/club workload.
 */
function computeAnnualAcademicProgress(
  character: CharacterProfile,
  stage: AcademicProgressStage
): { nextGrades: number; paceEffects: StatEffects } {
  const edu = character.education;
  const smarts = character.stats.smarts;
  const pace: StudyPace = edu.studyPace ?? 'steady';
  const paceMeta = STUDY_PACE_META[pace];
  const studiedBonus = edu.yearActions.studiedHard ? 3 : 0;
  const smartsOffset = Math.max(-4, Math.min(2, Math.round((smarts - 65) * 0.08)));

  let rawGradeDelta = 0;

  if (stage === 'elementary') {
    const capTarget = Math.min(82, Math.round(smarts * 0.72 + 18));
    const targetPull = Math.round((capTarget - edu.grades) * 0.18);
    rawGradeDelta = targetPull + paceMeta.gradeDelta + studiedBonus + randomInt(-3, 3);
  } else if (stage === 'middle_school') {
    rawGradeDelta = -3 + smartsOffset + paceMeta.gradeDelta + studiedBonus + randomInt(-2, 2);
  } else {
    const workload = getAcademicWorkloadSummary(character);
    const baseDrag =
      stage === 'high_school'
        ? -5
        : stage === 'university'
          ? -(6 + (workload.stageRigor || 1))
          : -(7 + (workload.stageRigor || 2));

    rawGradeDelta =
      baseDrag +
      smartsOffset +
      paceMeta.gradeDelta +
      studiedBonus -
      workload.jobDrag -
      workload.clubDrag +
      randomInt(-2, 2);
  }

  const isHigherEd = stage === 'university' || stage === 'professional_school';
  const paceEffects: StatEffects = {
    happiness: paceMeta.happinessDeltaByStage[stage],
    ...(paceMeta.smartsBonus > 0 ? { smarts: paceMeta.smartsBonus } : {}),
    ...(isHigherEd && paceMeta.higherEdHealthDelta !== 0
      ? { health: paceMeta.higherEdHealthDelta }
      : {}),
  };

  return {
    nextGrades: clamp(edu.grades + rawGradeDelta),
    paceEffects,
  };
}

/** Calculates natural yearly change in school popularity based on looks & happiness. */
function driftPopularity(currentPopularity: number, looks: number, happiness: number): number {
  const socialBase = (looks + happiness) / 2;
  const targetPull = Math.round((socialBase - currentPopularity) * 0.15);
  const delta = targetPull + randomInt(-4, 4);
  return clamp(currentPopularity + delta);
}

function mergeStatEffects(a: StatEffects, b: StatEffects): StatEffects {
  const stressSum = (a.stress ?? 0) + (b.stress ?? 0);
  return {
    health: (a.health ?? 0) + (b.health ?? 0),
    happiness: (a.happiness ?? 0) + (b.happiness ?? 0),
    smarts: (a.smarts ?? 0) + (b.smarts ?? 0),
    looks: (a.looks ?? 0) + (b.looks ?? 0),
    karma: (a.karma ?? 0) + (b.karma ?? 0),
    parents: (a.parents ?? 0) + (b.parents ?? 0),
    grades: (a.grades ?? 0) + (b.grades ?? 0),
    popularity: (a.popularity ?? 0) + (b.popularity ?? 0),
    ...(stressSum !== 0 ? { stress: stressSum } : {}),
  };
}

interface AnnualActivityPassResult {
  updatedActivities: ActiveExtracurricular[];
  updatedDisciplines: Record<DisciplineId, DisciplineRecord>;
  activityEvents: LifeEvent[];
  activityEffects: StatEffects;
}

/**
 * Processes a full year of participation in all active clubs/teams:
 * - Increments club & lifelong discipline years
 * - Accumulates annual stat perks
 * - Rolls for Leadership promotion (Captain / President / Lead)
 * - Rolls for Championship / Tournament victories
 */
function processAnnualActivities(
  character: CharacterProfile,
  nextAge: number
): AnnualActivityPassResult {
  const edu = character.education;
  const nextYear = character.birthYear + nextAge;
  const updatedDisciplines: Record<DisciplineId, DisciplineRecord> = {
    ...edu.disciplines,
  };
  const activityEvents: LifeEvent[] = [];
  let activityEffects: StatEffects = {};

  const updatedActivities: ActiveExtracurricular[] = edu.activities.map((act) => {
    const template = getActivityTemplateById(act.activityId);
    const prevDiscipline = updatedDisciplines[act.disciplineId] || {
      disciplineId: act.disciplineId,
      label: DISCIPLINE_META[act.disciplineId].label,
      icon: DISCIPLINE_META[act.disciplineId].icon,
      totalYears: 0,
      highestRole: 'member',
      trophiesWon: 0,
    };

    const nextYearsInClub = act.yearsInClub + 1;
    const nextTotalDisciplineYears = prevDiscipline.totalYears + 1;
    let nextRole = act.role;
    let nextHighestRole = prevDiscipline.highestRole;
    let nextTrophies = prevDiscipline.trophiesWon;

    if (template) {
      activityEffects = mergeStatEffects(activityEffects, template.annualPerks);
    }

    // 1. Check for Leadership Promotion (Captain / President / Lead)
    const eligibleByTenure =
      act.role === 'member' &&
      (nextYearsInClub >= 2 || (nextYearsInClub >= 1 && nextTotalDisciplineYears >= 3));

    const relevantStatValue =
      act.category === 'athletics'
        ? character.stats.health
        : act.category === 'academics'
        ? character.stats.smarts
        : Math.max(character.stats.looks, character.stats.happiness);

    if (eligibleByTenure && relevantStatValue >= 60 && template && chance(0.38)) {
      nextRole = template.leaderRole;
      nextHighestRole = template.leaderRole;
      activityEffects = mergeStatEffects(activityEffects, {
        popularity: 7,
        happiness: 5,
      });

      activityEvents.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: `Named ${template.leaderTitle}!`,
        message: `Thanks to your dedication and skill (${nextTotalDisciplineYears} total years in ${prevDiscipline.label}), you were appointed ${template.leaderTitle} of ${act.name}!`,
        category: 'education',
        icon: '🏅',
      });
    }

    // 2. Roll for Championship / Competition Trophy (16% chance per year)
    if (chance(0.16)) {
      nextTrophies += 1;
      activityEffects = mergeStatEffects(activityEffects, {
        popularity: 5,
        happiness: 5,
        grades: act.category === 'academics' ? 3 : 0,
      });

      const competitionLabel =
        act.category === 'athletics'
          ? 'Regional Championship Trophy'
          : act.category === 'academics'
          ? '1st Place State Competition Award'
          : 'Best Performance Gold Medal';

      activityEvents.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: `Won ${competitionLabel}!`,
        message: `Your ${act.name} squad triumphed this season and brought home the ${competitionLabel}!`,
        category: 'education',
        icon: '🏆',
      });
    }

    updatedDisciplines[act.disciplineId] = {
      ...prevDiscipline,
      totalYears: nextTotalDisciplineYears,
      highestRole: nextHighestRole,
      trophiesWon: nextTrophies,
    };

    return {
      ...act,
      yearsInClub: nextYearsInClub,
      role: nextRole,
      practicedThisYear: false,
    };
  });

  return {
    updatedActivities,
    updatedDisciplines,
    activityEvents,
    activityEffects,
  };
}

export interface EducationProgressionResult {
  education: EducationProfile;
  events: LifeEvent[];
  statEffects?: StatEffects;
}

/**
 * Advances a character's education state when aging up to `nextAge`.
 * Handles automatic enrollment at 5, transitions at 11 and 14, graduation at 18,
 * 4-year university progression, extracurriculars, and resets per-year actions.
 */
export function progressEducationForYear(
  character: CharacterProfile,
  nextAge: number
): EducationProgressionResult {
  const edu = character.education;
  const nextYear = character.birthYear + nextAge;
  const events: LifeEvent[] = [];
  const resetActions = createEmptyYearActions();

  if (edu.currentStage === 'dropped_out' || edu.currentStage === 'graduated') {
    return {
      education: { ...edu, yearActions: resetActions, activities: [] },
      events,
    };
  }

  const missedPenalty = Math.max(0, Math.min(15, edu.missedClassPenalty ?? 0));

  // Process any active extracurriculars for the year that just finished
  const activityPass = processAnnualActivities(character, nextAge);
  events.push(...activityPass.activityEvents);
  let combinedEffects: StatEffects = { ...activityPass.activityEffects };

  // Higher-education academic suspension pauses degree progression & tuition accrual for 1 year
  if (
    (edu.currentStage === 'university' || edu.currentStage === 'professional_school') &&
    edu.disciplinaryStatus === 'suspended' &&
    (edu.disciplinaryDurationYears ?? 0) > 0
  ) {
    const remainingSuspension = Math.max(0, (edu.disciplinaryDurationYears ?? 1) - 1);
    const suspensionCleared = remainingSuspension === 0;
    events.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: suspensionCleared ? 'Academic Suspension Lifted' : 'Academic Suspension Ongoing',
      message: suspensionCleared
        ? `Your disciplinary suspension at ${edu.schoolName || 'school'} ended. You are cleared to resume your coursework next year.`
        : `Your academic enrollment at ${edu.schoolName || 'school'} remained suspended (${remainingSuspension} year(s) left).`,
      category: 'education',
      icon: suspensionCleared ? '📚' : '⏸️',
    });

    return {
      education: {
        ...edu,
        yearActions: resetActions,
        activities: [],
        disciplines: activityPass.updatedDisciplines,
        disciplinaryStatus: suspensionCleared ? 'none' : 'suspended',
        disciplinaryDurationYears: remainingSuspension,
        missedClassPenalty: 0,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 1. Age 5: Enroll in Elementary School
  if (nextAge === SCHOOL_STAGE_CONFIG.elementary.startAge && edu.currentStage === 'none') {
    const config = SCHOOL_STAGE_CONFIG.elementary;
    const schoolName = generateSchoolName(character.city, 'elementary');
    const initialGrades = clamp(Math.round(character.stats.smarts * 0.65 + 25 + randomInt(-8, 8)));
    const initialPopularity = clamp(
      Math.round(((character.stats.looks + character.stats.happiness) / 2) * 0.6 + 20 + randomInt(-10, 10))
    );

    events.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Started Elementary School',
      message: `You started ${config.gradeLabelsByAge[nextAge]} at ${schoolName}! You packed your backpack and met your classmates.`,
      category: 'education',
      icon: config.icon,
    });

    return {
      education: {
        ...edu,
        currentStage: 'elementary',
        schoolName,
        stageStartAge: nextAge,
        yearInStage: 1,
        totalYearsInStage: config.totalYears,
        gradeLevelLabel: config.gradeLabelsByAge[nextAge],
        grades: initialGrades,
        popularity: initialPopularity,
        yearActions: resetActions,
        activities: [],
        disciplines: activityPass.updatedDisciplines,
      },
      events,
    };
  }

  // 2. Age 11: Complete Elementary School -> Enroll in Middle School
  if (nextAge === SCHOOL_STAGE_CONFIG.middle_school.startAge && edu.currentStage === 'elementary') {
    const prevConfig = SCHOOL_STAGE_CONFIG.elementary;
    const nextConfig = SCHOOL_STAGE_CONFIG.middle_school;
    const completedEntry: SchoolHistoryEntry = {
      id: createId(),
      stage: 'elementary',
      stageLabel: prevConfig.label,
      schoolName: edu.schoolName || `${character.city} Elementary`,
      startAge: edu.stageStartAge ?? prevConfig.startAge,
      endAge: nextAge - 1,
      finalGrades: edu.grades,
      status: 'graduated',
    };

    const newSchoolName = generateSchoolName(character.city, 'middle_school');
    const gradeStep = computeAnnualAcademicProgress(character, 'elementary');
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const nextGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0) - missedPenalty
    );
    const nextPopularity = clamp(
      driftPopularity(edu.popularity, character.stats.looks, character.stats.happiness) +
        (combinedEffects.popularity ?? 0)
    );

    events.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Started Middle School',
      message: `You finished ${completedEntry.schoolName} and enrolled in ${nextConfig.gradeLabelsByAge[nextAge]} at ${newSchoolName}. You can now try out for Middle School clubs and sports teams!`,
      category: 'education',
      icon: nextConfig.icon,
    });

    return {
      education: {
        ...edu,
        currentStage: 'middle_school',
        schoolName: newSchoolName,
        stageStartAge: nextAge,
        yearInStage: 1,
        totalYearsInStage: nextConfig.totalYears,
        gradeLevelLabel: nextConfig.gradeLabelsByAge[nextAge],
        grades: nextGrades,
        popularity: nextPopularity,
        diplomas: [...edu.diplomas, 'Elementary School'],
        history: [...edu.history, completedEntry],
        yearActions: resetActions,
        activities: [],
        disciplines: activityPass.updatedDisciplines,
        disciplinaryStatus: 'none',
        disciplinaryDurationYears: 0,
        missedClassPenalty: 0,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 3. Age 14: Complete Middle School -> Enroll in High School
  if (nextAge === SCHOOL_STAGE_CONFIG.high_school.startAge && edu.currentStage === 'middle_school') {
    const prevConfig = SCHOOL_STAGE_CONFIG.middle_school;
    const nextConfig = SCHOOL_STAGE_CONFIG.high_school;
    const completedEntry: SchoolHistoryEntry = {
      id: createId(),
      stage: 'middle_school',
      stageLabel: prevConfig.label,
      schoolName: edu.schoolName || `${character.city} Middle School`,
      startAge: edu.stageStartAge ?? prevConfig.startAge,
      endAge: nextAge - 1,
      finalGrades: edu.grades,
      status: 'graduated',
    };

    const newSchoolName = generateSchoolName(character.city, 'high_school');
    const gradeStep = computeAnnualAcademicProgress(character, 'middle_school');
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const nextGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0) - missedPenalty
    );
    const nextPopularity = clamp(
      driftPopularity(edu.popularity, character.stats.looks, character.stats.happiness) +
        (combinedEffects.popularity ?? 0)
    );

    events.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'Started High School',
      message: `You graduated from ${completedEntry.schoolName} and began ${nextConfig.gradeLabelsByAge[nextAge]} at ${newSchoolName}! Varsity teams and high school societies are now open.`,
      category: 'education',
      icon: nextConfig.icon,
    });

    return {
      education: {
        ...edu,
        currentStage: 'high_school',
        schoolName: newSchoolName,
        stageStartAge: nextAge,
        yearInStage: 1,
        totalYearsInStage: nextConfig.totalYears,
        gradeLevelLabel: nextConfig.gradeLabelsByAge[nextAge],
        grades: nextGrades,
        popularity: nextPopularity,
        diplomas: [...edu.diplomas, 'Middle School'],
        history: [...edu.history, completedEntry],
        yearActions: resetActions,
        activities: [],
        disciplines: activityPass.updatedDisciplines,
        disciplinaryStatus: 'none',
        disciplinaryDurationYears: 0,
        missedClassPenalty: 0,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 4. Age 18: Graduate from High School
  if (nextAge === 18 && edu.currentStage === 'high_school') {
    const prevConfig = SCHOOL_STAGE_CONFIG.high_school;
    const gradeStep = computeAnnualAcademicProgress(character, 'high_school');
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const finalGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0) - missedPenalty
    );
    const gradeMeta = getLetterGradeMeta(finalGrades);
    const diplomaTitle =
      finalGrades >= 88 ? 'High School Diploma (Honors)' : 'High School Diploma';

    const completedEntry: SchoolHistoryEntry = {
      id: createId(),
      stage: 'high_school',
      stageLabel: prevConfig.label,
      schoolName: edu.schoolName || `${character.city} High School`,
      startAge: edu.stageStartAge ?? prevConfig.startAge,
      endAge: 18,
      finalGrades,
      status: 'graduated',
    };

    events.push({
      id: createId(),
      age: nextAge,
      year: nextYear,
      title: 'High School Graduation!',
      message: `You graduated from ${completedEntry.schoolName} with a ${gradeMeta.letter} average (${finalGrades}%) and earned your ${diplomaTitle}!`,
      category: 'education',
      icon: '🎓',
    });

    return {
      education: {
        ...edu,
        currentStage: 'graduated',
        schoolName: null,
        stageStartAge: null,
        yearInStage: 0,
        totalYearsInStage: 0,
        gradeLevelLabel: 'High School Graduate',
        grades: finalGrades,
        diplomas: [...edu.diplomas, diplomaTitle],
        history: [...edu.history, completedEntry],
        yearActions: resetActions,
        activities: [],
        disciplines: activityPass.updatedDisciplines,
        disciplinaryStatus: 'none',
        disciplinaryDurationYears: 0,
        missedClassPenalty: 0,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 5. University Progression (4-Year Undergraduate Degree)
  if (edu.currentStage === 'university' && edu.university) {
    const uni = edu.university;
    const gradeStep = computeAnnualAcademicProgress(character, 'university');
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const nextGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0)
    );
    const nextPopularity = clamp(
      driftPopularity(edu.popularity, character.stats.looks, character.stats.happiness) +
        (combinedEffects.popularity ?? 0)
    );

    const isFinalUniYear = uni.year >= uni.totalYears;
    let nextFundingType: TuitionFunding = uni.fundingType;
    let nextScholarshipWarning = edu.scholarshipWarningIssued ?? false;
    let nextProbationYears = edu.academicProbationYears ?? 0;
    let isDismissed = false;

    if (nextGrades < UNIVERSITY_PASSING_GRADES) {
      if (nextProbationYears >= 1 || isFinalUniYear) {
        isDismissed = true;
      } else {
        nextProbationYears = 1;
        events.push({
          id: createId(),
          age: nextAge,
          year: nextYear,
          title: 'Academic Probation Warning',
          message: `Your university GPA fell to ${nextGrades}% (below the ${UNIVERSITY_PASSING_GRADES}% minimum at ${uni.universityName}). Bring your grades up next year or face academic dismissal!`,
          category: 'education',
          icon: '⚠️',
        });
        combinedEffects = mergeStatEffects(combinedEffects, { happiness: -6, stress: 12 });
      }
    } else {
      nextProbationYears = 0;
    }

    const upkeepThreshold = SCHOLARSHIP_UPKEEP_THRESHOLDS[nextFundingType];
    if (!isDismissed && upkeepThreshold !== undefined) {
      if (nextGrades < upkeepThreshold) {
        if (!nextScholarshipWarning) {
          nextScholarshipWarning = true;
          events.push({
            id: createId(),
            age: nextAge,
            year: nextYear,
            title: 'Scholarship At Risk',
            message: `Your GPA (${nextGrades}%) slipped below the ${upkeepThreshold}% upkeep threshold at ${uni.universityName}. Raise it next year or your scholarship will be revoked!`,
            category: 'education',
            icon: '⚠️',
          });
        } else {
          nextFundingType = 'student_loan';
          nextScholarshipWarning = false;
          events.push({
            id: createId(),
            age: nextAge,
            year: nextYear,
            title: 'Scholarship Revoked',
            message: `After two consecutive years below ${upkeepThreshold}%, ${uni.universityName} revoked your scholarship. Tuition for this year onward is covered by Student Loans ($${uni.tuitionPerYear.toLocaleString()}/yr).`,
            category: 'education',
            icon: '💳',
          });
        }
      } else {
        nextScholarshipWarning = false;
      }
    }

    // Accrue annual tuition onto studentDebt based on active/updated funding tier
    const addedDebt =
      nextFundingType === 'student_loan'
        ? uni.tuitionPerYear
        : nextFundingType === 'scholarship_partial'
          ? Math.round(uni.tuitionPerYear * 0.5)
          : 0;
    const nextStudentDebt = edu.studentDebt + addedDebt;

    if (isDismissed) {
      const dismissedEntry: SchoolHistoryEntry = {
        id: createId(),
        stage: 'university',
        stageLabel: uni.degreeTitle,
        schoolName: uni.universityName,
        startAge: edu.stageStartAge ?? nextAge - uni.year,
        endAge: nextAge,
        finalGrades: nextGrades,
        status: 'dismissed',
      };

      events.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: 'Academically Dismissed',
        message: `You failed to meet the ${UNIVERSITY_PASSING_GRADES}% academic standing requirement at ${uni.universityName} (${nextGrades}%) and were dismissed without a degree.`,
        category: 'education',
        icon: '📉',
      });
      combinedEffects = mergeStatEffects(combinedEffects, { happiness: -10, stress: 18 });

      return {
        education: {
          ...edu,
          currentStage: 'graduated',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: 'Academically Dismissed',
          grades: nextGrades,
          popularity: nextPopularity,
          history: [...edu.history, dismissedEntry],
          yearActions: resetActions,
          activities: [],
          disciplines: activityPass.updatedDisciplines,
          university: null,
          studentDebt: nextStudentDebt,
          academicProbationYears: 0,
          scholarshipWarningIssued: false,
        },
        events,
        statEffects: combinedEffects,
      };
    }

    // Check if completing Senior Year (Year 4 of 4)
    if (isFinalUniYear) {
      const gradeMeta = getLetterGradeMeta(nextGrades);
      const earnedHonors = nextGrades >= 90;
      const completedEntry: SchoolHistoryEntry = {
        id: createId(),
        stage: 'university',
        stageLabel: uni.degreeTitle,
        schoolName: uni.universityName,
        startAge: edu.stageStartAge ?? nextAge - 4,
        endAge: nextAge,
        finalGrades: nextGrades,
        status: 'graduated',
      };

      events.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: 'University Graduation!',
        message: `You graduated${earnedHonors ? ' With Honors' : ''} from ${uni.universityName} with a ${gradeMeta.letter} GPA (${nextGrades}%) and earned your ${uni.degreeTitle}!`,
        category: 'education',
        icon: '🎓',
      });

      combinedEffects = mergeStatEffects(combinedEffects, {
        smarts: 5,
        happiness: 8 + (earnedHonors ? 4 : 0),
      });

      return {
        education: {
          ...edu,
          currentStage: 'graduated',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: uni.degreeTitle,
          grades: nextGrades,
          popularity: nextPopularity,
          diplomas: [...edu.diplomas, uni.degreeTitle],
          history: [...edu.history, completedEntry],
          yearActions: resetActions,
          activities: [],
          disciplines: activityPass.updatedDisciplines,
          university: null,
          studentDebt: nextStudentDebt,
          academicProbationYears: 0,
          scholarshipWarningIssued: false,
        },
        events,
        statEffects: combinedEffects,
      };
    }

    // Advancing to next undergraduate year (Year 2, 3, or 4)
    const nextUniYear = uni.year + 1;
    const yearLabel = UNIVERSITY_YEAR_LABELS[nextUniYear] || `Year ${nextUniYear}`;

    return {
      education: {
        ...edu,
        yearInStage: nextUniYear,
        totalYearsInStage: uni.totalYears,
        gradeLevelLabel: `${yearLabel} • ${uni.majorName}`,
        grades: nextGrades,
        popularity: nextPopularity,
        yearActions: resetActions,
        activities: activityPass.updatedActivities,
        disciplines: activityPass.updatedDisciplines,
        university: {
          ...uni,
          year: nextUniYear,
          fundingType: nextFundingType,
        },
        studentDebt: nextStudentDebt,
        academicProbationYears: nextProbationYears,
        scholarshipWarningIssued: nextScholarshipWarning,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 6. Professional & Graduate School Progression (Medical, Law, Flight, etc.)
  if (edu.currentStage === 'professional_school' && edu.professionalSchool) {
    const prof = edu.professionalSchool;
    const gradeStep = computeAnnualAcademicProgress(character, 'professional_school');
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const nextGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0)
    );
    const nextPopularity = clamp(
      driftPopularity(edu.popularity, character.stats.looks, character.stats.happiness) +
        (combinedEffects.popularity ?? 0)
    );

    const isFinalProfYear = prof.year >= prof.totalYears;
    let nextFundingType: TuitionFunding = prof.fundingType;
    let nextScholarshipWarning = edu.scholarshipWarningIssued ?? false;
    let nextProbationYears = edu.academicProbationYears ?? 0;
    let isDismissed = false;

    if (nextGrades < PROFESSIONAL_PASSING_GRADES) {
      if (nextProbationYears >= 1 || isFinalProfYear) {
        isDismissed = true;
      } else {
        nextProbationYears = 1;
        events.push({
          id: createId(),
          age: nextAge,
          year: nextYear,
          title: 'Academic Probation Warning',
          message: `Your standing at ${prof.schoolName} dropped to ${nextGrades}% (below the ${PROFESSIONAL_PASSING_GRADES}% minimum). Improve your grades next year or face dismissal!`,
          category: 'education',
          icon: '⚠️',
        });
        combinedEffects = mergeStatEffects(combinedEffects, { happiness: -6, stress: 12 });
      }
    } else {
      nextProbationYears = 0;
    }

    const upkeepThreshold = SCHOLARSHIP_UPKEEP_THRESHOLDS[nextFundingType];
    if (!isDismissed && upkeepThreshold !== undefined) {
      if (nextGrades < upkeepThreshold) {
        if (!nextScholarshipWarning) {
          nextScholarshipWarning = true;
          events.push({
            id: createId(),
            age: nextAge,
            year: nextYear,
            title: 'Scholarship At Risk',
            message: `Your GPA (${nextGrades}%) dropped below the ${upkeepThreshold}% upkeep threshold at ${prof.schoolName}. Raise it next year or lose your scholarship!`,
            category: 'education',
            icon: '⚠️',
          });
        } else {
          nextFundingType = 'student_loan';
          nextScholarshipWarning = false;
          events.push({
            id: createId(),
            age: nextAge,
            year: nextYear,
            title: 'Scholarship Revoked',
            message: `After two consecutive years below ${upkeepThreshold}%, ${prof.schoolName} revoked your fellowship. Tuition is now billed to Student Loans ($${prof.tuitionPerYear.toLocaleString()}/yr).`,
            category: 'education',
            icon: '💳',
          });
        }
      } else {
        nextScholarshipWarning = false;
      }
    }

    const addedDebt =
      nextFundingType === 'student_loan'
        ? prof.tuitionPerYear
        : nextFundingType === 'scholarship_partial'
          ? Math.round(prof.tuitionPerYear * 0.5)
          : 0;
    const nextStudentDebt = edu.studentDebt + addedDebt;

    if (isDismissed) {
      const dismissedEntry: SchoolHistoryEntry = {
        id: createId(),
        stage: 'professional_school',
        stageLabel: prof.degreeAwarded,
        schoolName: prof.schoolName,
        startAge: edu.stageStartAge ?? nextAge - prof.year,
        endAge: nextAge,
        finalGrades: nextGrades,
        status: 'dismissed',
      };

      events.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: 'Academically Dismissed',
        message: `You failed to maintain the ${PROFESSIONAL_PASSING_GRADES}% minimum average at ${prof.schoolName} (${nextGrades}%) and were dismissed from the program.`,
        category: 'education',
        icon: '📉',
      });
      combinedEffects = mergeStatEffects(combinedEffects, { happiness: -10, stress: 18 });

      return {
        education: {
          ...edu,
          currentStage: 'graduated',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: 'Academically Dismissed',
          grades: nextGrades,
          popularity: nextPopularity,
          history: [...edu.history, dismissedEntry],
          yearActions: resetActions,
          activities: [],
          disciplines: activityPass.updatedDisciplines,
          professionalSchool: null,
          studentDebt: nextStudentDebt,
          academicProbationYears: 0,
          scholarshipWarningIssued: false,
        },
        events,
        statEffects: combinedEffects,
      };
    }

    // Check if completing final year
    if (isFinalProfYear) {
      const gradeMeta = getLetterGradeMeta(nextGrades);
      const earnedHonors = nextGrades >= 90;
      const completedEntry: SchoolHistoryEntry = {
        id: createId(),
        stage: 'professional_school',
        stageLabel: prof.degreeAwarded,
        schoolName: prof.schoolName,
        startAge: edu.stageStartAge ?? nextAge - prof.totalYears,
        endAge: nextAge,
        finalGrades: nextGrades,
        status: 'graduated',
      };

      events.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: `${prof.programName} Graduation!`,
        message: `You successfully completed ${prof.schoolName}${earnedHonors ? ' With Honors' : ''} with a ${gradeMeta.letter} average (${nextGrades}%) and earned your ${prof.degreeAwarded}!`,
        category: 'education',
        icon: '🎓',
      });

      combinedEffects = mergeStatEffects(combinedEffects, {
        smarts: 6,
        happiness: 10 + (earnedHonors ? 4 : 0),
      });

      return {
        education: {
          ...edu,
          currentStage: 'graduated',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: prof.degreeAwarded,
          grades: nextGrades,
          popularity: nextPopularity,
          diplomas: [...edu.diplomas, prof.degreeAwarded],
          history: [...edu.history, completedEntry],
          yearActions: resetActions,
          activities: [],
          disciplines: activityPass.updatedDisciplines,
          professionalSchool: null,
          studentDebt: nextStudentDebt,
          academicProbationYears: 0,
          scholarshipWarningIssued: false,
        },
        events,
        statEffects: combinedEffects,
      };
    }

    // Advancing to next professional year
    const nextProfYear = prof.year + 1;
    return {
      education: {
        ...edu,
        yearInStage: nextProfYear,
        totalYearsInStage: prof.totalYears,
        gradeLevelLabel: `Year ${nextProfYear} of ${prof.totalYears} • ${prof.programName}`,
        grades: nextGrades,
        popularity: nextPopularity,
        yearActions: resetActions,
        activities: activityPass.updatedActivities,
        disciplines: activityPass.updatedDisciplines,
        professionalSchool: {
          ...prof,
          year: nextProfYear,
          fundingType: nextFundingType,
        },
        studentDebt: nextStudentDebt,
        academicProbationYears: nextProbationYears,
        scholarshipWarningIssued: nextScholarshipWarning,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  // 7. Continuing within an active K-12 school stage
  if (
    edu.currentStage === 'elementary' ||
    edu.currentStage === 'middle_school' ||
    edu.currentStage === 'high_school'
  ) {
    const stageKey: ActiveSchoolStage = edu.currentStage;
    const config = SCHOOL_STAGE_CONFIG[stageKey];
    const yearInStage = nextAge - config.startAge + 1;
    const gradeLevelLabel = config.gradeLabelsByAge[nextAge] || edu.gradeLevelLabel;
    const gradeStep = computeAnnualAcademicProgress(character, stageKey);
    combinedEffects = mergeStatEffects(combinedEffects, gradeStep.paceEffects);
    const nextGrades = clamp(
      gradeStep.nextGrades + (combinedEffects.grades ?? 0) - missedPenalty
    );
    const nextPopularity = clamp(
      driftPopularity(edu.popularity, character.stats.looks, character.stats.happiness) +
        (combinedEffects.popularity ?? 0)
    );

    if (nextGrades < 50 && !edu.yearActions.studiedHard) {
      events.push({
        id: createId(),
        age: nextAge,
        year: nextYear,
        title: 'Academic Probation Warning',
        message: `Your report card came back with failing grades (${nextGrades}%). Your parents grounded you for two weeks and lectured you about taking school seriously!`,
        category: 'education',
        icon: '⚠️',
      });
      combinedEffects = mergeStatEffects(combinedEffects, { happiness: -6, parents: -5 });
    }

    return {
      education: {
        ...edu,
        yearInStage,
        totalYearsInStage: config.totalYears,
        gradeLevelLabel,
        grades: nextGrades,
        popularity: nextPopularity,
        yearActions: resetActions,
        activities: activityPass.updatedActivities,
        disciplines: activityPass.updatedDisciplines,
        disciplinaryStatus: 'none',
        disciplinaryDurationYears: 0,
        missedClassPenalty: 0,
      },
      events,
      statEffects: combinedEffects,
    };
  }

  return {
    education: {
      ...edu,
      yearActions: resetActions,
      activities: activityPass.updatedActivities,
      disciplines: activityPass.updatedDisciplines,
    },
    events,
    statEffects: combinedEffects,
  };
}

/**
 * Returns a modal notification payload if the character just hit a major school transition
 * (Elementary at 5, Middle at 11, High School at 14, High School Graduation at 18, or University Graduation).
 */
export function getSchoolMilestoneNotice(
  character: CharacterProfile
): SchoolMilestoneNotice | null {
  const { age, education: edu } = character;

  if (age === SCHOOL_STAGE_CONFIG.elementary.startAge && edu.currentStage === 'elementary') {
    const schoolName = edu.schoolName || `${character.city} Elementary School`;
    const gradeLevel = edu.gradeLevelLabel || 'Kindergarten';
    return {
      milestoneType: 'elementary',
      title: 'Enrolled in Elementary School!',
      subtitle: `Age ${age} • Elementary School (Ages 5–10)`,
      schoolName,
      gradeLevel,
      description: `You packed your backpack and officially started ${gradeLevel} at ${schoolName}! You can track your grades and join school clubs anytime in the School tab.`,
      icon: SCHOOL_STAGE_CONFIG.elementary.icon,
      grades: edu.grades,
      popularity: edu.popularity,
    };
  }

  if (age === SCHOOL_STAGE_CONFIG.middle_school.startAge && edu.currentStage === 'middle_school') {
    const schoolName = edu.schoolName || `${character.city} Middle School`;
    const gradeLevel = edu.gradeLevelLabel || '6th Grade';
    return {
      milestoneType: 'middle_school',
      title: 'Started Middle School!',
      subtitle: `Age ${age} • Middle School (Ages 11–13)`,
      schoolName,
      gradeLevel,
      description: `You completed Elementary School and moved up to ${gradeLevel} at ${schoolName}! Don't forget to rejoin your favorite clubs or try out for middle school sports teams.`,
      icon: SCHOOL_STAGE_CONFIG.middle_school.icon,
      grades: edu.grades,
      popularity: edu.popularity,
    };
  }

  if (age === SCHOOL_STAGE_CONFIG.high_school.startAge && edu.currentStage === 'high_school') {
    const schoolName = edu.schoolName || `${character.city} High School`;
    const gradeLevel = edu.gradeLevelLabel || '9th Grade (Freshman)';
    return {
      milestoneType: 'high_school',
      title: 'Started High School!',
      subtitle: `Age ${age} • High School (Ages 14–17)`,
      schoolName,
      gradeLevel,
      description: `You graduated from Middle School and began ${gradeLevel} at ${schoolName}! Varsity sports and high school societies are now open for tryouts.`,
      icon: SCHOOL_STAGE_CONFIG.high_school.icon,
      grades: edu.grades,
      popularity: edu.popularity,
    };
  }

  // Check if just graduated or dismissed from University / Professional School this year
  const lastHistoryItem = edu.history[edu.history.length - 1];
  if (
    edu.currentStage === 'graduated' &&
    lastHistoryItem &&
    lastHistoryItem.endAge === age &&
    lastHistoryItem.status === 'dismissed'
  ) {
    const isUniversity = lastHistoryItem.stage === 'university';
    const passingMin = isUniversity
      ? UNIVERSITY_PASSING_GRADES
      : PROFESSIONAL_PASSING_GRADES;
    return {
      milestoneType: isUniversity ? 'university_dismissal' : 'professional_dismissal',
      title: isUniversity ? 'Academically Dismissed' : 'Dismissed from Program',
      subtitle: `Academic Notice • Age ${age}`,
      schoolName: lastHistoryItem.schoolName,
      gradeLevel: lastHistoryItem.stageLabel,
      description: `Your GPA (${edu.grades}%) finished below the ${passingMin}% academic standing minimum at ${lastHistoryItem.schoolName}, so you were dismissed without a degree. You can pay down any student loan balance and take an Academic Prep Course in the School tab to rebuild your GPA and reapply.`,
      icon: '📉',
      grades: edu.grades,
      popularity: edu.popularity,
      isDismissal: true,
      studentDebt: edu.studentDebt,
    };
  }

  if (
    (edu.currentStage === 'university' || edu.currentStage === 'professional_school') &&
    (edu.academicProbationYears ?? 0) >= 1
  ) {
    const isUniversity = edu.currentStage === 'university';
    const passingMin = isUniversity
      ? UNIVERSITY_PASSING_GRADES
      : PROFESSIONAL_PASSING_GRADES;
    return {
      milestoneType: 'academic_probation',
      title: 'Academic Probation Warning!',
      subtitle: `Academic Warning • Age ${age}`,
      schoolName:
        edu.schoolName ||
        edu.university?.universityName ||
        edu.professionalSchool?.schoolName ||
        'Higher Education',
      gradeLevel: edu.gradeLevelLabel || 'Academic Probation',
      description: `Your average (${edu.grades}%) slipped below the ${passingMin}% minimum passing standard. Raise your grades before next Age Up (Study Harder, Ask for Tutor, or switch Study Pace to Grind) or you will be dismissed without a degree!`,
      icon: '⚠️',
      grades: edu.grades,
      popularity: edu.popularity,
      isWarning: true,
      studentDebt: edu.studentDebt,
    };
  }

  if (
    edu.currentStage === 'graduated' &&
    lastHistoryItem &&
    lastHistoryItem.stage === 'professional_school' &&
    lastHistoryItem.endAge === age &&
    lastHistoryItem.status === 'graduated'
  ) {
    return {
      milestoneType: 'professional_graduation',
      title: 'Professional Graduation!',
      subtitle: `Class of ${character.birthYear + age} • Age ${age}`,
      schoolName: lastHistoryItem.schoolName,
      gradeLevel: lastHistoryItem.stageLabel,
      description: `Congratulations! You completed your specialized training at ${lastHistoryItem.schoolName} and earned your ${lastHistoryItem.stageLabel}!`,
      icon: '🎓',
      grades: edu.grades,
      popularity: edu.popularity,
      isGraduation: true,
      diplomaEarned: lastHistoryItem.stageLabel,
    };
  }

  if (
    edu.currentStage === 'graduated' &&
    lastHistoryItem &&
    lastHistoryItem.stage === 'university' &&
    lastHistoryItem.endAge === age &&
    lastHistoryItem.status === 'graduated'
  ) {
    return {
      milestoneType: 'university_graduation',
      title: 'University Graduation!',
      subtitle: `Class of ${character.birthYear + age} • Age ${age}`,
      schoolName: lastHistoryItem.schoolName,
      gradeLevel: lastHistoryItem.stageLabel,
      description: `Congratulations! You walked across the stage and graduated from ${lastHistoryItem.schoolName} with your ${lastHistoryItem.stageLabel}!`,
      icon: '🎓',
      grades: edu.grades,
      popularity: edu.popularity,
      isGraduation: true,
      diplomaEarned: lastHistoryItem.stageLabel,
    };
  }

  if (age === 18 && edu.currentStage === 'graduated') {
    const lastHighSchool =
      [...edu.history].reverse().find((h) => h.stage === 'high_school')?.schoolName ||
      `${character.city} High School`;
    const diploma = edu.diplomas[edu.diplomas.length - 1] || 'High School Diploma';
    return {
      milestoneType: 'high_school_graduation',
      title: 'High School Graduation!',
      subtitle: `Class of ${character.birthYear + age} • Age ${age}`,
      schoolName: lastHighSchool,
      gradeLevel: 'High School Graduate',
      description: `Congratulations! You tossed your cap in the air and graduated from ${lastHighSchool}! Would you like to apply for university now or take some time to explore?`,
      icon: '🎓',
      grades: edu.grades,
      popularity: edu.popularity,
      isGraduation: true,
      diplomaEarned: diploma,
    };
  }

  return null;
}

// ============================================================================
// MODULE 3.2: STUDENT ACTIONS ENGINE
// ============================================================================

export interface StudentActionResult {
  character: CharacterProfile;
  outcome: ActionOutcomeNotice;
}

/**
 * 1. Study Harder: Boosts Grades (+6% to +12%) and Smarts (+1 to +3),
 * with slight study stress (-3 to -5 Happiness). 1x per year.
 */
export function performStudyHarder(character: CharacterProfile): StudentActionResult {
  const { education: edu, age, birthYear } = character;

  const rawEffects: StatEffects = {
    grades: randomInt(6, 10),
    smarts: randomInt(1, 2),
    happiness: -randomInt(4, 6),
    stress: 6,
  };

  const narratives: Record<ActiveSchoolStage | 'university', string[]> = {
    elementary: [
      'You spent extra afternoon hours practicing spelling words and reading storybooks. Your teacher put a gold star on your notebook!',
      'You double-checked all your math worksheets and finished your reading log ahead of everyone else in class.',
    ],
    middle_school: [
      'You stayed focused after school, organized your study flashcards, and finished your science project early.',
      'You reviewed your textbook chapters twice and aced your weekly pop quizzes!',
    ],
    high_school: [
      'You locked yourself in your room with highlighters and past exam papers, cramming late into the evening.',
      'You spent hours in the school library reviewing lecture notes and preparing for upcoming midterms.',
    ],
    university: [
      'You camped out in the university library with espresso and lecture slides, mastering every topic before finals week!',
      'You attended professor office hours, completed extra lab assignments, and aced your midterms!',
    ],
  };

  const stageKey: ActiveSchoolStage | 'university' =
    edu.currentStage === 'elementary' ||
    edu.currentStage === 'middle_school' ||
    edu.currentStage === 'high_school' ||
    edu.currentStage === 'university'
      ? edu.currentStage
      : 'elementary';

  const message = pickRandom(narratives[stageKey]);

  const { character: updated, applied } = applyEffects(character, rawEffects);

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: 'Studied Harder',
    message,
    category: 'education',
    icon: '📖',
  };

  return {
    character: {
      ...updated,
      education: {
        ...updated.education,
        yearActions: {
          ...updated.education.yearActions,
          studiedHard: true,
        },
      },
      timeline: [...updated.timeline, journalEvent],
    },
    outcome: {
      title: 'Studied Harder!',
      subtitle: `${edu.schoolName || 'School'} • ${edu.gradeLevelLabel || ''}`,
      message,
      icon: '📖',
      appliedEffects: applied,
    },
  };
}

/**
 * 2. Slack Off / Cut Class (or Campus Party in University):
 * Drops Grades (-8% to -14%), boosts Happiness (+4 to +8) and Popularity (+2% to +5%).
 */
export function performSlackOff(character: CharacterProfile): StudentActionResult {
  const { education: edu, age, birthYear } = character;
  const isUniversity = edu.currentStage === 'university';
  const caughtByTeacher = !isUniversity && chance(0.35);

  const rawEffects: StatEffects = {
    grades: -randomInt(8, 14),
    happiness: caughtByTeacher ? randomInt(1, 3) : randomInt(4, 8),
    popularity: randomInt(2, 5),
    ...(caughtByTeacher ? { parents: -randomInt(4, 7) } : {}),
  };

  const message = isUniversity
    ? `You skipped morning lectures to hang out on the campus quad and party with classmates late into the night. Your GPA took a hit, but you had an unforgettable time!`
    : caughtByTeacher
    ? `You doodled in your notebook, passed notes to classmates, and blew off your homework. Unfortunately, your teacher caught you slacking and called your parents!`
    : `You kicked back, ignored your homework assignments, and goofed around with classmates all week. Your grades slipped, but you had a blast!`;

  const { character: updated, applied } = applyEffects(character, rawEffects);

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: isUniversity
      ? 'Skipped Lectures & Partied'
      : caughtByTeacher
      ? 'Caught Slacking Off!'
      : 'Slacked Off in Class',
    message,
    category: 'education',
    icon: isUniversity ? '🎉' : caughtByTeacher ? '🚨' : '😴',
  };

  return {
    character: {
      ...updated,
      education: {
        ...updated.education,
        yearActions: {
          ...updated.education.yearActions,
          slackedOff: true,
        },
      },
      timeline: [...updated.timeline, journalEvent],
    },
    outcome: {
      title: isUniversity
        ? 'Campus Party & Skipped Lectures!'
        : caughtByTeacher
        ? 'Caught Slacking Off!'
        : 'Slacked Off!',
      subtitle: caughtByTeacher
        ? 'Teacher Called Home • Detention Warning'
        : `${edu.schoolName || 'Campus'} • Social Vibes`,
      message,
      icon: isUniversity ? '🎉' : caughtByTeacher ? '🚨' : '😴',
      appliedEffects: applied,
    },
  };
}

/**
 * 3. Ask Parents for a Private Tutor:
 * Respects the $0 under-18 rule — parents evaluate the request based on their
 * family wealth tier and their relationship with the player.
 */
export function performAskForTutor(character: CharacterProfile): StudentActionResult {
  const { parents, age, birthYear, city } = character;

  const baseChanceByWealth: Record<typeof parents.wealth, number> = {
    wealthy: 0.9,
    comfortable: 0.75,
    modest: 0.45,
    struggling: 0.15,
  };

  const avgRelationship =
    (parents.father.relationship + parents.mother.relationship) / 2;
  const relBonus =
    avgRelationship >= 80 ? 0.15 : avgRelationship < 40 ? -0.2 : 0;

  const approvalChance = Math.min(
    0.96,
    Math.max(0.05, baseChanceByWealth[parents.wealth] + relBonus)
  );
  const isApproved = chance(approvalChance);

  if (isApproved) {
    const rawEffects: StatEffects = {
      grades: randomInt(10, 15),
      smarts: randomInt(2, 3),
      parents: 3,
      happiness: 2,
    };

    const approvalMessages: Record<typeof parents.wealth, string> = {
      wealthy: `Your parents gladly hired one of ${city}'s top private tutors! "Only the finest education for our child," they beamed.`,
      comfortable: `Your parents agreed right away and paid for a private tutor to work with you twice a week after school.`,
      modest: `Your parents reworked the monthly family budget to pay for a weekend tutor: "We're proud of you for caring about your grades!"`,
      struggling: `Money is very tight at home, but your parents pooled their savings to pay for tutoring: "Your future comes first, sweetheart."`,
    };

    const message = approvalMessages[parents.wealth];
    const { character: updated, applied } = applyEffects(character, rawEffects);

    const journalEvent: LifeEvent = {
      id: createId(),
      age,
      year: birthYear + age,
      title: 'Parents Paid for a Private Tutor',
      message,
      category: 'education',
      icon: '👨‍🏫',
    };

    return {
      character: {
        ...updated,
        education: {
          ...updated.education,
          yearActions: {
            ...updated.education.yearActions,
            askedForTutor: true,
          },
        },
        timeline: [...updated.timeline, journalEvent],
      },
      outcome: {
        title: 'Tutor Approved!',
        subtitle: `Paid by ${parents.father.firstName} & ${parents.mother.firstName} (${parents.wealth} family)`,
        message,
        icon: '👨‍🏫',
        appliedEffects: applied,
      },
    };
  }

  // Denied
  const rawEffects: StatEffects = {
    happiness: -4,
    parents: -2,
  };

  const denialMessage =
    parents.wealth === 'struggling' || parents.wealth === 'modest'
      ? `Your parents sighed softly: "We wish we could afford a private tutor right now, honey, but bills are too tight this year. Do your best with your school books."`
      : avgRelationship < 45
      ? `Your parents crossed their arms: "We aren't spending money on a tutor when you barely listen to us at home. Open your textbook and study yourself!"`
      : `Your parents shook their heads: "You don't need an expensive private tutor—just pay closer attention in class and ask your teacher for help!"`;

  const { character: updated, applied } = applyEffects(character, rawEffects);

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: 'Tutor Request Refused',
    message: denialMessage,
    category: 'education',
    icon: '🙅',
  };

  return {
    character: {
      ...updated,
      education: {
        ...updated.education,
        yearActions: {
          ...updated.education.yearActions,
          askedForTutor: true,
        },
      },
      timeline: [...updated.timeline, journalEvent],
    },
    outcome: {
      title: 'Parents Refused Tutor',
      subtitle: `${parents.father.firstName} & ${parents.mother.firstName} said no`,
      message: denialMessage,
      icon: '🙅',
      appliedEffects: applied,
    },
  };
}

/**
 * 4. Drop Out of High School (Age 16+) or University:
 * If in High School: sets status to 'dropped_out', occupation 'High School Dropout'.
 * If in University: leaves university early while preserving High School Diploma.
 */
export function performDropOut(character: CharacterProfile): StudentActionResult {
  const { education: edu, age, birthYear, city } = character;
  const isUniversity = edu.currentStage === 'university';
  const schoolName =
    edu.schoolName ||
    edu.university?.universityName ||
    `${city} ${isUniversity ? 'University' : 'High School'}`;

  const rawEffects: StatEffects = {
    parents: isUniversity ? -randomInt(12, 22) : -randomInt(28, 40),
    happiness: -randomInt(4, 10),
    stress: -10,
  };

  const { character: updated, applied } = applyEffects(character, rawEffects);

  if (isUniversity) {
    const uniDropoutEntry: SchoolHistoryEntry = {
      id: createId(),
      stage: 'university',
      stageLabel: edu.university?.degreeTitle || 'University',
      schoolName,
      startAge: edu.stageStartAge ?? age,
      endAge: age,
      finalGrades: edu.grades,
      status: 'dropped_out',
    };

    const message = `You withdrew from ${schoolName} at age ${age} before completing your degree.`;
    const journalEvent: LifeEvent = {
      id: createId(),
      age,
      year: birthYear + age,
      title: 'Dropped Out of University',
      message,
      category: 'education',
      icon: '🚪',
    };

    return {
      character: {
        ...updated,
        occupation: 'Unemployed',
        education: {
          ...updated.education,
          currentStage: 'graduated',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: 'High School Graduate',
          activities: [],
          university: null,
          history: [...updated.education.history, uniDropoutEntry],
        },
        timeline: [...updated.timeline, journalEvent],
      },
      outcome: {
        title: 'Left University',
        subtitle: `Withdrew from ${schoolName} at Age ${age}`,
        message,
        icon: '🚪',
        appliedEffects: applied,
      },
    };
  }

  const dropoutHistoryEntry: SchoolHistoryEntry = {
    id: createId(),
    stage: 'high_school',
    stageLabel: SCHOOL_STAGE_CONFIG.high_school.label,
    schoolName,
    startAge: edu.stageStartAge ?? SCHOOL_STAGE_CONFIG.high_school.startAge,
    endAge: age,
    finalGrades: edu.grades,
    status: 'dropped_out',
  };

  const message = `You packed up your locker and officially dropped out of ${schoolName} at age ${age}. Your parents were heartbroken and furious when they got the call from the principal's office.`;

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: 'Dropped Out of High School',
    message,
    category: 'education',
    icon: '🚪',
  };

    return {
      character: {
        ...updated,
        occupation: 'High School Dropout',
        education: {
          ...updated.education,
          currentStage: 'dropped_out',
          schoolName: null,
          stageStartAge: null,
          yearInStage: 0,
          totalYearsInStage: 0,
          gradeLevelLabel: 'High School Dropout',
          activities: [],
          history: [...updated.education.history, dropoutHistoryEntry],
        },
        timeline: [...updated.timeline, journalEvent],
      },
      outcome: {
        title: 'Dropped Out of School',
        subtitle: `Left ${schoolName} at Age ${age}`,
        message,
        icon: '🚪',
        appliedEffects: applied,
      },
    };
}

/**
 * Expels the character from active university or professional school enrollment
 * following a qualifying criminal conviction (adult felony, probation, or imprisonment).
 * Preserves earned diplomas and accumulated studentDebt.
 */
export function expelFromHigherEducationForCrime(
  character: CharacterProfile,
  crimeTitle: string,
  outcome: 'imprisoned' | 'probation' | 'fined',
): {
  character: CharacterProfile;
  expelled: boolean;
  expelledFromSchool: string | null;
} {
  const edu = character.education;
  if (!edu) {
    return { character, expelled: false, expelledFromSchool: null };
  }

  const isUniversity = edu.currentStage === 'university' && edu.university !== null;
  const isProf = edu.currentStage === 'professional_school' && edu.professionalSchool !== null;
  if (!isUniversity && !isProf) {
    return { character, expelled: false, expelledFromSchool: null };
  }

  const { age, birthYear, city } = character;
  const schoolName = isUniversity
    ? edu.university?.universityName || edu.schoolName || `${city} University`
    : edu.professionalSchool?.schoolName || edu.schoolName || `${city} Graduate School`;
  const stageLabel = isUniversity
    ? edu.university?.degreeTitle || 'University'
    : edu.professionalSchool?.programName || 'Professional School';

  const expelledEntry: SchoolHistoryEntry = {
    id: createId(),
    stage: isUniversity ? 'university' : 'professional_school',
    stageLabel,
    schoolName,
    startAge: edu.stageStartAge ?? age,
    endAge: age,
    finalGrades: edu.grades,
    status: 'expelled',
  };

  const verdictPhrase =
    outcome === 'imprisoned'
      ? 'prison sentence'
      : outcome === 'probation'
        ? 'probation sentence'
        : 'felony conviction';
  const message = `${schoolName} immediately expelled you from your ${stageLabel} program following your ${verdictPhrase} for ${crimeTitle}.`;
  const expelEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: isUniversity ? 'Expelled from University' : 'Expelled from Graduate School',
    message,
    category: 'education',
    icon: '🚫',
  };

  const hasCollegeDegree = edu.diplomas.some(
    (d) =>
      d.startsWith('B.') ||
      d.toLowerCase().includes('bachelor') ||
      d.toLowerCase().includes('degree'),
  );

  const expelledStage: 'university' | 'professional_school' = isUniversity
    ? 'university'
    : 'professional_school';
  const prevExpelledStages = edu.expelledFromStages ?? [];
  const nextExpelledStages = prevExpelledStages.includes(expelledStage)
    ? prevExpelledStages
    : [...prevExpelledStages, expelledStage];

  return {
    character: {
      ...character,
      education: {
        ...edu,
        currentStage: 'graduated',
        schoolName: null,
        stageStartAge: null,
        yearInStage: 0,
        totalYearsInStage: 0,
        gradeLevelLabel: isUniversity
          ? 'Expelled from University'
          : hasCollegeDegree
            ? 'Expelled from Graduate School'
            : 'High School Graduate',
        popularity: clamp(edu.popularity - 25),
        activities: [],
        university: null,
        professionalSchool: null,
        disciplinaryStatus: 'none',
        disciplinaryDurationYears: 0,
        missedClassPenalty: 0,
        expelledFromStages: nextExpelledStages,
        history: [...edu.history, expelledEntry],
      },
      timeline: [...character.timeline, expelEvent],
    },
    expelled: true,
    expelledFromSchool: schoolName,
  };
}

export interface EducationCrimeConsequenceResult {
  character: CharacterProfile;
  decision: EducationConsequenceDecision;
  applied: boolean;
  disposition: 'none' | 'warning' | 'probation' | 'suspended' | 'expelled';
  expelledFromSchool: string | null;
}

/**
 * Integrates Phase 1 `evaluateEducationConsequence()` into education state with per-case
 * idempotency: handles K-12 detention/suspension (`missedClassPenalty`, compulsory progression
 * intact) and higher-ed conduct warning, disciplinary probation, 1-year suspension, or expulsion.
 */
export function applyEducationCrimeConsequence(
  character: CharacterProfile,
  pendingCase: Pick<PendingCourtCase, 'id' | 'crimeId' | 'offenseClass' | 'jurisdiction' | 'title'>,
  outcome: CrimeOutcomeStatus,
  exposure: CrimeExposureLevel,
): EducationCrimeConsequenceResult {
  const decision = evaluateEducationConsequence(character, pendingCase, outcome, exposure);
  const edu = character.education;

  if (!edu || edu.lastCrimeConsequenceCaseId === pendingCase.id || decision.action === 'none') {
    return {
      character,
      decision,
      applied: false,
      disposition: 'none',
      expelledFromSchool: null,
    };
  }

  if (decision.action === 'expelled') {
    const verdictArg: 'imprisoned' | 'probation' | 'fined' =
      outcome === 'imprisoned'
        ? 'imprisoned'
        : outcome === 'probation'
          ? 'probation'
          : 'fined';
    const expelledRes = expelFromHigherEducationForCrime(
      character,
      pendingCase.title,
      verdictArg,
    );
    return {
      character: expelledRes.expelled
        ? {
            ...expelledRes.character,
            education: {
              ...expelledRes.character.education,
              lastCrimeConsequenceCaseId: pendingCase.id,
            },
          }
        : expelledRes.character,
      decision,
      applied: expelledRes.expelled,
      disposition: expelledRes.expelled ? 'expelled' : 'none',
      expelledFromSchool: expelledRes.expelledFromSchool,
    };
  }

  const nextPopularity = clamp(edu.popularity + decision.popularityDelta);
  const nextActivities = decision.dropActivities ? [] : edu.activities;
  const nextMissedClassPenalty = Math.max(
    edu.missedClassPenalty ?? 0,
    decision.missedClassPenalty,
  );
  const nextDisciplinaryStatus =
    decision.action === 'detention'
      ? 'warning'
      : decision.action === 'k12_suspension'
        ? 'suspended'
        : decision.action;

  const schoolName = edu.schoolName || `${character.city} School`;
  const eventId = `${pendingCase.id}-edu-discipline`;
  const eventTitle =
    decision.action === 'detention'
      ? 'School Detention Issued'
      : decision.action === 'k12_suspension'
        ? 'School Suspension'
        : decision.action === 'suspended'
          ? 'Academic Suspension'
          : decision.action === 'probation'
            ? 'Academic Disciplinary Probation'
            : 'Campus Conduct Warning';
  const eventMessage =
    decision.reason ||
    `${schoolName} issued a disciplinary action following ${pendingCase.title}.`;

  const nextTimeline = character.timeline.some((e) => e.id === eventId)
    ? character.timeline
    : [
        ...character.timeline,
        {
          id: eventId,
          age: character.age,
          year: character.birthYear + character.age,
          title: eventTitle,
          message: eventMessage,
          category: 'education' as const,
          icon: decision.action === 'suspended' || decision.action === 'k12_suspension' ? '⏸️' : '⚠️',
        },
      ];

  const mappedDisposition: EducationCrimeConsequenceResult['disposition'] =
    decision.action === 'detention' || decision.action === 'warning'
      ? 'warning'
      : decision.action === 'k12_suspension' || decision.action === 'suspended'
        ? 'suspended'
        : 'probation';

  return {
    character: {
      ...character,
      education: {
        ...edu,
        popularity: nextPopularity,
        activities: nextActivities,
        disciplinaryStatus: nextDisciplinaryStatus,
        disciplinaryDurationYears:
          decision.suspensionYears > 0
            ? Math.max(edu.disciplinaryDurationYears ?? 0, decision.suspensionYears)
            : edu.disciplinaryDurationYears ?? 0,
        missedClassPenalty: nextMissedClassPenalty,
        lastCrimeConsequenceCaseId: pendingCase.id,
      },
      timeline: nextTimeline,
    },
    decision,
    applied: true,
    disposition: mappedDisposition,
    expelledFromSchool: null,
  };
}

// ============================================================================
// MODULE 3.3: EXTRACURRICULARS & DISCIPLINE PIPELINE ENGINE
// ============================================================================

export function joinOrTryoutActivity(
  character: CharacterProfile,
  templateId: string
): StudentActionResult {
  const { education: edu, age, birthYear, parents } = character;
  const template = getActivityTemplateById(templateId);

  if (!template || edu.activities.length >= MAX_CONCURRENT_ACTIVITIES) {
    return {
      character,
      outcome: {
        title: 'Schedule Full',
        message: `You can only participate in up to ${MAX_CONCURRENT_ACTIVITIES} extracurricular activities at the same time.`,
        icon: '📅',
        appliedEffects: {},
      },
    };
  }

  const disciplineRec = edu.disciplines[template.disciplineId];
  const priorYears = disciplineRec?.totalYears ?? 0;
  const hadPriorLeadership =
    disciplineRec && disciplineRec.highestRole !== 'member';

  let passedTryout = true;
  if (template.requiresTryout && template.requiredStat && template.minStatValue) {
    const playerStat = character.stats[template.requiredStat];
    const scoutingBonus = priorYears > 0 ? 18 + Math.min(12, priorYears * 3) : 0;
    const leadershipBonus = hadPriorLeadership ? 8 : 0;
    const effectiveScore = playerStat + scoutingBonus + leadershipBonus + randomInt(-5, 8);
    passedTryout = effectiveScore >= template.minStatValue;
  }

  if (!passedTryout) {
    const rawEffects: StatEffects = { happiness: -4 };
    const { character: updated, applied } = applyEffects(character, rawEffects);

    const failMsg = `You tried out for ${template.name}, but didn't quite make the final roster this time. Raise your ${template.requiredStat?.toUpperCase()} or prior experience and try again!`;

    const journalEvent: LifeEvent = {
      id: createId(),
      age,
      year: birthYear + age,
      title: `Cut from ${template.name} Tryouts`,
      message: failMsg,
      category: 'education',
      icon: template.icon,
    };

    return {
      character: {
        ...updated,
        timeline: [...updated.timeline, journalEvent],
      },
      outcome: {
        title: "Didn't Make the Cut",
        subtitle: `${template.name} Tryouts`,
        message: failMsg,
        icon: '📋',
        appliedEffects: applied,
      },
    };
  }

  const rawEffects: StatEffects = {
    happiness: 4,
    popularity: template.requiresTryout ? 4 : 2,
  };
  const { character: updated, applied } = applyEffects(character, rawEffects);

  const newActivity: ActiveExtracurricular = {
    activityId: template.id,
    disciplineId: template.disciplineId,
    name: template.name,
    category: template.category,
    icon: template.icon,
    joinedAge: age,
    yearsInClub: 1,
    role: 'member',
    leaderTitle: template.leaderTitle,
    practicedThisYear: false,
  };

  const scoutingNote =
    priorYears > 0
      ? ` The coach immediately recognized your ${priorYears} ${priorYears === 1 ? 'year' : 'years'} of prior ${disciplineRec.label} experience!`
      : '';

  const gearNote =
    template.category === 'athletics'
      ? parents.wealth === 'wealthy' || parents.wealth === 'comfortable'
        ? ' Your parents bought you brand-new equipment for the season.'
        : ' The school athletic department provided you with team gear for the season.'
      : '';

  const joinMsg = template.requiresTryout
    ? `You crushed the tryouts and made the roster for ${template.name}!${scoutingNote}${gearNote}`
    : `You officially signed up and joined ${template.name}!${scoutingNote}`;

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: `Joined ${template.name}`,
    message: joinMsg,
    category: 'education',
    icon: template.icon,
  };

  return {
    character: {
      ...updated,
      education: {
        ...updated.education,
        activities: [...updated.education.activities, newActivity],
      },
      timeline: [...updated.timeline, journalEvent],
    },
    outcome: {
      title: template.requiresTryout ? 'Made the Roster!' : 'Club Joined!',
      subtitle:
        priorYears > 0
          ? `${template.name} • Scouting Bonus Applied (${priorYears} yrs exp)`
          : `${template.name} • ${edu.schoolName || 'School'}`,
      message: joinMsg,
      icon: template.icon,
      appliedEffects: applied,
    },
  };
}

export function practiceActivity(
  character: CharacterProfile,
  activityId: string
): StudentActionResult {
  const { education: edu, age, birthYear } = character;
  const act = edu.activities.find((a) => a.activityId === activityId);
  const template = getActivityTemplateById(activityId);

  if (!act || !template || act.practicedThisYear) {
    return {
      character,
      outcome: {
        title: 'Already Practiced',
        message: 'You have already completed extra practice for this activity this year.',
        icon: '⏳',
        appliedEffects: {},
      },
    };
  }

  const disciplineRec = edu.disciplines[act.disciplineId];
  const totalTrackYears = (disciplineRec?.totalYears ?? 0) + act.yearsInClub;

  const promotedDuringPractice =
    act.role === 'member' &&
    (act.yearsInClub >= 2 || totalTrackYears >= 2) &&
    chance(0.28);

  const rawEffects: StatEffects = mergeStatEffects(
    template.practiceEffects,
    promotedDuringPractice ? { popularity: 5, happiness: 4 } : {}
  );

  const { character: updated, applied } = applyEffects(character, rawEffects);

  const updatedActivities = updated.education.activities.map((item) =>
    item.activityId === activityId
      ? {
          ...item,
          practicedThisYear: true,
          role: promotedDuringPractice ? template.leaderRole : item.role,
        }
      : item
  );

  const updatedDisciplines = { ...updated.education.disciplines };
  if (promotedDuringPractice && updatedDisciplines[act.disciplineId]) {
    updatedDisciplines[act.disciplineId] = {
      ...updatedDisciplines[act.disciplineId],
      highestRole: template.leaderRole,
    };
  }

  const message = promotedDuringPractice
    ? `You put in extra hours at ${act.name} practice. Everyone was so impressed by your leadership and work ethic that you were named ${template.leaderTitle}!`
    : act.category === 'athletics'
    ? `You stayed late after school running drills and conditioning with ${act.name}. Your skills and stamina improved!`
    : act.category === 'academics'
    ? `You spent extra afternoon sessions preparing and sharpening your skills with ${act.name}.`
    : `You rehearsed your routines and polished your craft with ${act.name}.`;

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: promotedDuringPractice
      ? `Promoted to ${template.leaderTitle} (${act.name})!`
      : `Practiced with ${act.name}`,
    message,
    category: 'education',
    icon: promotedDuringPractice ? '🏅' : act.icon,
  };

  return {
    character: {
      ...updated,
      education: {
        ...updated.education,
        activities: updatedActivities,
        disciplines: updatedDisciplines,
      },
      timeline: [...updated.timeline, journalEvent],
    },
    outcome: {
      title: promotedDuringPractice
        ? `Promoted to ${template.leaderTitle}!`
        : `${act.name} Practice`,
      subtitle: `${edu.schoolName || 'School'} • Track Experience: ${totalTrackYears} yrs`,
      message,
      icon: promotedDuringPractice ? '🏅' : act.icon,
      appliedEffects: applied,
    },
  };
}

export function quitActivity(
  character: CharacterProfile,
  activityId: string
): StudentActionResult {
  const { education: edu, age, birthYear } = character;
  const act = edu.activities.find((a) => a.activityId === activityId);

  if (!act) {
    return {
      character,
      outcome: {
        title: 'Not Enrolled',
        message: 'You are not currently in that activity.',
        icon: 'ℹ️',
        appliedEffects: {},
      },
    };
  }

  const message = `You decided to step away and quit ${act.name}.`;
  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: `Left ${act.name}`,
    message,
    category: 'education',
    icon: act.icon,
  };

  return {
    character: {
      ...character,
      education: {
        ...edu,
        activities: edu.activities.filter((a) => a.activityId !== activityId),
      },
      timeline: [...character.timeline, journalEvent],
    },
    outcome: {
      title: `Left ${act.name}`,
      subtitle: 'Schedule Slot Freed',
      message,
      icon: act.icon,
      appliedEffects: {},
    },
  };
}

// ============================================================================
// MODULE 3.4: UNIVERSITY ADMISSIONS, SCHOLARSHIPS & TUITION ENGINE
// ============================================================================

export interface MajorEligibilityCheck {
  isAdmissible: boolean;
  hasDisciplineBonus: boolean;
  disciplineYears: number;
  qualifiesMeritScholarship: boolean;
  qualifiesPartialScholarship: boolean;
  qualifiesAthleticScholarship: boolean;
  meritScholarshipApprovalChance: number;
  alreadyEarned?: boolean;
  reasonIfIneligible?: string;
}

/**
 * Evaluates whether the character meets admissions requirements for a University Major,
 * and whether they qualify for a 50% Partial Merit, competitive 100% Full Merit, or Athletic Scholarship.
 */
export function evaluateMajorEligibility(
  character: CharacterProfile,
  major: UniversityMajor
): MajorEligibilityCheck {
  const { education: edu, stats } = character;
  const hasHSDiploma = (edu.diplomas || []).some((d) =>
    d.toLowerCase().includes('high school diploma')
  );
  const alreadyEarned = (edu.diplomas || []).includes(major.degreeTitle);

  const discYears = major.disciplineId
    ? edu.disciplines[major.disciplineId]?.totalYears ?? 0
    : 0;
  const hasDisciplineBonus = discYears >= 2;
  const bonus = hasDisciplineBonus ? 10 : 0;

  const effectiveGrades = edu.grades + bonus;
  const effectiveSmarts = stats.smarts + bonus;
  const meetsGrades = effectiveGrades >= major.minGrades;
  const meetsSmarts = effectiveSmarts >= major.minSmarts;
  const meetsHealth = !major.minHealth || stats.health + bonus >= major.minHealth;
  const criminalAdmissionsBlock = getCriminalHigherEdAdmissionsBlock(character);

  const isAdmissible =
    !criminalAdmissionsBlock &&
    hasHSDiploma &&
    !alreadyEarned &&
    meetsGrades &&
    meetsSmarts &&
    meetsHealth;

  let reasonIfIneligible: string | undefined;
  if (criminalAdmissionsBlock) {
    reasonIfIneligible = criminalAdmissionsBlock;
  } else if (alreadyEarned) {
    reasonIfIneligible = 'Degree Already Earned';
  } else if (!hasHSDiploma) {
    reasonIfIneligible = 'Requires High School Diploma';
  } else if (!meetsGrades) {
    reasonIfIneligible = `Requires ${major.minGrades}% Grades`;
  } else if (!meetsSmarts) {
    reasonIfIneligible = `Requires ${major.minSmarts} Smarts`;
  } else if (!meetsHealth) {
    reasonIfIneligible = `Requires ${major.minHealth} Health`;
  }

  const hasDistinction = Object.values(edu.disciplines || {}).some(
    (d) => d.highestRole !== 'member' || d.trophiesWon > 0
  );

  const qualifiesPartialScholarship =
    isAdmissible && edu.grades >= 86 && stats.smarts >= 75;

  const qualifiesMeritScholarship =
    isAdmissible &&
    edu.grades >= 93 &&
    stats.smarts >= 85 &&
    (hasDisciplineBonus || hasDistinction || edu.grades >= 96);

  const meritScholarshipApprovalChance = qualifiesMeritScholarship
    ? Math.min(
        0.92,
        Number(
          (
            0.55 +
            (edu.grades >= 96 ? 0.15 : 0) +
            (stats.smarts >= 92 ? 0.1 : 0) +
            (hasDistinction ? 0.15 : 0)
          ).toFixed(2)
        )
      )
    : 0;

  const soccerRec = edu.disciplines.soccer;
  const bballRec = edu.disciplines.basketball;
  const qualifiesAthleticScholarship =
    isAdmissible &&
    stats.health >= 72 &&
    edu.grades >= 68 &&
    ((soccerRec &&
      (soccerRec.highestRole === 'captain' ||
        (soccerRec.totalYears >= 4 && soccerRec.trophiesWon >= 1))) ||
      (bballRec &&
        (bballRec.highestRole === 'captain' ||
          (bballRec.totalYears >= 4 && bballRec.trophiesWon >= 1))));

  return {
    isAdmissible,
    hasDisciplineBonus,
    disciplineYears: discYears,
    qualifiesMeritScholarship,
    qualifiesPartialScholarship,
    qualifiesAthleticScholarship,
    meritScholarshipApprovalChance,
    alreadyEarned,
    reasonIfIneligible,
  };
}

export interface UniversityEnrollmentResult {
  character: CharacterProfile;
  outcome: ActionOutcomeNotice;
  enrolled: boolean;
}

/**
 * Enrolls the character in a 4-year undergraduate degree program with the chosen
 * funding method ('scholarship', 'scholarship_partial', 'parents', or 'student_loan').
 */
export function enrollInUniversity(
  character: CharacterProfile,
  majorId: string,
  fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan',
  rng: () => number = Math.random
): UniversityEnrollmentResult {
  const major = getUniversityMajorById(majorId);
  if (!major) {
    return {
      character,
      enrolled: false,
      outcome: {
        title: 'Major Not Found',
        message: 'Please select a valid university major.',
        icon: '⚠️',
        appliedEffects: {},
      },
    };
  }

  const eligibility = evaluateMajorEligibility(character, major);
  if (!eligibility.isAdmissible) {
    return {
      character,
      enrolled: false,
      outcome: {
        title: 'Application Rejected',
        subtitle: major.name,
        message: `The admissions board declined your application for ${major.degreeTitle} (${eligibility.reasonIfIneligible}).`,
        icon: '📩',
        appliedEffects: {},
      },
    };
  }

  const { parents, city, age, birthYear } = character;
  let resolvedFunding: TuitionFunding = 'student_loan';

  // 1a. 50% Partial Merit Scholarship Check
  if (fundingMethod === 'scholarship_partial') {
    if (eligibility.qualifiesPartialScholarship) {
      resolvedFunding = 'scholarship_partial';
    } else {
      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Partial Scholarship Denied',
          subtitle: major.name,
          message: `The 50% Merit Scholarship requires at least 86% High School Grades and 75 Smarts (you had ${character.education.grades}% Grades).`,
          icon: '📋',
          appliedEffects: {},
        },
      };
    }
  }

  // 1b. 100% Full Scholarship Check
  if (fundingMethod === 'scholarship') {
    if (eligibility.qualifiesAthleticScholarship) {
      resolvedFunding = 'scholarship_athletic';
    } else if (eligibility.qualifiesMeritScholarship) {
      if (rng() < eligibility.meritScholarshipApprovalChance) {
        resolvedFunding = 'scholarship_merit';
      } else {
        return {
          character,
          enrolled: false,
          outcome: {
            title: 'Full-Ride Committee Declined',
            subtitle: major.name,
            message: `Competition was fierce (${Math.round(eligibility.meritScholarshipApprovalChance * 100)}% odds) and another finalist took the 100% full ride. You still qualify for the 50% Merit Scholarship, Parents, or a Student Loan!`,
            icon: '📋',
            appliedEffects: {},
          },
        };
      }
    } else {
      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Scholarship Denied',
          subtitle: major.name,
          message: `Full-ride merit scholarships require 93%+ High School grades, 85+ Smarts, and extracurricular honors (or varsity captaincy). Try the 50% Merit Scholarship, Parents, or a Student Loan!`,
          icon: '📋',
          appliedEffects: {},
        },
      };
    }
  }

  // 2. Ask Parents to Pay Check
  if (fundingMethod === 'parents') {
    const wealthChance: Record<typeof parents.wealth, number> = {
      wealthy: 0.95,
      comfortable: 0.78,
      modest: 0.32,
      struggling: 0.08,
    };
    const avgRel = (parents.father.relationship + parents.mother.relationship) / 2;
    const relMod = avgRel >= 80 ? 0.12 : avgRel < 45 ? -0.25 : 0;
    const approved = chance(Math.min(0.98, Math.max(0.04, wealthChance[parents.wealth] + relMod)));

    if (!approved) {
      const refusalMsg =
        parents.wealth === 'struggling' || parents.wealth === 'modest'
          ? `Your parents hugged you apologetically: "We're so proud you got accepted into ${major.name}, sweetheart, but we simply don't have $${(major.tuitionPerYear * 4).toLocaleString()} for college tuition. You'll need to apply for a Student Loan."`
          : `Your parents shook their heads: "You're an adult now! If you want to go to university, take out a Student Loan and pay your own way."`;

      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Parents Declined Tuition',
          subtitle: `${parents.father.firstName} & ${parents.mother.firstName}`,
          message: refusalMsg,
          icon: '🙅',
          appliedEffects: {},
        },
      };
    }

    resolvedFunding = 'parents';
  }

  // 3. Successfully Enrolled in University! Reset to realistic college freshman baseline.
  const universityName = generateUniversityName(city);
  const fundingMeta = getTuitionFundingMeta(resolvedFunding);
  const initialYearDebt =
    resolvedFunding === 'student_loan'
      ? major.tuitionPerYear
      : resolvedFunding === 'scholarship_partial'
        ? Math.round(major.tuitionPerYear * 0.5)
        : 0;
  const initialUniGrades = Math.max(
    62,
    Math.min(
      78,
      Math.round(58 + character.stats.smarts * 0.18 + (character.education.grades - 70) * 0.25)
    )
  );

  const universityProfile: UniversityProfile = {
    universityName,
    majorId: major.id,
    majorName: major.name,
    degreeTitle: major.degreeTitle,
    year: 1,
    totalYears: UNIVERSITY_TOTAL_YEARS,
    fundingType: resolvedFunding,
    tuitionPerYear: major.tuitionPerYear,
  };

  const rawEffects: StatEffects = {
    happiness: 6,
    smarts: 2,
    ...(resolvedFunding === 'parents' ? { parents: 5 } : {}),
  };
  const { character: updated, applied } = applyEffects(character, rawEffects);

  const fundingNarrative =
    resolvedFunding === 'scholarship_merit'
      ? `You were awarded a competitive 100% Full Academic Merit Scholarship (maintain 85%+ GPA)!`
      : resolvedFunding === 'scholarship_partial'
        ? `You secured a 50% Academic Merit Scholarship (maintain 78%+ GPA; remaining $${Math.round(major.tuitionPerYear * 0.5).toLocaleString()}/yr via loan).`
        : resolvedFunding === 'scholarship_athletic'
          ? `You were signed on a 100% Full Athletic Division Scholarship (maintain 68%+ GPA)!`
          : resolvedFunding === 'parents'
            ? `Your parents proudly agreed to cover your entire $${(major.tuitionPerYear * 4).toLocaleString()} university tuition!`
            : `You financed your studies with a deferred government student loan ($${major.tuitionPerYear.toLocaleString()}/yr).`;

  const message = `You enrolled at ${universityName} to pursue a ${major.degreeTitle}! ${fundingNarrative}`;

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: `Enrolled at ${universityName}`,
    message,
    category: 'education',
    icon: '🎓',
  };

  return {
    enrolled: true,
    character: stampPlayerNetWorth({
      ...updated,
      occupation: 'University Student',
      education: {
        ...updated.education,
        currentStage: 'university',
        schoolName: universityName,
        stageStartAge: age,
        yearInStage: 1,
        totalYearsInStage: UNIVERSITY_TOTAL_YEARS,
        gradeLevelLabel: `${UNIVERSITY_YEAR_LABELS[1]} • ${major.name}`,
        grades: initialUniGrades,
        yearActions: createEmptyYearActions(),
        activities: [],
        university: universityProfile,
        studentDebt: updated.education.studentDebt + initialYearDebt,
        studyPace: updated.education.studyPace ?? 'steady',
        academicProbationYears: 0,
        scholarshipWarningIssued: false,
      },
      timeline: [...updated.timeline, journalEvent],
    }),
    outcome: {
      title: 'Accepted to University!',
      subtitle: `${universityName} • ${fundingMeta.label}`,
      message,
      icon: major.icon,
      appliedEffects: applied,
    },
  };
}

// ============================================================================
// MODULE 3.5: PROFESSIONAL & GRADUATE SCHOOLS ENGINE
// ============================================================================

export interface ProfessionalSchoolEligibility {
  isAdmissible: boolean;
  hasRequiredDegree: boolean;
  missingDegreeName?: string;
  qualifiesMeritScholarship: boolean;
  qualifiesPartialScholarship: boolean;
  meritScholarshipApprovalChance: number;
  alreadyEarned?: boolean;
  reasonIfIneligible?: string;
}

function getCriminalHigherEdAdmissionsBlock(character: CharacterProfile): string | null {
  if (isCurrentlyIncarcerated(character)) {
    return 'Unavailable while incarcerated';
  }
  if (isOnProbation(character)) {
    return 'Blocked while serving probation';
  }
  if (
    character.education?.disciplinaryStatus === 'suspended' &&
    (character.education?.disciplinaryDurationYears ?? 0) > 0
  ) {
    return 'Blocked while serving academic suspension';
  }
  const hasExpulsion = (character.education?.history || []).some((h) => h.status === 'expelled');
  if (hasActiveFelony(character) || (hasExpulsion && hasActiveAdultConviction(character))) {
    return 'Barred due to active criminal record';
  }
  return null;
}

/**
 * Evaluates whether the character meets admissions requirements for a Professional School
 * (Medical, Law, Flight, Dental, Veterinary, Nursing, Graduate, Fine Arts).
 * Enforces strict undergraduate degree prerequisites!
 */
export function evaluateProfessionalSchoolEligibility(
  character: CharacterProfile,
  school: ProfessionalSchoolTemplate
): ProfessionalSchoolEligibility {
  const { education: edu, stats } = character;

  const alreadyEarned = (edu.diplomas || []).includes(school.degreeAwarded);

  let hasRequiredDegree = true;
  let missingDegreeName: string | undefined;

  if (school.requiredDegreeTitles.length > 0) {
    hasRequiredDegree = school.requiredDegreeTitles.some((title) =>
      title === 'High School Diploma'
        ? edu.diplomas.some((d) => d.toLowerCase().includes('high school diploma'))
        : edu.diplomas.includes(title)
    );
    if (!hasRequiredDegree) {
      missingDegreeName = school.requiredDegreeTitles[0];
    }
  }

  const meetsGrades = edu.grades >= school.minGrades;
  const meetsSmarts = stats.smarts >= school.minSmarts;
  const meetsHealth = !school.minHealth || stats.health >= school.minHealth;
  const criminalAdmissionsBlock = getCriminalHigherEdAdmissionsBlock(character);

  const isAdmissible =
    !criminalAdmissionsBlock &&
    !alreadyEarned &&
    hasRequiredDegree &&
    meetsGrades &&
    meetsSmarts &&
    meetsHealth;

  let reasonIfIneligible: string | undefined;
  if (criminalAdmissionsBlock) {
    reasonIfIneligible = criminalAdmissionsBlock;
  } else if (alreadyEarned) {
    reasonIfIneligible = 'Degree Already Earned';
  } else if (!hasRequiredDegree) {
    reasonIfIneligible = `Requires ${school.requiredDegreeTitles[0]}`;
  } else if (!meetsGrades) {
    reasonIfIneligible = `Requires ${school.minGrades}% Grades`;
  } else if (!meetsSmarts) {
    reasonIfIneligible = `Requires ${school.minSmarts} Smarts`;
  } else if (!meetsHealth) {
    reasonIfIneligible = `Requires ${school.minHealth} Health (Physical Exam)`;
  }

  const qualifiesPartialScholarship =
    isAdmissible && edu.grades >= 88 && stats.smarts >= 78;

  const qualifiesMeritScholarship =
    isAdmissible && edu.grades >= 94 && stats.smarts >= 88;

  const meritScholarshipApprovalChance = qualifiesMeritScholarship
    ? Math.min(
        0.85,
        Number(
          (
            0.5 +
            (edu.grades >= 97 ? 0.15 : 0) +
            (stats.smarts >= 93 ? 0.15 : 0)
          ).toFixed(2)
        )
      )
    : 0;

  return {
    isAdmissible,
    hasRequiredDegree,
    missingDegreeName,
    qualifiesMeritScholarship,
    qualifiesPartialScholarship,
    meritScholarshipApprovalChance,
    alreadyEarned,
    reasonIfIneligible,
  };
}

/**
 * Enrolls the character into a Professional or Graduate School program.
 */
export function enrollInProfessionalSchool(
  character: CharacterProfile,
  schoolId: string,
  fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan',
  rng: () => number = Math.random
): UniversityEnrollmentResult {
  const template = getProfessionalSchoolById(schoolId);
  if (!template) {
    return {
      character,
      enrolled: false,
      outcome: {
        title: 'School Not Found',
        message: 'Please select a valid professional school.',
        icon: '⚠️',
        appliedEffects: {},
      },
    };
  }

  const eligibility = evaluateProfessionalSchoolEligibility(character, template);
  if (!eligibility.isAdmissible) {
    return {
      character,
      enrolled: false,
      outcome: {
        title: 'Application Rejected',
        subtitle: template.name,
        message: `The admissions board declined your application for ${template.name} (${eligibility.reasonIfIneligible}).`,
        icon: '📩',
        appliedEffects: {},
      },
    };
  }

  const { parents, city, age, birthYear } = character;
  let resolvedFunding: TuitionFunding = 'student_loan';

  if (fundingMethod === 'scholarship_partial') {
    if (eligibility.qualifiesPartialScholarship) {
      resolvedFunding = 'scholarship_partial';
    } else {
      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Partial Fellowship Denied',
          subtitle: template.name,
          message: `The 50% Graduate Fellowship requires 88%+ Grades and 78+ Smarts (you had ${character.education.grades}% Grades).`,
          icon: '📋',
          appliedEffects: {},
        },
      };
    }
  }

  if (fundingMethod === 'scholarship') {
    if (eligibility.qualifiesMeritScholarship) {
      if (rng() < eligibility.meritScholarshipApprovalChance) {
        resolvedFunding = 'scholarship_merit';
      } else {
        return {
          character,
          enrolled: false,
          outcome: {
            title: 'Fellowship Committee Declined',
            subtitle: template.name,
            message: `Competition for the 100% Presidential Fellowship was fierce (${Math.round(eligibility.meritScholarshipApprovalChance * 100)}% odds). You still qualify for the 50% Merit Fellowship, Parents, or a Student Loan!`,
            icon: '📋',
            appliedEffects: {},
          },
        };
      }
    } else {
      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Scholarship Denied',
          subtitle: template.name,
          message: `Presidential Fellowships require 94%+ Grades and 88+ Smarts (${character.education.grades}% Grades). Try the 50% Fellowship, Parents, or a Student Loan!`,
          icon: '📋',
          appliedEffects: {},
        },
      };
    }
  }

  if (fundingMethod === 'parents') {
    const wealthChance: Record<typeof parents.wealth, number> = {
      wealthy: 0.95,
      comfortable: 0.72,
      modest: 0.25,
      struggling: 0.05,
    };
    const avgRel = (parents.father.relationship + parents.mother.relationship) / 2;
    const relMod = avgRel >= 80 ? 0.12 : avgRel < 45 ? -0.25 : 0;
    const approved = chance(Math.min(0.98, Math.max(0.04, wealthChance[parents.wealth] + relMod)));

    if (!approved) {
      return {
        character,
        enrolled: false,
        outcome: {
          title: 'Parents Declined Tuition',
          subtitle: `${parents.father.firstName} & ${parents.mother.firstName}`,
          message: `Your parents sighed: "We are so proud you were accepted into ${template.name}, but $${(template.tuitionPerYear * template.durationYears).toLocaleString()} is beyond our budget right now. Please consider a Student Loan."`,
          icon: '🙅',
          appliedEffects: {},
        },
      };
    }

    resolvedFunding = 'parents';
  }

  const schoolName = generateProfessionalSchoolName(city, template.id);
  const fundingMeta = getTuitionFundingMeta(resolvedFunding);
  const initialYearDebt =
    resolvedFunding === 'student_loan'
      ? template.tuitionPerYear
      : resolvedFunding === 'scholarship_partial'
        ? Math.round(template.tuitionPerYear * 0.5)
        : 0;
  const initialProfGrades = Math.max(
    60,
    Math.min(
      76,
      Math.round(56 + character.stats.smarts * 0.18 + (character.education.grades - 70) * 0.22)
    )
  );

  const profProfile: ProfessionalSchoolProfile = {
    schoolId: template.id,
    schoolName,
    programName: template.name,
    degreeAwarded: template.degreeAwarded,
    year: 1,
    totalYears: template.durationYears,
    fundingType: resolvedFunding,
    tuitionPerYear: template.tuitionPerYear,
  };

  const rawEffects: StatEffects = {
    happiness: 6,
    smarts: 3,
    ...(resolvedFunding === 'parents' ? { parents: 5 } : {}),
  };
  const { character: updated, applied } = applyEffects(character, rawEffects);

  const fundingNarrative =
    resolvedFunding === 'scholarship_merit'
      ? `You were awarded a prestigious 100% Presidential Merit Fellowship (maintain 85%+ GPA)!`
      : resolvedFunding === 'scholarship_partial'
        ? `You secured a 50% Graduate Merit Fellowship (maintain 78%+ GPA; remaining $${Math.round(template.tuitionPerYear * 0.5).toLocaleString()}/yr via loan).`
        : resolvedFunding === 'parents'
          ? `Your parents proudly agreed to sponsor your entire tuition ($${(template.tuitionPerYear * template.durationYears).toLocaleString()})!`
          : `You secured a deferred professional student loan ($${template.tuitionPerYear.toLocaleString()}/yr).`;

  const message = `You enrolled at ${schoolName} to pursue your ${template.degreeAwarded}! ${fundingNarrative}`;

  const occupationLabel =
    template.id === 'med_school'
      ? 'Medical Student'
      : template.id === 'law_school'
      ? 'Law Student'
      : template.id === 'flight_school'
      ? 'Flight Student'
      : `${template.name} Student`;

  const journalEvent: LifeEvent = {
    id: createId(),
    age,
    year: birthYear + age,
    title: `Enrolled at ${schoolName}`,
    message,
    category: 'education',
    icon: template.icon,
  };

  return {
    enrolled: true,
    character: stampPlayerNetWorth({
      ...updated,
      occupation: occupationLabel,
      education: {
        ...updated.education,
        currentStage: 'professional_school',
        schoolName,
        stageStartAge: age,
        yearInStage: 1,
        totalYearsInStage: template.durationYears,
        gradeLevelLabel: `Year 1 of ${template.durationYears} • ${template.name}`,
        grades: initialProfGrades,
        yearActions: createEmptyYearActions(),
        activities: [],
        professionalSchool: profProfile,
        studentDebt: updated.education.studentDebt + initialYearDebt,
        studyPace: updated.education.studyPace ?? 'steady',
        academicProbationYears: 0,
        scholarshipWarningIssued: false,
      },
      timeline: [...updated.timeline, journalEvent],
    }),
    outcome: {
      title: `Accepted to ${template.name}!`,
      subtitle: `${schoolName} • ${fundingMeta.label}`,
      message,
      icon: template.icon,
      appliedEffects: applied,
    },
  };
}

// ============================================================================
// STUDENT LOAN REPAYMENT & ACADEMIC RECOVERY
// ============================================================================

export const ACADEMIC_PREP_COST = 800;
export const ACADEMIC_PREP_GRADE_CAP = 85;

export interface StudentLoanPaymentResult {
  character: CharacterProfile;
  ok: boolean;
  paidAmount: number;
  remainingDebt: number;
  reason?: string;
  outcome: ActionOutcomeNotice;
}

export interface AcademicPrepResult extends StudentActionResult {
  ok: boolean;
  reason?: string;
}

/**
 * Pays down or clears accumulated student loan debt directly from wallet cash.
 * Locked after death or while incarcerated, and stamps updated net worth.
 */
export function repayStudentLoan(
  character: CharacterProfile,
  amount: number
): StudentLoanPaymentResult {
  const currentDebt = Math.max(0, Math.round(character.education.studentDebt ?? 0));
  const blocked = (reason: string): StudentLoanPaymentResult => ({
    character,
    ok: false,
    paidAmount: 0,
    remainingDebt: currentDebt,
    reason,
    outcome: {
      title: 'Payment Declined',
      message: reason,
      icon: '💳',
      appliedEffects: {},
    },
  });

  if (!character.isAlive) return blocked('Unavailable after death.');
  if (isCurrentlyIncarcerated(character)) {
    return blocked('Loan repayments are locked while incarcerated.');
  }
  if (currentDebt <= 0) {
    return blocked('You have no student loan balance to pay.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return blocked('Enter a valid payment amount.');
  }

  const payAmount = Math.min(Math.round(amount), currentDebt);
  if (character.cash < payAmount) {
    return blocked(`You need $${payAmount.toLocaleString()} in wallet cash for this payment.`);
  }

  const remainingDebt = Math.max(0, currentDebt - payAmount);
  const paidOff = remainingDebt === 0;
  const { character: updated, applied } = applyEffects(character, {
    cash: -payAmount,
    ...(paidOff ? { happiness: 4 } : {}),
  });

  const title = paidOff ? 'Student Loan Paid Off!' : 'Student Loan Payment';
  const message = paidOff
    ? `You paid the final $${payAmount.toLocaleString()} and completely cleared your student loan debt!`
    : `You paid $${payAmount.toLocaleString()} toward your student loans ($${remainingDebt.toLocaleString()} remaining).`;
  const icon = paidOff ? '🎉' : '💳';

  const journalEvent: LifeEvent = {
    id: createId(),
    age: updated.age,
    year: updated.birthYear + updated.age,
    title,
    message,
    category: 'money',
    icon,
  };

  return {
    ok: true,
    paidAmount: payAmount,
    remainingDebt,
    character: stampPlayerNetWorth({
      ...updated,
      education: {
        ...updated.education,
        studentDebt: remainingDebt,
      },
      timeline: [...updated.timeline, journalEvent],
    }),
    outcome: {
      title,
      subtitle: paidOff
        ? 'Debt-Free Milestone'
        : `Remaining Balance: $${remainingDebt.toLocaleString()}`,
      message,
      icon,
      appliedEffects: applied,
    },
  };
}

/**
 * Lets a dismissed or low-GPA high-school graduate pay $800 once per year
 * to complete an Academic Prep Course and rebuild GPA up to 85% for re-admission.
 */
export function takeAcademicPrepCourse(character: CharacterProfile): AcademicPrepResult {
  const edu = character.education;
  const blocked = (reason: string): AcademicPrepResult => ({
    character,
    ok: false,
    reason,
    outcome: {
      title: 'Prep Course Unavailable',
      message: reason,
      icon: '📚',
      appliedEffects: {},
    },
  });

  if (!character.isAlive) return blocked('Unavailable after death.');
  if (isCurrentlyIncarcerated(character)) {
    return blocked('Academic prep courses are locked while incarcerated.');
  }
  if (edu.currentStage !== 'graduated') {
    return blocked('Academic prep courses are only available when not currently enrolled in school.');
  }
  const hasHSDiploma = (edu.diplomas || []).some((d) =>
    d.toLowerCase().includes('high school diploma')
  );
  if (!hasHSDiploma) {
    return blocked('Requires a High School Diploma.');
  }
  if (edu.grades >= ACADEMIC_PREP_GRADE_CAP) {
    return blocked(
      `Your academic standing is already ${edu.grades}% (${ACADEMIC_PREP_GRADE_CAP}%+ qualifies for every university major).`
    );
  }
  if (edu.lastPrepCourseAge === character.age) {
    return blocked('You already completed an Academic Prep Course this year. Age up to take another.');
  }
  if (character.cash < ACADEMIC_PREP_COST) {
    return blocked(`The Academic Prep Course costs $${ACADEMIC_PREP_COST.toLocaleString()} in cash.`);
  }

  const prevGrades = Math.round(edu.grades);
  const gain = Math.max(
    12,
    Math.min(18, Math.round(14 + Math.max(0, (character.stats.smarts - 50) * 0.1)))
  );
  const nextGrades = Math.min(ACADEMIC_PREP_GRADE_CAP, prevGrades + gain);
  const actualGain = nextGrades - prevGrades;

  const { character: updated, applied } = applyEffects(character, {
    cash: -ACADEMIC_PREP_COST,
    smarts: 3,
    happiness: 2,
    stress: 6,
  });

  const message = `You completed an Academic Prep Course for $${ACADEMIC_PREP_COST.toLocaleString()}, raising your academic standing from ${prevGrades}% to ${nextGrades}% (+${actualGain}% GPA).`;
  const journalEvent: LifeEvent = {
    id: createId(),
    age: updated.age,
    year: updated.birthYear + updated.age,
    title: 'Completed Academic Prep Course',
    message,
    category: 'education',
    icon: '📚',
  };

  return {
    ok: true,
    character: stampPlayerNetWorth({
      ...updated,
      education: {
        ...updated.education,
        grades: nextGrades,
        lastPrepCourseAge: character.age,
      },
      timeline: [...updated.timeline, journalEvent],
    }),
    outcome: {
      title: 'Academic Prep Completed!',
      subtitle: `Academic Standing: ${nextGrades}% (+${actualGain}%)`,
      message,
      icon: '📚',
      appliedEffects: applied,
    },
  };
}
