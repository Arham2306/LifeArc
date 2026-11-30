import React, { useState } from 'react'
import { ArrowLeft, CheckCircle2, Lock } from 'lucide-react'
import { Modal } from '../../../components/ui/Modal'
import { CartoonButton } from '../../../components/ui/CartoonButton'
import { Badge } from '../../../components/ui/Badge'
import type { CharacterProfile } from '../../../types/game'
import {
  PROFESSIONAL_SCHOOLS_CATALOG,
  getProfessionalSchoolById,
} from '../data/professionalSchools'
import { evaluateProfessionalSchoolEligibility } from '../services/educationService'
import { TuitionFundingStep } from './TuitionFundingStep'

interface ProfessionalSchoolModalProps {
  isOpen: boolean;
  character: CharacterProfile;
  onEnroll: (
    schoolId: string,
    fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan'
  ) => void;
  onClose: () => void;
}

export const ProfessionalSchoolModal: React.FC<ProfessionalSchoolModalProps> = ({
  isOpen,
  character,
  onEnroll,
  onClose,
}) => {
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedSchool = selectedSchoolId
    ? getProfessionalSchoolById(selectedSchoolId)
    : undefined;

  const selectedEligibility = selectedSchool
    ? evaluateProfessionalSchoolEligibility(character, selectedSchool)
    : null;

  const handleClose = () => {
    setSelectedSchoolId(null);
    onClose();
  };

  const handleConfirmFunding = (
    fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan'
  ) => {
    if (!selectedSchoolId) return;
    onEnroll(selectedSchoolId, fundingMethod);
    setSelectedSchoolId(null);
  };

  const totalTuition = selectedSchool
    ? selectedSchool.tuitionPerYear * selectedSchool.durationYears
    : 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        selectedSchool
          ? 'Professional School Funding'
          : 'Professional & Graduate Schools'
      }
      icon="🏛️"
      actions={
        selectedSchool ? (
          <CartoonButton
            variant="white"
            size="md"
            fullWidth
            onClick={() => setSelectedSchoolId(null)}
            icon={<ArrowLeft className="w-4 h-4 stroke-[2.5]" />}
          >
            Back to Programs
          </CartoonButton>
        ) : (
          <CartoonButton variant="white" size="md" fullWidth onClick={handleClose}>
            Maybe Later
          </CartoonButton>
        )
      }
    >
      {/* STEP 1: Select a Professional / Graduate Program */}
      {!selectedSchool && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black text-slate-600">
              Specialized Graduate & Doctoral Programs
            </span>
            <div className="flex items-center gap-1.5">
              <Badge variant="sky" size="xs">
                Grades: {character.education.grades}%
              </Badge>
              <Badge variant="amber" size="xs">
                Smarts: {character.stats.smarts}
              </Badge>
            </div>
          </div>

          <div className="max-h-[380px] overflow-y-auto pr-1 space-y-2.5">
            {PROFESSIONAL_SCHOOLS_CATALOG.map((school) => {
              const check = evaluateProfessionalSchoolEligibility(character, school);
              const programTuition = school.tuitionPerYear * school.durationYears;

              return (
                <div
                  key={school.id}
                  className={`
                    rounded-2xl border-2 p-3 flex flex-col gap-2 transition-all
                    ${
                      check.isAdmissible
                        ? 'bg-slate-50 border-slate-900 shadow-[1.5px_2px_0_#0f172a]'
                        : 'bg-slate-100/80 border-slate-300 opacity-80'
                    }
                  `}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white border-2 border-slate-900 flex items-center justify-center text-xl shadow-[1.5px_1.5px_0_#0f172a] flex-shrink-0">
                        {school.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-black text-slate-950 text-xs leading-tight truncate">
                            {school.name}
                          </h4>
                          <Badge variant="slate" size="xs">
                            {school.durationYears} {school.durationYears === 1 ? 'Year' : 'Years'}
                          </Badge>
                        </div>
                        <p className="text-[10px] font-bold text-slate-600 truncate mt-0.5">
                          {school.degreeAwarded}
                        </p>
                      </div>
                    </div>

                    {check.alreadyEarned ? (
                      <Badge variant="emerald" size="xs">
                        🎓 Earned
                      </Badge>
                    ) : check.isAdmissible ? (
                      <CartoonButton
                        variant="emerald"
                        size="sm"
                        onClick={() => setSelectedSchoolId(school.id)}
                      >
                        Apply
                      </CartoonButton>
                    ) : (
                      <Badge
                        variant="rose"
                        size="xs"
                        icon={<Lock className="w-3 h-3" />}
                      >
                        Locked
                      </Badge>
                    )}
                  </div>

                  {/* Prerequisites & Requirements Pill Row */}
                  <div className="flex flex-wrap items-center gap-1">
                    {/* Degree Requirement Badge */}
                    {school.requiredDegreeTitles.length === 0 ? (
                      <Badge variant="emerald" size="xs">
                        High School Diploma (Open)
                      </Badge>
                    ) : check.hasRequiredDegree ? (
                      <Badge
                        variant="emerald"
                        size="xs"
                        icon={<CheckCircle2 className="w-3 h-3" />}
                      >
                        Degree Prereq Met
                      </Badge>
                    ) : (
                      <Badge
                        variant="rose"
                        size="xs"
                        icon={<Lock className="w-3 h-3" />}
                      >
                        Req: {school.requiredDegreeTitles[0]}
                      </Badge>
                    )}

                    {/* Minimum Academic Standing */}
                    <Badge
                      variant={
                        character.education.grades >= school.minGrades
                          ? 'slate'
                          : 'rose'
                      }
                      size="xs"
                    >
                      Min {school.minGrades}% Grades
                    </Badge>

                    {/* Minimum Smarts */}
                    <Badge
                      variant={
                        character.stats.smarts >= school.minSmarts
                          ? 'slate'
                          : 'rose'
                      }
                      size="xs"
                    >
                      Min {school.minSmarts} Smarts
                    </Badge>

                    {/* Minimum Health if applicable (Flight School) */}
                    {school.minHealth && (
                      <Badge
                        variant={
                          character.stats.health >= school.minHealth
                            ? 'slate'
                            : 'rose'
                        }
                        size="xs"
                      >
                        Min {school.minHealth} Health
                      </Badge>
                    )}

                    {/* Merit Scholarship Indicator */}
                    {check.isAdmissible && check.qualifiesMeritScholarship ? (
                      <Badge variant="emerald" size="xs">
                        🏆 Full Fellowship ({Math.round(check.meritScholarshipApprovalChance * 100)}%)
                      </Badge>
                    ) : check.isAdmissible && check.qualifiesPartialScholarship ? (
                      <Badge variant="sky" size="xs">
                        🏅 50% Fellowship
                      </Badge>
                    ) : null}
                  </div>

                  {/* Description & Career Unlocks */}
                  <p className="text-[10px] font-bold text-slate-600 leading-snug">
                    {school.description}
                  </p>
                  <p className="text-[9px] font-black text-amber-700 leading-snug">
                    ✨ Unlocks: {school.careerUnlocks}
                  </p>

                  {/* Financial Overview */}
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 pt-0.5 border-t border-slate-200">
                    <span>
                      Tuition: ${school.tuitionPerYear.toLocaleString()} / year
                    </span>
                    <span className="font-mono font-black text-slate-800">
                      Total: ${programTuition.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* STEP 2: Choose Tuition Funding for Selected Program */}
      {selectedSchool && (
        <TuitionFundingStep
          programTitle={selectedSchool.name}
          degreeTitle={selectedSchool.degreeAwarded}
          icon={selectedSchool.icon}
          programTypeLabel="Admitted Graduate Candidate"
          durationYears={selectedSchool.durationYears}
          tuitionPerYear={selectedSchool.tuitionPerYear}
          totalTuition={totalTuition}
          familyWealth={character.parents.wealth}
          scholarshipQualified={Boolean(selectedEligibility?.qualifiesMeritScholarship)}
          scholarshipLabel="Presidential Full Fellowship (100%)"
          fullScholarshipOdds={selectedEligibility?.meritScholarshipApprovalChance}
          scholarshipNote={
            selectedEligibility?.qualifiesMeritScholarship
              ? `Competitive 100% grant (${Math.round(selectedEligibility.meritScholarshipApprovalChance * 100)}% committee odds) — maintain 85%+ GPA`
              : 'Requires 94%+ Grades & 88+ Smarts'
          }
          partialScholarshipQualified={Boolean(selectedEligibility?.qualifiesPartialScholarship)}
          partialScholarshipLabel="Graduate Merit Fellowship (50% Off)"
          partialScholarshipNote={
            selectedEligibility?.qualifiesPartialScholarship
              ? `Covers half ($${Math.round(selectedSchool.tuitionPerYear * 0.5).toLocaleString()}/yr via loan) — maintain 78%+ GPA`
              : 'Requires 88%+ Grades & 78+ Smarts'
          }
          onSelectFunding={(method) => handleConfirmFunding(method)}
          onBack={() => setSelectedSchoolId(null)}
        />
      )}
    </Modal>
  );
};
