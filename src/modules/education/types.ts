import type { StatEffects } from '../../types/game'

export type SchoolStage =
  | 'none'
  | 'elementary'
  | 'middle_school'
  | 'high_school'
  | 'graduated'
  | 'dropped_out'
  | 'university'
  | 'professional_school';

export type ActiveSchoolStage = 'elementary' | 'middle_school' | 'high_school';

export type DisciplineId =
  | 'soccer'
  | 'basketball'
  | 'robotics'
  | 'debate'
  | 'drama'
  | 'music'
  | 'journalism'
  | 'visual_arts';

export type ActivityCategory = 'athletics' | 'academics' | 'arts';

export type ActivityRole = 'member' | 'captain' | 'president' | 'lead';

export type TuitionFunding =
  | 'scholarship_merit'
  | 'scholarship_partial'
  | 'scholarship_athletic'
  | 'parents'
  | 'student_loan'
  | 'self_paid';

export type StudyPace = 'coast' | 'steady' | 'grind';

export interface DisciplineRecord {
  disciplineId: DisciplineId;
  label: string;
  icon: string;
  totalYears: number;
  highestRole: ActivityRole;
  trophiesWon: number;
}

export interface ExtracurricularTemplate {
  id: string;
  disciplineId: DisciplineId;
  name: string;
  category: ActivityCategory;
  icon: string;
  stage: ActiveSchoolStage;
  requiresTryout: boolean;
  requiredStat?: 'health' | 'smarts' | 'looks';
  minStatValue?: number;
  leaderRole: Exclude<ActivityRole, 'member'>;
  leaderTitle: string;
  description: string;
  careerPipelineLabel: string;
  annualPerks: StatEffects;
  practiceEffects: StatEffects;
}

export interface ActiveExtracurricular {
  activityId: string;
  disciplineId: DisciplineId;
  name: string;
  category: ActivityCategory;
  icon: string;
  joinedAge: number;
  yearsInClub: number;
  role: ActivityRole;
  leaderTitle: string;
  practicedThisYear: boolean;
}

export interface UniversityMajor {
  id: string;
  name: string;
  icon: string;
  disciplineId?: DisciplineId;
  degreeTitle: string;
  tuitionPerYear: number;
  minGrades: number;
  minSmarts: number;
  minHealth?: number;
  rigor?: 1 | 2 | 3 | 4;
  description: string;
  careerUnlocks: string;
}

export interface UniversityProfile {
  universityName: string;
  majorId: string;
  majorName: string;
  degreeTitle: string;
  year: number;
  totalYears: number;
  fundingType: TuitionFunding;
  tuitionPerYear: number;
}

export interface ProfessionalSchoolTemplate {
  id: string;
  name: string;
  icon: string;
  degreeAwarded: string;
  durationYears: number;
  /** List of accepted undergraduate degree titles. If empty, any high school graduate can apply. */
  requiredDegreeTitles: string[];
  minGrades: number;
  minSmarts: number;
  minHealth?: number;
  rigor?: 1 | 2 | 3 | 4;
  tuitionPerYear: number;
  description: string;
  careerUnlocks: string;
}

export interface ProfessionalSchoolProfile {
  schoolId: string;
  schoolName: string;
  programName: string;
  degreeAwarded: string;
  year: number;
  totalYears: number;
  fundingType: TuitionFunding;
  tuitionPerYear: number;
}

export interface SchoolHistoryEntry {
  id: string;
  stage: ActiveSchoolStage | 'university' | 'professional_school';
  stageLabel: string;
  schoolName: string;
  startAge: number;
  endAge: number;
  finalGrades: number;
  status: 'graduated' | 'dropped_out' | 'expelled' | 'dismissed';
}

export interface YearlyStudentActions {
  studiedHard: boolean;
  slackedOff: boolean;
  askedForTutor: boolean;
}

export type EducationDisciplinaryStatus = 'none' | 'warning' | 'probation' | 'suspended';

export interface EducationProfile {
  currentStage: SchoolStage;
  schoolName: string | null;
  stageStartAge: number | null;
  yearInStage: number;
  totalYearsInStage: number;
  gradeLevelLabel: string | null;
  /** Academic performance / GPA score (0 - 100). */
  grades: number;
  /** Social standing among classmates (0 - 100). */
  popularity: number;
  /** Diplomas, certificates, and university degrees earned so far. */
  diplomas: string[];
  /** Completed or left schools. */
  history: SchoolHistoryEntry[];
  /** Tracks which optional student actions have been used during the current school year. */
  yearActions: YearlyStudentActions;
  /** Currently active extracurricular clubs and sports (maximum 2). */
  activities: ActiveExtracurricular[];
  /** Lifelong cumulative discipline mastery across Elementary, Middle, High School & University. */
  disciplines: Record<DisciplineId, DisciplineRecord>;
  /** Active undergraduate university enrollment (if currently in university). */
  university: UniversityProfile | null;
  /** Active professional or graduate school enrollment (Medical, Law, Flight, etc.). */
  professionalSchool: ProfessionalSchoolProfile | null;
  /** Accumulated student loan debt from higher education. */
  studentDebt: number;
  /** Current academic disciplinary status from criminal or conduct proceedings. */
  disciplinaryStatus?: EducationDisciplinaryStatus;
  /** Remaining years of active higher-ed academic suspension (counts down cleanly on Age Up). */
  disciplinaryDurationYears?: number;
  /** Organic K-12 academic growth penalty from school suspension / missed classes (applied once on next Age Up). */
  missedClassPenalty?: number;
  /** Higher-ed stages from which the student was independently expelled. */
  expelledFromStages?: ('university' | 'professional_school')[];
  /** Idempotency guard recording the last court case applied to education state. */
  lastCrimeConsequenceCaseId?: string;
  /** Ongoing study pace chosen by the student (defaults to 'steady'). */
  studyPace?: StudyPace;
  /** Consecutive higher-education years finished below the passing GPA threshold. */
  academicProbationYears?: number;
  /** True after a 1-year grace warning when grades drop below scholarship upkeep requirements. */
  scholarshipWarningIssued?: boolean;
  /** Player age when the last Academic Prep Course was completed (yearly cap). */
  lastPrepCourseAge?: number | null;
}

export type SchoolMilestoneType =
  | 'elementary'
  | 'middle_school'
  | 'high_school'
  | 'high_school_graduation'
  | 'university_graduation'
  | 'professional_graduation'
  | 'academic_probation'
  | 'university_dismissal'
  | 'professional_dismissal';

export interface SchoolMilestoneNotice {
  milestoneType: SchoolMilestoneType;
  title: string;
  subtitle: string;
  schoolName: string;
  gradeLevel: string;
  description: string;
  icon: string;
  grades: number;
  popularity: number;
  isGraduation?: boolean;
  isWarning?: boolean;
  isDismissal?: boolean;
  studentDebt?: number;
  diplomaEarned?: string;
}

export interface ActionOutcomeNotice {
  title: string;
  subtitle?: string;
  message: string;
  icon: string;
  appliedEffects: StatEffects;
}
