import React, { useState } from 'react'
import { ArrowLeft, CheckCircle2, Lock } from 'lucide-react'
import { Modal } from '../../../components/ui/Modal'
import { CartoonButton } from '../../../components/ui/CartoonButton'
import { Badge } from '../../../components/ui/Badge'
import type { CharacterProfile } from '../../../types/game'
import { UNIVERSITY_MAJORS, getUniversityMajorById } from '../data/majors'
import { evaluateMajorEligibility } from '../services/educationService'
import { TuitionFundingStep } from './TuitionFundingStep'

interface UniversityApplicationModalProps {
  isOpen: boolean;
  character: CharacterProfile;
  onEnroll: (
    majorId: string,
    fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan'
  ) => void;
  onClose: () => void;
}

export const UniversityApplicationModal: React.FC<
  UniversityApplicationModalProps
> = ({ isOpen, character, onEnroll, onClose }) => {
  const [selectedMajorId, setSelectedMajorId] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedMajor = selectedMajorId
    ? getUniversityMajorById(selectedMajorId)
    : undefined;

  const selectedEligibility = selectedMajor
    ? evaluateMajorEligibility(character, selectedMajor)
    : null;

  const handleClose = () => {
    setSelectedMajorId(null);
    onClose();
  };

  const handleConfirmFunding = (
    fundingMethod: 'scholarship' | 'scholarship_partial' | 'parents' | 'student_loan'
  ) => {
    if (!selectedMajorId) return;
    onEnroll(selectedMajorId, fundingMethod);
    setSelectedMajorId(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={selectedMajor ? 'Choose Tuition & Funding' : 'Apply for University'}
      icon="🎓"
      actions={
        selectedMajor ? (
          <CartoonButton
            variant="white"
            size="md"
            fullWidth
            onClick={() => setSelectedMajorId(null)}
            icon={<ArrowLeft className="w-4 h-4 stroke-[2.5]" />}
          >
            Back to Majors
          </CartoonButton>
        ) : (
          <CartoonButton variant="white" size="md" fullWidth onClick={handleClose}>
            Maybe Later
          </CartoonButton>
        )
      }
    >
      {/* STEP 1: Select a University Major */}
      {!selectedMajor && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black text-slate-600">
              Select a 4-Year Undergraduate Major
            </span>
            <Badge variant="sky" size="xs">
              Grades: {character.education.grades}%
            </Badge>
          </div>

          {character.education.grades < 80 && (
            <div className="rounded-xl border-2 border-amber-600 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-950">
              Low GPA locking majors? Close this modal and take an Academic Prep Course ($800/yr) in the School tab to rebuild your standing up to 85%.
            </div>
          )}

          <div className="max-h-[350px] overflow-y-auto pr-1 space-y-2.5">
            {UNIVERSITY_MAJORS.map((major) => {
              const check = evaluateMajorEligibility(character, major);

              return (
                <div
                  key={major.id}
                  className={`
                    rounded-2xl border-2 p-3 flex flex-col gap-2 transition-all
                    ${
                      check.isAdmissible
                        ? 'bg-slate-50 border-slate-900 shadow-[1.5px_2px_0_#0f172a]'
                        : 'bg-slate-100/70 border-slate-300 opacity-80'
                    }
                  `}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white border-2 border-slate-900 flex items-center justify-center text-xl shadow-[1.5px_1.5px_0_#0f172a] flex-shrink-0">
                        {major.icon}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-black text-slate-950 text-xs leading-tight truncate">
                          {major.name}
                        </h4>
                        <p className="text-[10px] font-bold text-slate-500 truncate mt-0.5">
                          {major.degreeTitle} • ${major.tuitionPerYear.toLocaleString()}/yr
                        </p>
                      </div>
                    </div>

                    {check.isAdmissible ? (
                      <CartoonButton
                        variant="emerald"
                        size="sm"
                        onClick={() => setSelectedMajorId(major.id)}
                      >
                        Select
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

                  <div className="flex flex-wrap items-center gap-1">
                    {check.isAdmissible ? (
                      <Badge
                        variant="emerald"
                        size="xs"
                        icon={<CheckCircle2 className="w-3 h-3" />}
                      >
                        Admissible
                      </Badge>
                    ) : (
                      <Badge variant="rose" size="xs">
                        {check.reasonIfIneligible}
                      </Badge>
                    )}

                    {check.hasDisciplineBonus && (
                      <Badge variant="amber" size="xs">
                        ⭐ {check.disciplineYears} yr Track Bonus
                      </Badge>
                    )}

                    {check.isAdmissible &&
                    (check.qualifiesMeritScholarship || check.qualifiesAthleticScholarship) ? (
                      <Badge variant="emerald" size="xs">
                        🏆{' '}
                        {check.qualifiesAthleticScholarship
                          ? 'Athletic Scholarship'
                          : `Full-Ride (${Math.round(check.meritScholarshipApprovalChance * 100)}%)`}
                      </Badge>
                    ) : check.isAdmissible && check.qualifiesPartialScholarship ? (
                      <Badge variant="sky" size="xs">
                        🏅 50% Scholarship
                      </Badge>
                    ) : null}
                  </div>

                  <p className="text-[11px] font-bold text-slate-600 leading-snug">
                    {major.description}
                  </p>

                  <div className="rounded-xl bg-white/90 border border-slate-300 px-2.5 py-1.5 text-[10px] font-bold text-slate-500 truncate">
                    🎯 <span className="font-black text-slate-700">Careers:</span>{' '}
                    {major.careerUnlocks}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* STEP 2: Choose Funding Plan for Selected Major */}
      {selectedMajor && selectedEligibility && (
        <TuitionFundingStep
          programTitle={selectedMajor.name}
          degreeTitle={selectedMajor.degreeTitle}
          icon={selectedMajor.icon}
          programTypeLabel="4-Year Undergraduate Program"
          durationYears={4}
          tuitionPerYear={selectedMajor.tuitionPerYear}
          totalTuition={selectedMajor.tuitionPerYear * 4}
          familyWealth={character.parents.wealth}
          scholarshipQualified={
            selectedEligibility.qualifiesMeritScholarship ||
            selectedEligibility.qualifiesAthleticScholarship
          }
          scholarshipLabel="Apply for Full Scholarship (100%)"
          fullScholarshipOdds={
            selectedEligibility.qualifiesAthleticScholarship
              ? 1
              : selectedEligibility.meritScholarshipApprovalChance
          }
          scholarshipNote={
            selectedEligibility.qualifiesAthleticScholarship
              ? 'Qualified for 100% Athletic Division Scholarship (maintain 68%+ GPA)!'
              : selectedEligibility.qualifiesMeritScholarship
                ? `Competitive full ride (${Math.round(selectedEligibility.meritScholarshipApprovalChance * 100)}% committee odds) — maintain 85%+ GPA!`
                : 'Requires 93%+ Grades, 85+ Smarts & honors (or Varsity Captaincy)'
          }
          partialScholarshipQualified={selectedEligibility.qualifiesPartialScholarship}
          partialScholarshipLabel="50% Partial Merit Scholarship"
          partialScholarshipNote={
            selectedEligibility.qualifiesPartialScholarship
              ? `50% tuition grant ($${Math.round(selectedMajor.tuitionPerYear * 0.5).toLocaleString()}/yr via loan) — maintain 78%+ GPA!`
              : 'Requires 86%+ Grades & 75+ Smarts'
          }
          onSelectFunding={(method) => handleConfirmFunding(method)}
          onBack={() => setSelectedMajorId(null)}
        />
      )}
    </Modal>
  );
};

