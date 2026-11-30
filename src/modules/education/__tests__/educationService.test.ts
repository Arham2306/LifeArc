import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CharacterProfile } from '../../../types/game';
import { createInitialCareerState } from '../../career/services/careerService';
import { SchoolScreen } from '../components/SchoolScreen';
import { TuitionFundingStep } from '../components/TuitionFundingStep';
import { getUniversityMajorById } from '../data/majors';
import {
  createInitialEducation,
  enrollInUniversity,
  evaluateMajorEligibility,
  expelFromHigherEducationForCrime,
  getAcademicWorkloadSummary,
  getSchoolMilestoneNotice,
  performStudyHarder,
  progressEducationForYear,
  setStudyPace,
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

// 3. K-12 passive coasting vs Grind/Study Harder (Age 5 -> 18)
{
  let passiveChar = makeStudentCharacter({
    age: 4,
    stats: { health: 90, happiness: 85, smarts: 88, looks: 75, karma: 85 },
  });
  for (let nextAge = 5; nextAge <= 18; nextAge++) {
    const res = progressEducationForYear(passiveChar, nextAge);
    passiveChar = { ...passiveChar, age: nextAge, education: res.education };
  }
  assert(
    passiveChar.education.grades < 93,
    `Coasting on steady with 88 Smarts cannot hit 93%+ full-ride threshold (got ${passiveChar.education.grades}%)`
  );

  let activeChar = makeStudentCharacter({
    age: 4,
    stats: { health: 90, happiness: 85, smarts: 88, looks: 75, karma: 85 },
  });
  activeChar = setStudyPace(activeChar, 'grind');
  for (let nextAge = 5; nextAge <= 18; nextAge++) {
    if (nextAge >= 14) {
      activeChar = performStudyHarder(activeChar).character;
    }
    const res = progressEducationForYear(activeChar, nextAge);
    activeChar = { ...activeChar, age: nextAge, education: res.education };
  }
  assert(
    activeChar.education.grades >= 88,
    `Active Grind + Study Harder achieves Honors grades by age 18 (got ${activeChar.education.grades}%)`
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

  // Force failing grades (< 55%) on Coast pace -> Year 1 triggers probation warning
  const failingYr1: CharacterProfile = setStudyPace(
    {
      ...enrolled.character,
      education: { ...enrolled.character.education, grades: 48 },
    },
    'coast'
  );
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
  const slippedYr1: CharacterProfile = setStudyPace(
    {
      ...fullRideEnrolled.character,
      stats: { ...fullRideEnrolled.character.stats, smarts: 60 },
      education: { ...fullRideEnrolled.character.education, grades: 80 },
    },
    'coast'
  );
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

// 7. SSR rendering checks for Study Pace, Probation/Scholarship warnings & 50% scholarship card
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
      studyPace: 'grind',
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
    schoolHtml.includes('Study Pace') &&
      schoolHtml.includes('Coast') &&
      schoolHtml.includes('Steady') &&
      schoolHtml.includes('Grind') &&
      schoolHtml.includes('Academic Probation:') &&
      schoolHtml.includes('Scholarship At Risk:'),
    'SchoolScreen SSR renders Study Pace selector and Probation / Scholarship warnings'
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

console.log('--- ALL EDUCATION SERVICE TESTS PASSED PERFECTLY! ---');
