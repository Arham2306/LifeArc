import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CharacterProfile } from '../../../types/game';
import { createInitialCareerState } from '../../career/services/careerService';
import { SchoolActivitiesModal } from '../components/SchoolActivitiesModal';
import { SchoolScreen } from '../components/SchoolScreen';
import { SchoolMilestoneModal } from '../components/SchoolMilestoneModal';
import { TuitionFundingStep } from '../components/TuitionFundingStep';
import { UniversityApplicationModal } from '../components/UniversityApplicationModal';
import { getUniversityMajorById } from '../data/majors';
import {
  ACADEMIC_PREP_COST,
  ACADEMIC_PREP_GRADE_CAP,
  MAX_STUDY_HARDER_PER_YEAR,
  createEmptyYearActions,
  createInitialEducation,
  enrollInUniversity,
  evaluateMajorEligibility,
  expelFromHigherEducationForCrime,
  getAcademicWorkloadSummary,
  getSchoolMilestoneNotice,
  getStudyHarderCount,
  performStudyHarder,
  progressEducationForYear,
  repayStudentLoan,
  takeAcademicPrepCourse,
} from '../services/educationService';

function assert(condition: unknown, msg: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function makeStudentCharacter(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const age = overrides.age ?? 4;
  return {
    id: 'char-edu-test',
    firstName: 'Maya',
    lastName: 'Lin',
    gender: 'female',
    country: 'United States',
    city: 'Seattle',
    occupation: 'Toddler',
    birthYear: 2026 - age,
    age,
    isAlive: true,
    cash: 5000,
    bankBalance: 0,
    netWorth: 5000,
    stats: {
      health: 90,
      happiness: 85,
      smarts: 88,
      looks: 75,
      karma: 85,
    },
    parents: {
      father: {
        id: 'dad-edu',
        role: 'father',
        firstName: 'Ken',
        lastName: 'Lin',
        age: age + 28,
        occupation: 'Accountant',
        isAlive: true,
        relationship: 80,
        generosity: 70,
      },
      mother: {
        id: 'mom-edu',
        role: 'mother',
        firstName: 'Grace',
        lastName: 'Lin',
        age: age + 26,
        occupation: 'Pharmacist',
        isAlive: true,
        relationship: 85,
        generosity: 75,
      },
      wealth: 'comfortable',
    },
    relationships: [],
    education: createInitialEducation(),
    career: createInitialCareerState(),
    timeline: [],
    seenEventIds: [],
    ...overrides,
  };
}

console.log('--- STARTING EDUCATION SERVICE TESTS ---');

// 1. K-12 entry at age 5 and High School graduation at age 18
{
  const age4Char = makeStudentCharacter({ age: 4 });
  const age5Progress = progressEducationForYear(age4Char, 5);
  assert(
    age5Progress.education.currentStage === 'elementary' &&
      Boolean(age5Progress.education.schoolName),
    'Age 4 -> 5 automatically enrolls child in Elementary School'
  );

  const elementaryNotice = getSchoolMilestoneNotice({
    ...age4Char,
    age: 5,
    education: age5Progress.education,
  });
  assert(
    elementaryNotice?.milestoneType === 'elementary',
    'getSchoolMilestoneNotice returns elementary milestone at age 5'
  );

  const hsSenior = makeStudentCharacter({
    age: 17,
    occupation: 'High School Student',
    education: {
      ...createInitialEducation(),
      currentStage: 'high_school',
      schoolName: 'Seattle High School',
      stageStartAge: 14,
      yearInStage: 4,
      totalYearsInStage: 4,
      gradeLevelLabel: '12th Grade (Senior)',
      grades: 90,
      popularity: 70,
      diplomas: ['Elementary School', 'Middle School'],
    },
  });
  const hsGradProgress = progressEducationForYear(hsSenior, 18);
  assert(
    hsGradProgress.education.currentStage === 'graduated' &&
      hsGradProgress.education.diplomas.some((d) => d.includes('High School Diploma')),
    'Age 17 -> 18 graduates student from High School with a diploma'
  );
}

// 2. University enrollment: student_loan vs denied scholarship, annual debt accrual, suspension, and crime expulsion
{
  const gradChar = makeStudentCharacter({
    age: 18,
    occupation: 'Unemployed',
    stats: { health: 90, happiness: 85, smarts: 88, looks: 75, karma: 90 },
    education: {
      ...createInitialEducation(),
      currentStage: 'graduated',
      grades: 82,
      diplomas: ['High School Diploma'],
    },
  });

  // Low-grade scholarship check should deny full ride cleanly
  const lowGradesGrad = {
    ...gradChar,
    education: { ...gradChar.education, grades: 70 },
  };
  const deniedScholarship = enrollInUniversity(lowGradesGrad, 'cs', 'scholarship');
  assert(
    !deniedScholarship.enrolled && deniedScholarship.outcome.title === 'Scholarship Denied',
    'enrollInUniversity rejects merit scholarship when high school grades fall short'
  );

  // Enroll in Computer Science with student loan
  const enrolledLoan = enrollInUniversity(gradChar, 'cs', 'student_loan');
  assert(
    enrolledLoan.enrolled &&
      enrolledLoan.character.education.currentStage === 'university' &&
      enrolledLoan.character.education.university?.fundingType === 'student_loan',
    'enrollInUniversity enrolls qualified graduate with student_loan funding'
  );

  // Year 1 -> 2 progression accrues annual tuition onto studentDebt
  const afterUniYear1 = progressEducationForYear(enrolledLoan.character, 19);
  assert(
    afterUniYear1.education.studentDebt > 0 &&
      afterUniYear1.education.university?.year === 2,
    'progressEducationForYear advances university year and accrues student loan debt'
  );

  // Academic suspension pauses progression without accruing additional debt
  const suspendedStudent: CharacterProfile = {
    ...enrolledLoan.character,
    age: 19,
    education: {
      ...afterUniYear1.education,
      disciplinaryStatus: 'suspended',
      disciplinaryDurationYears: 1,
    },
  };
  const duringSuspension = progressEducationForYear(suspendedStudent, 20);
  assert(
    duringSuspension.education.studentDebt === afterUniYear1.education.studentDebt &&
      duringSuspension.education.disciplinaryStatus === 'none' &&
      duringSuspension.education.university?.year === 2,
    'Academic suspension pauses degree progression and debt accrual for 1 year before clearing'
  );

  // Crime expulsion removes active university enrollment while preserving earned diplomas & debt
  const expelled = expelFromHigherEducationForCrime(
    { ...enrolledLoan.character, education: afterUniYear1.education },
    'Grand Theft',
    'imprisoned',
  );
  assert(
    expelled.expelled &&
      expelled.character.education.currentStage === 'graduated' &&
      expelled.character.education.university === null &&
      expelled.character.education.studentDebt === afterUniYear1.education.studentDebt &&
      expelled.character.education.diplomas.includes('High School Diploma'),
    'expelFromHigherEducationForCrime expels student while preserving existing diplomas and studentDebt'
  );
}

// 3. K-12 passive grade decay vs active Study Harder (up to 3x/yr) (Age 5 -> 18)
{
  let passiveChar = makeStudentCharacter({
    age: 4,
    stats: { health: 90, happiness: 85, smarts: 88, looks: 75, karma: 85 },
  });
  let elementaryStartGrades = 0;
  for (let nextAge = 5; nextAge <= 18; nextAge++) {
    const res = progressEducationForYear(passiveChar, nextAge);
    passiveChar = { ...passiveChar, age: nextAge, education: res.education };
    if (nextAge === 5) {
      elementaryStartGrades = passiveChar.education.grades;
    }
  }
  assert(
    passiveChar.education.grades < 93 && passiveChar.education.grades < elementaryStartGrades,
    `Not studying causes grades to decay across K-12 (${elementaryStartGrades}% -> ${passiveChar.education.grades}%)`
  );

  let activeChar = makeStudentCharacter({
    age: 4,
    stats: { health: 90, happiness: 85, smarts: 88, looks: 75, karma: 85 },
  });
  for (let nextAge = 5; nextAge <= 18; nextAge++) {
    if (nextAge >= 12) {
      for (let click = 0; click < MAX_STUDY_HARDER_PER_YEAR; click++) {
        activeChar = performStudyHarder(activeChar).character;
      }
    }
    const res = progressEducationForYear(activeChar, nextAge);
    activeChar = { ...activeChar, age: nextAge, education: res.education };
  }
  assert(
    activeChar.education.grades >= 88,
    `Using Study Harder 3x/yr achieves Honors grades by age 18 (got ${activeChar.education.grades}%)`
  );
}

// 3b. Annual grade decay across all school stages, 3x/yr Study Harder cap, and Age Up reset
{
  const uniEnrolled = enrollInUniversity(
    makeStudentCharacter({
      age: 18,
      stats: { health: 90, happiness: 85, smarts: 85, looks: 75, karma: 85 },
      education: {
        ...createInitialEducation(),
        currentStage: 'graduated',
        grades: 88,
        diplomas: ['High School Diploma'],
      },
    }),
    'business',
    'student_loan'
  );
  assert(uniEnrolled.enrolled, 'Enrolled student for decay & 3x Study Harder verification');

  const stageDecayChecks: Array<{ label: string; char: CharacterProfile; nextAge: number }> = [
    {
      label: 'elementary',
      char: makeStudentCharacter({
        age: 7,
        stats: { health: 90, happiness: 85, smarts: 95, looks: 75, karma: 85 },
        education: { ...createInitialEducation(), currentStage: 'elementary', grades: 80 },
      }),
      nextAge: 8,
    },
    {
      label: 'middle_school',
      char: makeStudentCharacter({
        age: 12,
        stats: { health: 90, happiness: 85, smarts: 95, looks: 75, karma: 85 },
        education: { ...createInitialEducation(), currentStage: 'middle_school', grades: 80 },
      }),
      nextAge: 13,
    },
    {
      label: 'high_school',
      char: makeStudentCharacter({
        age: 15,
        stats: { health: 90, happiness: 85, smarts: 95, looks: 75, karma: 85 },
        education: { ...createInitialEducation(), currentStage: 'high_school', grades: 80 },
      }),
      nextAge: 16,
    },
    {
      label: 'university',
      char: {
        ...uniEnrolled.character,
        education: { ...uniEnrolled.character.education, grades: 80 },
      },
      nextAge: 19,
    },
  ];

  for (const check of stageDecayChecks) {
    const decayed = progressEducationForYear(check.char, check.nextAge);
    assert(
      decayed.education.grades < check.char.education.grades,
      `${check.label} grades decrease on Age Up when not studying (${check.char.education.grades}% -> ${decayed.education.grades}%)`
    );
  }

  let cappedStudent: CharacterProfile = makeStudentCharacter({
    age: 15,
    stats: { health: 90, happiness: 85, smarts: 70, looks: 75, karma: 85, stress: 10 },
    education: {
      ...createInitialEducation(),
      currentStage: 'high_school',
      schoolName: 'Seattle High School',
      grades: 65,
      yearActions: createEmptyYearActions(),
    },
  });

  for (let i = 1; i <= 3; i++) {
    const prevGrades = cappedStudent.education.grades;
    const step = performStudyHarder(cappedStudent);
    cappedStudent = step.character;
    assert(
      getStudyHarderCount(cappedStudent.education.yearActions) === i &&
        cappedStudent.education.grades > prevGrades,
      `Study Harder click #${i} increments studyHarderCount to ${i} and raises grades (${prevGrades}% -> ${cappedStudent.education.grades}%)`
    );
  }

  const preBlockedGrades = cappedStudent.education.grades;
  const preBlockedSmarts = cappedStudent.stats.smarts;
  const preBlockedStress = cappedStudent.stats.stress;
  const blockedFourth = performStudyHarder(cappedStudent);
  assert(
    blockedFourth.outcome.title === 'Study Limit Reached' &&
      blockedFourth.character.education.grades === preBlockedGrades &&
      blockedFourth.character.stats.smarts === preBlockedSmarts &&
      blockedFourth.character.stats.stress === preBlockedStress &&
      getStudyHarderCount(blockedFourth.character.education.yearActions) === 3,
    '4th Study Harder click in same year is blocked without changing grades, smarts, or stress'
  );

  const agedNextYear = progressEducationForYear(cappedStudent, 16);
  const resetStudent: CharacterProfile = {
    ...cappedStudent,
    age: 16,
    education: agedNextYear.education,
  };
  assert(
    getStudyHarderCount(resetStudent.education.yearActions) === 0 &&
      resetStudent.education.yearActions.studiedHard === false,
    'Aging up resets studyHarderCount to 0 and studiedHard to false'
  );
  const nextYearStudy = performStudyHarder(resetStudent);
  assert(
    getStudyHarderCount(nextYearStudy.character.education.yearActions) === 1 &&
      nextYearStudy.character.education.grades > resetStudent.education.grades,
    'Study Harder is usable again (up to 3x) after aging up'
  );
}

// 4. Freshman GPA baseline reset, major rigor, and job workload summary
{
  const honorGrad = makeStudentCharacter({
    age: 18,
    occupation: 'High School Graduate',
    stats: { health: 85, happiness: 80, smarts: 90, looks: 75, karma: 85 },
    education: {
      ...createInitialEducation(),
      currentStage: 'graduated',
      grades: 96,
      diplomas: ['High School Diploma (Honors)'],
      history: [
        {
          id: 'hs-1',
          stage: 'high_school',
          stageLabel: 'High School',
          schoolName: 'Seattle High School',
          startAge: 14,
          endAge: 18,
          finalGrades: 96,
          status: 'graduated',
        },
      ],
    },
  });

  const preMedEnroll = enrollInUniversity(honorGrad, 'pre_med', 'student_loan');
  assert(
    preMedEnroll.enrolled &&
      preMedEnroll.character.education.grades >= 62 &&
      preMedEnroll.character.education.grades <= 78 &&
      preMedEnroll.character.education.history[0].finalGrades === 96,
    'University enrollment resets current GPA to Freshman [62,78] baseline while preserving HS history'
  );

  const employedPreMed = {
    ...preMedEnroll.character,
    career: {
      ...preMedEnroll.character.career,
      currentJob: {
        jobId: 'ft_junior_dev',
        title: 'Junior Dev',
        field: 'technology' as const,
        type: 'full_time' as const,
        companyName: 'Apex Tech',
        salary: 50000,
        performance: 75,
        yearsInJob: 0,
        hiredAge: 18,
        icon: '💻',
      },
    },
  };
  const workload = getAcademicWorkloadSummary(employedPreMed);
  assert(
    workload.stageRigor === 3 &&
      workload.stageRigorLabel === 'Intense Rigor' &&
      workload.jobDrag === 4 &&
      workload.passingThreshold === 55,
    'getAcademicWorkloadSummary reports Pre-Med rigor, full-time job drag, and 55% pass bar'
  );
}

// 5. Higher-ed Academic Probation -> Academic Dismissal (distinct from criminal expulsion)
{
  const gradChar = makeStudentCharacter({
    age: 18,
    stats: { health: 90, happiness: 85, smarts: 60, looks: 75, karma: 85 },
    education: {
      ...createInitialEducation(),
      currentStage: 'graduated',
      grades: 80,
      diplomas: ['High School Diploma'],
    },
  });
  const enrolled = enrollInUniversity(gradChar, 'business', 'student_loan');
  assert(enrolled.enrolled, 'Enrolled in Business with student loan');

  // Force failing grades (< 55%) -> Year 1 triggers probation warning
  const failingYr1: CharacterProfile = {
    ...enrolled.character,
    education: { ...enrolled.character.education, grades: 48 },
  };
  const probStep = progressEducationForYear(failingYr1, 19);
  assert(
    probStep.education.currentStage === 'university' &&
      probStep.education.academicProbationYears === 1 &&
      probStep.events.some((e) => e.title === 'Academic Probation Warning'),
    'First year below 55% sets academicProbationYears = 1 and emits probation warning'
  );

  // Second consecutive failing year triggers Academic Dismissal (not criminal expulsion)
  const failingYr2: CharacterProfile = {
    ...failingYr1,
    age: 19,
    education: { ...probStep.education, grades: 45 },
  };
  const dismissedStep = progressEducationForYear(failingYr2, 20);
  const lastHist = dismissedStep.education.history[dismissedStep.education.history.length - 1];
  assert(
    dismissedStep.education.currentStage === 'graduated' &&
      dismissedStep.education.university === null &&
      lastHist?.status === 'dismissed' &&
      dismissedStep.education.studentDebt === enrolled.character.education.studentDebt + 11000 * 2 &&
      !dismissedStep.education.diplomas.includes('B.B.A. in Finance & Management'),
    'Second failing year dismisses student with debt intact and without awarding degree'
  );

  const reapplyEligibility = evaluateMajorEligibility(
    {
      ...failingYr2,
      education: { ...dismissedStep.education, grades: 80 },
    },
    getUniversityMajorById('business')!
  );
  assert(
    reapplyEligibility.isAdmissible,
    'Academic dismissal does not trigger criminal expulsion admissions bar'
  );
}

// 6. Tiered Scholarships (50% Partial vs competitive 100% Full Ride) & 2-year revocation
{
  const midMeritGrad = makeStudentCharacter({
    age: 18,
    stats: { health: 85, happiness: 85, smarts: 78, looks: 75, karma: 85 },
    education: {
      ...createInitialEducation(),
      currentStage: 'graduated',
      grades: 88,
      diplomas: ['High School Diploma (Honors)'],
    },
  });
  const csMajor = getUniversityMajorById('cs')!;
  const midCheck = evaluateMajorEligibility(midMeritGrad, csMajor);
  assert(
    midCheck.qualifiesPartialScholarship && !midCheck.qualifiesMeritScholarship,
    '88% grades / 78 Smarts qualifies for 50% Partial Merit but not 100% Full Ride'
  );

  const partialEnrolled = enrollInUniversity(midMeritGrad, 'cs', 'scholarship_partial');
  assert(
    partialEnrolled.enrolled &&
      partialEnrolled.character.education.university?.fundingType === 'scholarship_partial' &&
      partialEnrolled.character.education.studentDebt === Math.round(csMajor.tuitionPerYear * 0.5),
    '50% Partial Merit scholarship bills half tuition onto studentDebt'
  );

  const starGrad: CharacterProfile = {
    ...midMeritGrad,
    stats: { ...midMeritGrad.stats, smarts: 90 },
    education: {
      ...midMeritGrad.education,
      grades: 95,
      disciplines: {
        ...midMeritGrad.education.disciplines,
        robotics: {
          disciplineId: 'robotics',
          label: 'Robotics & Coding',
          icon: '🤖',
          totalYears: 3,
          highestRole: 'president',
          trophiesWon: 1,
        },
      },
    },
  };
  const starCheck = evaluateMajorEligibility(starGrad, csMajor);
  assert(
    starCheck.qualifiesMeritScholarship && starCheck.meritScholarshipApprovalChance >= 0.7,
    '95% grades / 90 Smarts with club leadership qualifies for competitive Full Ride'
  );
  const committeeMiss = enrollInUniversity(starGrad, 'cs', 'scholarship', () => 0.99);
  assert(
    !committeeMiss.enrolled && committeeMiss.outcome.title === 'Full-Ride Committee Declined',
    'Competitive Full-Ride committee roll rejects on high RNG roll'
  );
  const fullRideEnrolled = enrollInUniversity(starGrad, 'cs', 'scholarship', () => 0.01);
  assert(
    fullRideEnrolled.enrolled &&
      fullRideEnrolled.character.education.university?.fundingType === 'scholarship_merit' &&
      fullRideEnrolled.character.education.studentDebt === 0,
    'Winning Full-Ride committee roll grants $0 tuition scholarship_merit'
  );

  // Dropping below 85% upkeep sets warning Year 1, revokes to student_loan Year 2
  const slippedYr1: CharacterProfile = {
    ...fullRideEnrolled.character,
    stats: { ...fullRideEnrolled.character.stats, smarts: 60 },
    education: { ...fullRideEnrolled.character.education, grades: 80 },
  };
  const warnStep = progressEducationForYear(slippedYr1, 19);
  assert(
    warnStep.education.scholarshipWarningIssued &&
      warnStep.education.university?.fundingType === 'scholarship_merit' &&
      warnStep.events.some((e) => e.title === 'Scholarship At Risk'),
    'First year below 85% upkeep issues Scholarship At Risk warning without revoking yet'
  );

  const slippedYr2: CharacterProfile = {
    ...slippedYr1,
    age: 19,
    education: { ...warnStep.education, grades: 75 },
  };
  const revokeStep = progressEducationForYear(slippedYr2, 20);
  assert(
    !revokeStep.education.scholarshipWarningIssued &&
      revokeStep.education.university?.fundingType === 'student_loan' &&
      revokeStep.education.studentDebt === csMajor.tuitionPerYear &&
      revokeStep.events.some((e) => e.title === 'Scholarship Revoked'),
    'Second year below 85% revokes merit scholarship to student_loan and charges tuition'
  );
}

// 7. SSR rendering checks for Study Harder (3x/yr), Probation/Scholarship warnings & 50% scholarship card
{
  const probationUniChar = makeStudentCharacter({
    age: 19,
    occupation: 'University Student',
    education: {
      ...createInitialEducation(),
      currentStage: 'university',
      schoolName: 'Seattle State University',
      stageStartAge: 18,
      yearInStage: 2,
      totalYearsInStage: 4,
      gradeLevelLabel: 'Sophomore (Year 2) • Computer Science',
      grades: 52,
      popularity: 60,
      academicProbationYears: 1,
      scholarshipWarningIssued: true,
      university: {
        universityName: 'Seattle State University',
        majorId: 'cs',
        majorName: 'Computer Science',
        degreeTitle: 'B.S. in Computer Science',
        year: 2,
        totalYears: 4,
        fundingType: 'scholarship_merit',
        tuitionPerYear: 11500,
      },
    },
  });

  const schoolHtml = renderToStaticMarkup(
    React.createElement(SchoolScreen, {
      character: probationUniChar,
      onUpdateCharacter: () => {},
    })
  );
  assert(
    schoolHtml.includes('Study Harder') &&
      schoolHtml.includes('0/3') &&
      !schoolHtml.includes('Study Pace') &&
      !schoolHtml.includes('>Coast<') &&
      !schoolHtml.includes('>Steady<') &&
      !schoolHtml.includes('>Grind<') &&
      schoolHtml.includes('Academic Probation:') &&
      schoolHtml.includes('Scholarship At Risk:'),
    'SchoolScreen SSR renders 3x/yr Study Harder control without Study Pace selector and shows Probation / Scholarship warnings'
  );

  const modalUnusedHtml = renderToStaticMarkup(
    React.createElement(SchoolActivitiesModal, {
      isOpen: true,
      onClose: () => {},
      character: probationUniChar,
      onStudyHarder: () => {},
      onSlackOff: () => {},
      onAskForTutor: () => {},
      onOpenDirectory: () => {},
      onPracticeActivity: () => {},
      onQuitActivity: () => {},
      onOpenDropOut: () => {},
    })
  );
  assert(
    modalUnusedHtml.includes('Study (0/3)'),
    'SchoolActivitiesModal SSR renders Study (0/3) when unused'
  );

  const maxedUniChar: CharacterProfile = {
    ...probationUniChar,
    education: {
      ...probationUniChar.education,
      yearActions: {
        ...probationUniChar.education.yearActions,
        studiedHard: true,
        studyHarderCount: 3,
      },
    },
  };
  const modalMaxedHtml = renderToStaticMarkup(
    React.createElement(SchoolActivitiesModal, {
      isOpen: true,
      onClose: () => {},
      character: maxedUniChar,
      onStudyHarder: () => {},
      onSlackOff: () => {},
      onAskForTutor: () => {},
      onOpenDirectory: () => {},
      onPracticeActivity: () => {},
      onQuitActivity: () => {},
      onOpenDropOut: () => {},
    })
  );
  assert(
    modalMaxedHtml.includes('Max (3/3)'),
    'SchoolActivitiesModal SSR renders Max (3/3) when 3 sessions are used'
  );

  const fundingHtml = renderToStaticMarkup(
    React.createElement(TuitionFundingStep, {
      programTitle: 'Computer Science',
      icon: '💻',
      durationYears: 4,
      tuitionPerYear: 11500,
      totalTuition: 46000,
      familyWealth: 'comfortable',
      scholarshipQualified: false,
      partialScholarshipQualified: true,
      onSelectFunding: () => {},
    })
  );
  assert(
    fundingHtml.includes('50% Partial Merit Scholarship') &&
      fundingHtml.includes('Apply for Full Scholarship'),
    'TuitionFundingStep SSR renders both 50% Partial Merit and Full Scholarship cards'
  );
}

// 8. Probation & Dismissal Popups + Student Loan Repayment + Academic Recovery Prep Course
{
  const preProbChar = makeStudentCharacter({
    age: 18,
    cash: 25000,
    stats: { health: 80, happiness: 70, smarts: 55, looks: 60, karma: 60 },
    education: {
      ...createInitialEducation(),
      currentStage: 'graduated',
      grades: 72,
      diplomas: ['High School Diploma'],
    },
  });
  const enrolled = enrollInUniversity(preProbChar, 'business', 'student_loan');
  assert(enrolled.enrolled, 'Test student enrolls in Business with student_loan');

  // Year 1 low grades -> Academic Probation popup notice
  const lowYear1Char: CharacterProfile = {
    ...enrolled.character,
    stats: { ...enrolled.character.stats, smarts: 20 },
    education: { ...enrolled.character.education, grades: 42 },
  };
  const yr1Step = progressEducationForYear(lowYear1Char, 19);
  const probChar: CharacterProfile = { ...lowYear1Char, age: 19, education: yr1Step.education };
  const probNotice = getSchoolMilestoneNotice(probChar);
  assert(
    probNotice !== null &&
      probNotice.milestoneType === 'academic_probation' &&
      probNotice.isWarning === true &&
      (probNotice.studentDebt ?? 0) > 0,
    'getSchoolMilestoneNotice surfaces academic_probation warning modal on Year 1 below passing'
  );

  // Year 2 still failing -> Academic Dismissal popup notice
  const lowYear2Char: CharacterProfile = {
    ...probChar,
    education: { ...probChar.education, grades: 35 },
  };
  const yr2Step = progressEducationForYear(lowYear2Char, 20);
  const dismissedChar: CharacterProfile = {
    ...lowYear2Char,
    age: 20,
    education: yr2Step.education,
  };
  const dismissalNotice = getSchoolMilestoneNotice(dismissedChar);
  assert(
    dismissalNotice !== null &&
      dismissalNotice.milestoneType === 'university_dismissal' &&
      dismissalNotice.isDismissal === true &&
      (dismissalNotice.studentDebt ?? 0) === yr2Step.education.studentDebt,
    'getSchoolMilestoneNotice surfaces university_dismissal modal with remaining studentDebt'
  );

  // SSR checks for Milestone modal (Probation & Dismissal) + UniversityApplicationModal hint
  const dismissalModalHtml = renderToStaticMarkup(
    React.createElement(SchoolMilestoneModal, {
      notice: dismissalNotice,
      onClose: () => {},
      onOpenSchoolTab: () => {},
    })
  );
  assert(
    dismissalModalHtml.includes('Academically Dismissed') &&
      dismissalModalHtml.includes('Remaining Student Debt') &&
      dismissalModalHtml.includes('Academic Prep Course'),
    'SchoolMilestoneModal renders dismissal warning, debt notice, and recovery hint'
  );

  const uniAppLowGpaHtml = renderToStaticMarkup(
    React.createElement(UniversityApplicationModal, {
      isOpen: true,
      character: dismissedChar,
      onEnroll: () => {},
      onClose: () => {},
    })
  );
  assert(
    uniAppLowGpaHtml.includes('Academic Prep Course'),
    'UniversityApplicationModal informs low-GPA players about Academic Prep Course'
  );

  // Dismissed student renders Academic Recovery & Student Loan Repayment on SchoolScreen
  const dismissedScreenHtml = renderToStaticMarkup(
    React.createElement(SchoolScreen, {
      character: dismissedChar,
      onUpdateCharacter: () => {},
    })
  );
  assert(
    dismissedScreenHtml.includes('Academically Dismissed') &&
      dismissedScreenHtml.includes('Academic Recovery') &&
      dismissedScreenHtml.includes('Student Loan Balance') &&
      dismissedScreenHtml.includes('Pay Off'),
    'SchoolScreen renders Academic Recovery and Student Loan Balance controls for dismissed student'
  );

  // Academic Prep Course rebuilds GPA cleanly so student can re-apply to university!
  const brokePrep = takeAcademicPrepCourse({ ...dismissedChar, cash: ACADEMIC_PREP_COST - 1 });
  assert(!brokePrep.ok, 'takeAcademicPrepCourse requires sufficient wallet cash');

  const prepYear1 = takeAcademicPrepCourse(dismissedChar);
  assert(
    prepYear1.ok &&
      prepYear1.character.cash === dismissedChar.cash - ACADEMIC_PREP_COST &&
      prepYear1.character.education.grades > dismissedChar.education.grades &&
      prepYear1.character.education.grades <= ACADEMIC_PREP_GRADE_CAP,
    'takeAcademicPrepCourse deducts $800 and raises GPA toward 85% cap'
  );
  const prepSameYear = takeAcademicPrepCourse(prepYear1.character);
  assert(!prepSameYear.ok, 'Cannot take Academic Prep Course twice in the same age');

  // After aging up and repeating Academic Prep Courses, student qualifies for Fine Arts (minGrades 55, minSmarts 45)
  let recovered: CharacterProfile = {
    ...prepYear1.character,
    stats: { ...prepYear1.character.stats, smarts: 55 },
  };
  let nextAge = 21;
  while (recovered.education.grades < 55 && nextAge <= 25) {
    const step = takeAcademicPrepCourse({ ...recovered, age: nextAge });
    assert(step.ok, `Academic Prep Course unlocks again at age ${nextAge}`);
    recovered = step.character;
    nextAge += 1;
  }
  assert(recovered.education.grades >= 55, 'Dismissed student GPA climbs above 55% after prep courses');

  const reEnrolled = enrollInUniversity(recovered, 'fine_arts', 'student_loan');
  assert(reEnrolled.enrolled, 'Dismissed student can successfully re-apply and re-enroll after Academic Prep');

  // Student Loan Repayment: partial payment then full payoff + guard checks
  const debtStart = reEnrolled.character.education.studentDebt;
  assert(debtStart > 0, 'Student carries positive studentDebt');
  const overBroke = repayStudentLoan({ ...reEnrolled.character, cash: 50 }, 100);
  assert(!overBroke.ok, 'repayStudentLoan rejects when wallet cash is insufficient');

  const partialPay = repayStudentLoan(reEnrolled.character, 5000);
  assert(
    partialPay.ok &&
      partialPay.paidAmount === 5000 &&
      partialPay.remainingDebt === debtStart - 5000 &&
      partialPay.character.education.studentDebt === debtStart - 5000 &&
      partialPay.character.cash === reEnrolled.character.cash - 5000,
    'Partial student loan payment deducts cash and reduces studentDebt cleanly'
  );

  const richPayoffChar: CharacterProfile = { ...partialPay.character, cash: 200000 };
  const fullPayoff = repayStudentLoan(richPayoffChar, partialPay.remainingDebt);
  assert(
    fullPayoff.ok &&
      fullPayoff.remainingDebt === 0 &&
      fullPayoff.character.education.studentDebt === 0 &&
      fullPayoff.character.cash === 200000 - partialPay.remainingDebt &&
      fullPayoff.character.stats.happiness === richPayoffChar.stats.happiness + 4 &&
      fullPayoff.character.timeline.at(-1)?.title === 'Student Loan Paid Off!',
    'Full student loan payoff clears studentDebt to 0 and awards +4 Happiness'
  );

  const zeroDebtAttempt = repayStudentLoan(fullPayoff.character, 100);
  assert(!zeroDebtAttempt.ok, 'repayStudentLoan rejects when studentDebt is already 0');
}

console.log('--- ALL EDUCATION SERVICE TESTS PASSED PERFECTLY! ---');
