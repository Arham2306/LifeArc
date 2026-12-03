import { useState } from 'react'
import { CartoonButton } from './components/ui/CartoonButton'
import { ActionOutcomeModal, type CustomStatDelta } from './components/ui/ActionOutcomeModal'
import { Badge } from './components/ui/Badge'
import { Modal } from './components/ui/Modal'
import {
  ProfileDashboard,
  LIFE_STAGES,
  getLifeStageForAge,
  type LifeStage,
} from './components/layout/ProfileDashboard'
import { BottomNav, type TabType } from './components/layout/BottomNav'
import { LifeTimeline } from './components/game/LifeTimeline'
import { VitalityCard } from './components/game/VitalityCard'
import { DeathModal } from './components/game/DeathModal'
import { StressBreakdownModal } from './components/game/StressBreakdownModal'
import { NewLifeScreen } from './modules/character/components/NewLifeScreen'
import { SchoolScreen } from './modules/education/components/SchoolScreen'
import { SchoolMilestoneModal } from './modules/education/components/SchoolMilestoneModal'
import { CareerScreen } from './modules/career/components/CareerScreen'
import { BusinessScreen } from './modules/business/components/BusinessScreen'
import { FiscalYearReportModal } from './modules/business/components/FiscalYearReportModal'
import { MenuScreen } from './components/layout/MenuScreen'
import { GameIntroPanel } from './components/layout/GameIntroPanel'
import { AssetsScreen } from './modules/assets/components/AssetsScreen'
import { HousingNoticeModal } from './modules/assets/components/HousingNoticeModal'
import {
  getHousingSummary,
  getPendingHousingNotice,
  hydrateHousingStateOnLoad,
  markHousingNoticeAcknowledged,
  resolvePostAgeUpModalStep,
} from './modules/assets/services/housingService'
import { LifestyleScreen } from './modules/lifestyle/components/LifestyleScreen'
import { PetsScreen } from './modules/pets/components/PetsScreen'
import { RelationshipsScreen } from './modules/relationships/components/RelationshipsScreen'
import { RomanceScreen } from './modules/romance/components/RomanceScreen'
import { hasActiveRomanticPartner } from './modules/romance/services/romanceService'
import { HealthcareScreen } from './modules/healthcare/components/HealthcareScreen'
import { ActivitiesScreen } from './modules/activities/components/ActivitiesScreen'
import { ACTIVITIES_MIN_AGE } from './modules/activities/data/activitiesCatalog'
import { CrimeScreen } from './modules/crime/components/CrimeScreen'
import { CourtDefenseModal } from './modules/crime/components/CourtDefenseModal'
import {
  buildPrisonReleaseNotice,
  CRIME_MENU_MIN_AGE,
  formatCrimeMoney,
  type PrisonReleaseNotice,
} from './modules/crime/components/crimeDisplay'
import {
  hasPendingCourtCase,
  isCurrentlyIncarcerated,
} from './modules/crime/services/crimeSelectors'
import { IdentityHeritageScreen } from './modules/identity/components/IdentityHeritageScreen'
import type { BusinessFiscalReport } from './modules/business/types'
import { getSchoolMilestoneNotice } from './modules/education/services/educationService'
import type { SchoolMilestoneNotice } from './modules/education/types'
import { ageUpCharacter } from './modules/aging/services/agingService'
import { finalizeCharacterDeath } from './modules/character/services/statService'
import {
  STRESS_BREAKDOWN_THRESHOLD,
  STRESS_CHILDHOOD_CUTOFF_AGE,
  acknowledgeStressBreakdown,
  evaluateStressBreakingPoint,
  getCharacterStress,
  isStressExhaustionLocked,
} from './modules/character/services/stressService'
import {
  isQueuedEventStillValid,
  resolveEventChoice,
  rollYearlyEventsForCharacter,
} from './modules/events/services/eventService'
import { EventModal, type EventResult } from './modules/events/components/EventModal'
import type { EventChoice, QueuedLifeEvent } from './modules/events/types'
import { BabyNamingModal } from './modules/romance/components/BabyNamingModal'
import type { CharacterProfile, PersonProfile, ChildProfile } from './types/game'

export default function App() {
  const [activeCharacter, setActiveCharacter] = useState<CharacterProfile | null>(null)
  const [currentTab, setCurrentTab] = useState<TabType>('life')
  const [selectedStage, setSelectedStage] = useState<LifeStage | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isDeathModalOpen, setIsDeathModalOpen] = useState(false)
  const [isStressModalOpen, setIsStressModalOpen] = useState(false)

  // Interactive event & school milestone state
  const [pendingEventQueue, setPendingEventQueue] = useState<QueuedLifeEvent[]>([])
  const [yearlyEventTotal, setYearlyEventTotal] = useState(0)
  const [yearlyEventIncarcerated, setYearlyEventIncarcerated] = useState(false)
  const [eventResult, setEventResult] = useState<EventResult | null>(null)
  const [schoolMilestone, setSchoolMilestone] = useState<SchoolMilestoneNotice | null>(null)
  const [isUniversityModalOpen, setIsUniversityModalOpen] = useState(false)
  const [isProfessionalModalOpen, setIsProfessionalModalOpen] = useState(false)
  const [activeFiscalReport, setActiveFiscalReport] = useState<BusinessFiscalReport | null>(null)
  const [pendingNewbornBirth, setPendingNewbornBirth] = useState<ChildProfile | null>(null)
  const [pendingPrisonRelease, setPendingPrisonRelease] = useState<PrisonReleaseNotice | null>(null)
  const [menuView, setMenuView] = useState<'hub' | 'relationships' | 'romance' | 'assets' | 'lifestyle' | 'pets' | 'healthcare' | 'activities' | 'crime' | 'identity'>('hub')
  const [openedIdentityFromDeath, setOpenedIdentityFromDeath] = useState(false)
  const [isHoldingCourtForArrest, setIsHoldingCourtForArrest] = useState(false)

  const handleStartLife = (newCharacter: CharacterProfile) => {
    setActiveCharacter(hydrateHousingStateOnLoad(newCharacter))
    setSelectedStage('childhood')
    setCurrentTab('life')
    setMenuView('hub')
    setOpenedIdentityFromDeath(false)
    setIsHoldingCourtForArrest(false)
    setPendingEventQueue([])
    setYearlyEventTotal(0)
    setYearlyEventIncarcerated(false)
    setEventResult(null)
    setIsDeathModalOpen(false)
    setIsStressModalOpen(false)
    setSchoolMilestone(null)
    setPendingNewbornBirth(null)
    setPendingPrisonRelease(null)
    setIsUniversityModalOpen(false)
    setIsProfessionalModalOpen(false)
    setActiveFiscalReport(null)
  }

  const pendingHousingNotice = activeCharacter
    ? getPendingHousingNotice(activeCharacter)
    : null
  const isAdmissionsModalOpen = isUniversityModalOpen || isProfessionalModalOpen
  const isCourtBlockingPostAgeUp =
    Boolean(activeCharacter && activeCharacter.isAlive && hasPendingCourtCase(activeCharacter)) ||
    isHoldingCourtForArrest

  const currentQueuedEvent = pendingEventQueue[0] ?? null
  const currentEventIndex =
    yearlyEventTotal > 0 ? yearlyEventTotal - pendingEventQueue.length + 1 : 0
  const currentBoundChild = currentQueuedEvent?.boundChildId
    ? (activeCharacter?.children ?? []).find((c) => c.id === currentQueuedEvent.boundChildId)
    : undefined
  const hasMoreValidEvents = Boolean(
    activeCharacter?.isAlive &&
      pendingEventQueue
        .slice(1)
        .some((queued) =>
          isQueuedEventStillValid(activeCharacter, queued, {
            incarceratedThisYear: yearlyEventIncarcerated,
          })
        )
  )

  const activePostAgeUpStep = activeCharacter
    ? resolvePostAgeUpModalStep({
        isDeathOpen: isDeathModalOpen,
        hasPrisonReleaseNotice: Boolean(pendingPrisonRelease),
        hasStressBreakdown: Boolean(activeCharacter.pendingStressBreakdown),
        hasBabyNotice: Boolean(pendingNewbornBirth),
        hasSchoolNotice: Boolean(schoolMilestone),
        isAdmissionsOpen: isAdmissionsModalOpen,
        hasHousingNotice: Boolean(pendingHousingNotice),
        hasFiscalReport: Boolean(activeFiscalReport),
        hasPendingEvent: Boolean(currentQueuedEvent),
        isCourtBlocking: isCourtBlockingPostAgeUp,
      })
    : null

  const showPrisonReleaseModal = activePostAgeUpStep === 'prison_release'
  const showStressBreakdownModal = activePostAgeUpStep === 'stress_breakdown'
  const showBabyModal = activePostAgeUpStep === 'baby'
  const showSchoolModal = activePostAgeUpStep === 'school'
  const showHousingModal = activePostAgeUpStep === 'housing'
  const showFiscalModal = activePostAgeUpStep === 'fiscal'
  const showEventModal = activePostAgeUpStep === 'event'

  const clearPostAgeUpQueues = () => {
    setPendingPrisonRelease(null)
    setPendingNewbornBirth(null)
    setSchoolMilestone(null)
    setActiveFiscalReport(null)
    setPendingEventQueue([])
    setYearlyEventTotal(0)
    setYearlyEventIncarcerated(false)
    setEventResult(null)
    setIsUniversityModalOpen(false)
    setIsProfessionalModalOpen(false)
  }

  const handleUpdateCharacter = (next: CharacterProfile) => {
    let candidate = next
    if (
      candidate.isAlive &&
      candidate.age >= STRESS_CHILDHOOD_CUTOFF_AGE &&
      getCharacterStress(candidate) >= STRESS_BREAKDOWN_THRESHOLD &&
      candidate.lastStressBreakdownAge !== candidate.age
    ) {
      candidate = evaluateStressBreakingPoint(candidate, {
        trigger: 'mid_year',
        age: candidate.age,
      }).character
    }

    if (activeCharacter?.isAlive && !candidate.isAlive) {
      const finalized = finalizeCharacterDeath(candidate)
      setActiveCharacter(finalized)
      setIsHoldingCourtForArrest(false)
      setCurrentTab('life')
      setMenuView('hub')
      clearPostAgeUpQueues()
      setIsDeathModalOpen(true)
      return
    }
    setActiveCharacter(candidate)
  }

  const handleAgeUp = () => {
    if (
      !activeCharacter ||
      !activeCharacter.isAlive ||
      isDeathModalOpen ||
      activeCharacter.pendingStressBreakdown ||
      pendingEventQueue.length > 0 ||
      schoolMilestone ||
      isAdmissionsModalOpen ||
      pendingHousingNotice ||
      activeFiscalReport ||
      pendingNewbornBirth ||
      pendingPrisonRelease ||
      hasPendingCourtCase(activeCharacter)
    ) {
      return
    }

    const incarceratedThisYear = isCurrentlyIncarcerated(activeCharacter)
    const agedCharacter = ageUpCharacter(activeCharacter)
    setActiveCharacter(agedCharacter)
    setSelectedStage(getLifeStageForAge(agedCharacter.age))

    if (!agedCharacter.isAlive) {
      clearPostAgeUpQueues()
      setIsDeathModalOpen(true)
      return
    }

    // Queue all triggered post-Age-Up notifications sequentially so closing one
    // modal never drops downstream milestones, housing notices, fiscal reports, or events.
    setPendingPrisonRelease(buildPrisonReleaseNotice(activeCharacter, agedCharacter))
    setPendingNewbornBirth(agedCharacter.newbornAnnouncement ?? null)
    setSchoolMilestone(getSchoolMilestoneNotice(agedCharacter))
    setActiveFiscalReport(
      incarceratedThisYear || isCurrentlyIncarcerated(agedCharacter)
        ? null
        : (agedCharacter.business?.lastFiscalReport ?? null)
    )
    const rolledEvents = rollYearlyEventsForCharacter(agedCharacter, { incarceratedThisYear })
    setPendingEventQueue(rolledEvents)
    setYearlyEventTotal(rolledEvents.length)
    setYearlyEventIncarcerated(incarceratedThisYear)
  }

  const handleConfirmBabyNaming = (firstName: string, lastName: string) => {
    if (!activeCharacter || !pendingNewbornBirth) return

    const updatedChildren = (activeCharacter.children || []).map((child) =>
      child.id === pendingNewbornBirth.id
        ? { ...child, firstName, lastName }
        : child
    )

    // Update the timeline birth event message with the chosen name
    const updatedTimeline = activeCharacter.timeline.map((evt) => {
      if (evt.title === 'Baby Born! 👶' && evt.age === activeCharacter.age) {
        return {
          ...evt,
          message: `You welcomed a beautiful newborn ${pendingNewbornBirth.gender === 'female' ? 'daughter' : 'son'}, ${firstName} ${lastName}, into the world! Welcome to parenthood! 🍼✨`,
        }
      }
      return evt
    })

    const updatedCharacter: CharacterProfile = {
      ...activeCharacter,
      children: updatedChildren,
      timeline: updatedTimeline,
      newbornAnnouncement: undefined,
    }

    setActiveCharacter(updatedCharacter)
    setPendingNewbornBirth(null)
  }

  const acknowledgeHousingModal = (afterAcknowledge?: () => void) => {
    setActiveCharacter((prev) => (prev ? markHousingNoticeAcknowledged(prev) : prev))
    afterAcknowledge?.()
  }

  const handleChooseOption = (
    choice: EventChoice,
    boundPerson?: PersonProfile,
    boundChild?: ChildProfile,
  ) => {
    if (!activeCharacter || !currentQueuedEvent) return

    const resolution = resolveEventChoice(
      activeCharacter,
      currentQueuedEvent.template,
      choice,
      boundPerson,
      boundChild ?? currentBoundChild,
    )
    setActiveCharacter(resolution.character)
    setEventResult({
      choice,
      message: resolution.message,
      applied: resolution.applied,
      personIntroduced: resolution.personIntroduced,
      childDeltaApplied: resolution.childDeltaApplied,
    })
  }

  const handleCloseEvent = () => {
    const diedDuringEvent = activeCharacter && !activeCharacter.isAlive
    setEventResult(null)
    if (diedDuringEvent || !activeCharacter) {
      clearPostAgeUpQueues()
      setIsDeathModalOpen(true)
      return
    }

    let nextCharacter = activeCharacter
    if (
      nextCharacter.isAlive &&
      nextCharacter.age >= STRESS_CHILDHOOD_CUTOFF_AGE &&
      getCharacterStress(nextCharacter) >= STRESS_BREAKDOWN_THRESHOLD &&
      nextCharacter.lastStressBreakdownAge !== nextCharacter.age
    ) {
      nextCharacter = evaluateStressBreakingPoint(nextCharacter, {
        trigger: 'mid_year',
        age: nextCharacter.age,
      }).character
      if (!nextCharacter.isAlive) {
        const finalized = finalizeCharacterDeath(nextCharacter)
        setActiveCharacter(finalized)
        clearPostAgeUpQueues()
        setIsDeathModalOpen(true)
        return
      }
      setActiveCharacter(nextCharacter)
    }

    const remaining = pendingEventQueue
      .slice(1)
      .filter((queued) =>
        isQueuedEventStillValid(nextCharacter, queued, {
          incarceratedThisYear: yearlyEventIncarcerated,
        })
      )

    if (remaining.length === 0) {
      setPendingEventQueue([])
      setYearlyEventTotal(0)
      setYearlyEventIncarcerated(false)
    } else {
      setPendingEventQueue(remaining)
    }
  }

  const handleRestart = () => {
    setActiveCharacter(null)
    setPendingEventQueue([])
    setYearlyEventTotal(0)
    setYearlyEventIncarcerated(false)
    setEventResult(null)
    setSchoolMilestone(null)
    setPendingNewbornBirth(null)
    setPendingPrisonRelease(null)
    setIsUniversityModalOpen(false)
    setIsProfessionalModalOpen(false)
    setActiveFiscalReport(null)
    setIsDeathModalOpen(false)
    setIsMenuOpen(false)
    setMenuView('hub')
    setOpenedIdentityFromDeath(false)
    setIsHoldingCourtForArrest(false)
  }

  const housingSummary = activeCharacter ? getHousingSummary(activeCharacter) : null

  // Filter journal by the selected life stage
  const activeStageId =
    selectedStage || (activeCharacter ? getLifeStageForAge(activeCharacter.age) : 'childhood')
  const currentStageInfo = LIFE_STAGES.find((s) => s.id === activeStageId)
  const filteredEvents =
    activeCharacter?.timeline.filter(
      (evt) =>
        !currentStageInfo ||
        (evt.age >= currentStageInfo.minAge && evt.age <= currentStageInfo.maxAge)
    ) || []

  return (
    <div className="h-screen max-h-screen w-screen overflow-hidden p-2 sm:p-4 flex items-center justify-center">
      <div className="w-full max-w-[1520px] h-full min-h-0 flex items-center justify-center lg:grid lg:grid-cols-[minmax(0,1fr)_430px_minmax(0,1fr)] lg:items-center lg:gap-8 xl:gap-10">
        <GameIntroPanel />

        {/* Mobile Simulation Frame */}
        <main className="w-full max-w-[430px] h-full sm:h-[94vh] max-h-[880px] cartoon-card rounded-[32px] overflow-hidden flex flex-col transition-all duration-200">
        {/* VIEW 1: Character Creation Screen */}
        {!activeCharacter ? (
          <div className="flex flex-col h-full min-h-0">
            <header className="bg-amber-400 border-b-[3px] border-slate-900 px-5 py-4 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-white border-2 border-slate-900 flex items-center justify-center p-1 overflow-hidden shadow-[2px_2px_0_#0f172a]">
                  <img
                    src="/lifearc-favicon.png"
                    alt="LifeArc logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h1 className="text-lg font-black text-slate-950 leading-tight">
                    LifeArc
                  </h1>
                  <p className="text-xs font-bold text-slate-800">
                    Create Your Character
                  </p>
                </div>
              </div>
              <Badge variant="slate" size="xs">
                Start Fresh
              </Badge>
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto cartoon-scrollbar">
              <NewLifeScreen onStartLife={handleStartLife} />
            </div>
          </div>
        ) : (
          /* VIEW 2: Active Life Simulation Dashboard */
          <div className="flex flex-col h-full min-h-0">
            <div className="flex-shrink-0">
              <ProfileDashboard
                character={activeCharacter}
                selectedStage={activeStageId}
                onSelectStage={setSelectedStage}
                onOpenMenu={() => setIsMenuOpen(true)}
                countryFlag={activeCharacter.flag || '🌐'}
              />
            </div>

            {/* TAB CONTENT: LIFE */}
            {currentTab === 'life' && (
              <div className="flex-1 min-h-0 flex flex-col bg-white p-3.5 pb-2">
                {/* 1. Life Journal Section (Takes all available middle height) */}
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between px-1 flex-shrink-0">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <span>{currentStageInfo?.icon}</span>
                      <span>{currentStageInfo?.label} Journal</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {filteredEvents.length} {filteredEvents.length === 1 ? 'event' : 'events'}
                    </span>
                  </div>

                  <LifeTimeline events={filteredEvents} stageLabel={currentStageInfo?.label} />
                </div>

                {/* 2. Pinned Bottom Dock: Housing Alert + Horizontal Stats Strip + Primary Action */}
                <div className="pt-1.5 flex flex-col gap-1.5 flex-shrink-0">
                  {activeCharacter.isAlive && housingSummary?.status === 'unhoused' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentTab('menu');
                        setMenuView('assets');
                      }}
                      className="w-full rounded-xl border-2 border-slate-900 bg-rose-100 hover:bg-rose-200 px-2.5 py-1.5 shadow-[1.5px_1.5px_0_#0f172a] flex items-center justify-between gap-2 text-[11px] font-black text-rose-950 transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        🏚️ Unhoused ({housingSummary.yearsUnhoused}y) • Losing Health &amp; Happiness yearly
                      </span>
                      <span className="shrink-0 underline">Buy Home →</span>
                    </button>
                  )}

                  {activeCharacter.isAlive && isStressExhaustionLocked(activeCharacter) && (
                    <button
                      type="button"
                      onClick={() => setIsStressModalOpen(true)}
                      className="w-full rounded-xl border-2 border-slate-900 bg-rose-100 hover:bg-rose-200 px-2.5 py-1.5 shadow-[1.5px_1.5px_0_#0f172a] flex items-center justify-between gap-2 text-[11px] font-black text-rose-950 transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        🔥 Burnout Lock (Stress {getCharacterStress(activeCharacter)}/100) • Unwind below 90
                      </span>
                      <span className="shrink-0 underline">Details →</span>
                    </button>
                  )}

                  <VitalityCard
                    stats={activeCharacter.stats}
                    onSelectStress={() => setIsStressModalOpen(true)}
                  />

                  {activeCharacter.isAlive ? (
                    <CartoonButton
                      variant="emerald"
                      size="lg"
                      fullWidth
                      onClick={handleAgeUp}
                      disabled={
                        !!activeCharacter.pendingStressBreakdown ||
                        pendingEventQueue.length > 0 ||
                        !!schoolMilestone ||
                        isAdmissionsModalOpen ||
                        !!pendingHousingNotice ||
                        !!activeFiscalReport ||
                        !!pendingNewbornBirth ||
                        hasPendingCourtCase(activeCharacter)
                      }
                      icon={<span className="text-xl">⏳</span>}
                    >
                      AGE UP (+1 YEAR) •{' '}
                      <span className="opacity-95 font-mono">Age {activeCharacter.age + 1}</span>
                    </CartoonButton>
                  ) : (
                    <CartoonButton
                      variant="amber"
                      size="lg"
                      fullWidth
                      onClick={handleRestart}
                      icon={<span className="text-xl">🕊️</span>}
                    >
                      START A NEW LIFE
                    </CartoonButton>
                  )}
                </div>
              </div>
            )}

            {/* TAB CONTENT: SCHOOL */}
            {currentTab === 'school' && (
              <div className="flex-1 min-h-0 overflow-y-auto cartoon-scrollbar bg-white">
                <SchoolScreen
                  character={activeCharacter}
                  onUpdateCharacter={handleUpdateCharacter}
                  isUniversityModalOpen={isUniversityModalOpen}
                  onSetUniversityModalOpen={setIsUniversityModalOpen}
                  isProfessionalModalOpen={isProfessionalModalOpen}
                  onSetProfessionalModalOpen={setIsProfessionalModalOpen}
                />
              </div>
            )}

            {/* TAB CONTENT: CAREERS */}
            {currentTab === 'careers' && (
              <div className="flex-1 min-h-0 overflow-y-auto cartoon-scrollbar bg-white">
                <CareerScreen
                  character={activeCharacter}
                  onUpdateCharacter={handleUpdateCharacter}
                  onOpenSchoolTab={() => setCurrentTab('school')}
                />
              </div>
            )}

            {/* TAB CONTENT: BUSINESS */}
            {currentTab === 'business' && (
              <div className="flex-1 min-h-0 overflow-y-auto cartoon-scrollbar bg-white">
                <BusinessScreen
                  character={activeCharacter}
                  onUpdateCharacter={handleUpdateCharacter}
                />
              </div>
            )}

            {/* TAB CONTENT: MENU & ACTIVITIES */}
            {currentTab === 'menu' && (
              <div className="flex-1 min-h-0 overflow-y-auto cartoon-scrollbar bg-white">
                {menuView === 'relationships' ? (
                  <RelationshipsScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'lifestyle' &&
                  activeCharacter.age >= 16 &&
                  !isCurrentlyIncarcerated(activeCharacter) ? (
                  <LifestyleScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'activities' &&
                  activeCharacter.age >= ACTIVITIES_MIN_AGE &&
                  !isCurrentlyIncarcerated(activeCharacter) ? (
                  <ActivitiesScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'pets' &&
                  activeCharacter.age >= 16 &&
                  !isCurrentlyIncarcerated(activeCharacter) ? (
                  <PetsScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'assets' && activeCharacter.age >= 18 ? (
                  <AssetsScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'romance' &&
                  activeCharacter.age >= 16 &&
                  (!isCurrentlyIncarcerated(activeCharacter) || hasActiveRomanticPartner(activeCharacter)) ? (
                  <RomanceScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                    onOpenRelationships={() => setMenuView('relationships')}
                  />
                ) : menuView === 'healthcare' &&
                  activeCharacter.age >= 6 &&
                  !isCurrentlyIncarcerated(activeCharacter) ? (
                  <HealthcareScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => setMenuView('hub')}
                  />
                ) : menuView === 'crime' && activeCharacter.age >= CRIME_MENU_MIN_AGE ? (
                  <CrimeScreen
                    character={activeCharacter}
                    onUpdateCharacter={handleUpdateCharacter}
                    onBackToMenu={() => {
                      setIsHoldingCourtForArrest(false);
                      setMenuView('hub');
                    }}
                    onArrestSummaryVisibilityChange={setIsHoldingCourtForArrest}
                  />
                ) : menuView === 'identity' ? (
                  <IdentityHeritageScreen
                    key={activeCharacter.id}
                    character={activeCharacter}
                    backLabel={openedIdentityFromDeath ? 'Obituary' : 'Menu'}
                    onBackToMenu={() => {
                      if (openedIdentityFromDeath) {
                        setOpenedIdentityFromDeath(false);
                        setMenuView('hub');
                        setCurrentTab('life');
                        setIsDeathModalOpen(true);
                      } else {
                        setMenuView('hub');
                      }
                    }}
                  />
                ) : (
                  <MenuScreen
                    character={activeCharacter}
                    onOpenRelationships={() => setMenuView('relationships')}
                    onOpenRomance={() => {
                      if (
                        activeCharacter.age >= 16 &&
                        (!isCurrentlyIncarcerated(activeCharacter) || hasActiveRomanticPartner(activeCharacter))
                      ) {
                        setMenuView('romance');
                      }
                    }}
                    onOpenAssets={() => {
                      if (activeCharacter.age >= 18) {
                        setMenuView('assets');
                      }
                    }}
                    onOpenLifestyle={() => {
                      if (
                        activeCharacter.age >= 16 &&
                        !isCurrentlyIncarcerated(activeCharacter)
                      ) {
                        setMenuView('lifestyle');
                      }
                    }}
                    onOpenActivities={() => {
                      if (
                        activeCharacter.age >= ACTIVITIES_MIN_AGE &&
                        !isCurrentlyIncarcerated(activeCharacter)
                      ) {
                        setMenuView('activities');
                      }
                    }}
                    onOpenPets={() => {
                      if (
                        activeCharacter.age >= 16 &&
                        !isCurrentlyIncarcerated(activeCharacter)
                      ) {
                        setMenuView('pets');
                      }
                    }}
                    onOpenHealthcare={() => {
                      if (
                        activeCharacter.age >= 6 &&
                        !isCurrentlyIncarcerated(activeCharacter)
                      ) {
                        setMenuView('healthcare');
                      }
                    }}
                    onOpenCrime={() => {
                      if (activeCharacter.age >= CRIME_MENU_MIN_AGE) {
                        setMenuView('crime');
                      }
                    }}
                    onOpenIdentity={() => {
                      setOpenedIdentityFromDeath(false);
                      setMenuView('identity');
                    }}
                  />
                )}
              </div>
            )}

            <div className="flex-shrink-0">
              <BottomNav
                currentTab={currentTab}
                onTabChange={(tab) => {
                  setCurrentTab(tab);
                  setOpenedIdentityFromDeath(false);
                  if (tab === 'menu') {
                    setIsHoldingCourtForArrest(false);
                    setMenuView('hub');
                  } else {
                    setIsHoldingCourtForArrest(false);
                  }
                }}
              />
            </div>
          </div>
        )}
        </main>

        <div className="hidden lg:block" aria-hidden="true" />
      </div>

      {/* Prison Sentence Completion Release Popup */}
      {showPrisonReleaseModal && activeCharacter && pendingPrisonRelease && (() => {
        const releaseDeltas: CustomStatDelta[] = [
          {
            label: 'Sentence Served',
            delta: `${pendingPrisonRelease.yearsTotal} yr(s)`,
            color: 'sky',
          },
          {
            label: 'Status',
            delta: `Free • ${pendingPrisonRelease.occupation}`,
            color: 'emerald',
          },
        ]
        if (pendingPrisonRelease.hasActiveProbation && pendingPrisonRelease.probationYearsRemaining > 0) {
          releaseDeltas.push({
            label: 'Probation',
            delta: `${pendingPrisonRelease.probationYearsRemaining} yr(s)`,
            color: 'amber',
          })
        }
        if (pendingPrisonRelease.unpaidLegalDebt > 0) {
          releaseDeltas.push({
            label: 'Legal Debt',
            delta: formatCrimeMoney(pendingPrisonRelease.unpaidLegalDebt),
            color: 'rose',
          })
        }
        if (pendingPrisonRelease.businessResumedName) {
          releaseDeltas.push({
            label: 'Business Resumed',
            delta: pendingPrisonRelease.businessResumedName,
            color: 'emerald',
          })
        }

        const followUpParts: string[] = []
        if (pendingPrisonRelease.hasActiveProbation && pendingPrisonRelease.probationYearsRemaining > 0) {
          followUpParts.push(
            `complete ${pendingPrisonRelease.probationYearsRemaining} year(s) of active probation`
          )
        }
        if (pendingPrisonRelease.unpaidLegalDebt > 0) {
          followUpParts.push(
            `pay off ${formatCrimeMoney(pendingPrisonRelease.unpaidLegalDebt)} in remaining fines/restitution`
          )
        }

        return (
          <ActionOutcomeModal
            isOpen={true}
            onClose={() => setPendingPrisonRelease(null)}
            title={pendingPrisonRelease.title}
            subtitle={pendingPrisonRelease.subtitle}
            icon="🔓"
            message={pendingPrisonRelease.message}
            statEffects={{ happiness: pendingPrisonRelease.happinessDelta }}
            customDeltas={releaseDeltas}
            alertCallout={
              followUpParts.length > 0
                ? {
                    title: 'Post-Release Obligations',
                    message: `Welcome back to society. Stay clean, ${followUpParts.join(' and ')}, and work toward clearing your criminal record in Crime & High Stakes.`,
                    variant: 'amber',
                  }
                : {
                    title: 'Fresh Start Unlocked',
                    message:
                      'Your sentence is finished. Free-world careers, housing, and dating are open again, and you can track future record relief eligibility in Crime & High Stakes.',
                    variant: 'emerald',
                  }
            }
            continueLabel="Step Into Freedom"
            continueVariant="emerald"
          />
        )
      })()}

      {/* 100-Stress Breaking Point Modal */}
      {showStressBreakdownModal && activeCharacter?.pendingStressBreakdown && (() => {
        const notice = activeCharacter.pendingStressBreakdown
        const canVisitDoctor =
          notice.triggeredHeartCondition &&
          activeCharacter.age >= 6 &&
          !isCurrentlyIncarcerated(activeCharacter)
        const canUnwindInActivities =
          activeCharacter.age >= ACTIVITIES_MIN_AGE &&
          !isCurrentlyIncarcerated(activeCharacter)

        const breakdownDeltas: CustomStatDelta[] = []
        if (notice.erBillPaid > 0) {
          breakdownDeltas.push({
            label: 'ER Urgent Care',
            delta: `-$${notice.erBillPaid.toLocaleString()}`,
            color: 'rose',
          })
        }
        if (notice.triggeredHeartCondition) {
          breakdownDeltas.push({
            label: 'Medical Alert',
            delta: 'Tired Heart',
            color: 'rose',
          })
        }
        breakdownDeltas.push({
          label: 'Burnout Lock',
          delta: 'Unwind < 90',
          color: 'amber',
        })

        const closeBreakdown = () => {
          setActiveCharacter((prev) => (prev ? acknowledgeStressBreakdown(prev) : prev))
        }

        return (
          <ActionOutcomeModal
            isOpen={true}
            onClose={closeBreakdown}
            title={notice.title}
            subtitle={notice.subtitle}
            icon="🚨"
            message={notice.message}
            statEffects={notice.statEffects}
            customDeltas={breakdownDeltas}
            alertCallout={
              notice.falloutDetails.length > 0
                ? {
                    title: 'Breaking Point Fallout',
                    message: notice.falloutDetails.map((line) => `• ${line}`).join('\n'),
                    variant: 'rose',
                  }
                : undefined
            }
            secondaryAction={
              canVisitDoctor
                ? {
                    label: 'Visit Doctor',
                    variant: 'rose',
                    onClick: () => {
                      closeBreakdown()
                      setCurrentTab('menu')
                      setMenuView('healthcare')
                    },
                  }
                : canUnwindInActivities
                  ? {
                      label: 'Unwind (Activities)',
                      variant: 'emerald',
                      onClick: () => {
                        closeBreakdown()
                        setCurrentTab('menu')
                        setMenuView('activities')
                      },
                    }
                  : undefined
            }
            continueLabel="Acknowledge"
            continueVariant="slate"
          />
        )
      })()}

      {/* School Enrollment & Graduation Milestone Modal */}
      {activeCharacter && (
        <SchoolMilestoneModal
          notice={showSchoolModal ? schoolMilestone : null}
          onClose={() => setSchoolMilestone(null)}
          onOpenSchoolTab={() => {
            setSchoolMilestone(null)
            setCurrentTab('school')
          }}
          onApplyUniversity={() => {
            setSchoolMilestone(null)
            setCurrentTab('school')
            setIsUniversityModalOpen(true)
          }}
          onApplyProfessional={() => {
            setSchoolMilestone(null)
            setCurrentTab('school')
            setIsProfessionalModalOpen(true)
          }}
          onOpenCareersTab={() => {
            setSchoolMilestone(null)
            setCurrentTab('careers')
          }}
        />
      )}

      {/* Baby Birth Announcement & Naming Modal */}
      {showBabyModal && activeCharacter && pendingNewbornBirth && (
        <BabyNamingModal
          isOpen={true}
          baby={pendingNewbornBirth}
          playerLastName={activeCharacter.lastName}
          partnerLastName={activeCharacter.partner?.lastName}
          onConfirm={handleConfirmBabyNaming}
        />
      )}

      {/* Age 18 Independence, Final Warning & Move-Out Housing Modal */}
      {activeCharacter && (
        <HousingNoticeModal
          isOpen={showHousingModal}
          noticeKind={showHousingModal ? pendingHousingNotice : null}
          character={activeCharacter}
          onBrowseHomes={() =>
            acknowledgeHousingModal(() => {
              setCurrentTab('menu')
              setMenuView('assets')
            })
          }
          onExploreCareers={() =>
            acknowledgeHousingModal(() => {
              setCurrentTab('careers')
            })
          }
          onDismiss={() => acknowledgeHousingModal()}
        />
      )}

      {/* Interactive Life Event */}
      {activeCharacter && (
        <EventModal
          key={currentQueuedEvent?.template.id ?? 'none'}
          event={showEventModal ? (currentQueuedEvent?.template ?? null) : null}
          character={activeCharacter}
          boundChild={currentBoundChild}
          eventIndex={currentEventIndex}
          eventTotal={yearlyEventTotal}
          hasMoreEvents={hasMoreValidEvents}
          result={eventResult}
          onChoose={handleChooseOption}
          onContinue={handleCloseEvent}
        />
      )}

      {/* Fiscal Year Financial Report Modal */}
      {activeCharacter && (
        <FiscalYearReportModal
          isOpen={showFiscalModal}
          businessName={activeCharacter.business?.name || 'Your Company'}
          report={activeFiscalReport}
          onClose={() => setActiveFiscalReport(null)}
        />
      )}

      {/* Non-dismissible Court Defense & Sentencing Modal */}
      {activeCharacter && (
        <CourtDefenseModal
          character={activeCharacter}
          pendingCase={activeCharacter.isAlive ? (activeCharacter.crime?.pendingCase ?? null) : null}
          onUpdateCharacter={handleUpdateCharacter}
          holdOpenForArrestSummary={isHoldingCourtForArrest}
        />
      )}

      {/* End of Life / Obituary Modal */}
      {activeCharacter && (
        <DeathModal
          character={activeCharacter}
          isOpen={isDeathModalOpen}
          onStartNewLife={handleRestart}
          onViewIdentity={() => {
            setIsDeathModalOpen(false)
            setOpenedIdentityFromDeath(true)
            setCurrentTab('menu')
            setMenuView('identity')
          }}
          onClose={() => setIsDeathModalOpen(false)}
        />
      )}

      {/* Stress Diagnostic Breakdown Modal */}
      {activeCharacter && (
        <StressBreakdownModal
          character={activeCharacter}
          isOpen={isStressModalOpen}
          onClose={() => setIsStressModalOpen(false)}
          onOpenActivities={() => {
            setIsStressModalOpen(false)
            setCurrentTab('menu')
            setMenuView('activities')
          }}
          onOpenLifestyle={() => {
            setIsStressModalOpen(false)
            setCurrentTab('menu')
            setMenuView('lifestyle')
          }}
        />
      )}

      {/* Game Menu */}
      <Modal
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        title="Game Menu"
        icon="⚙️"
        actions={
          <>
            <CartoonButton variant="rose" size="md" fullWidth onClick={handleRestart}>
              Start a New Life (Reset)
            </CartoonButton>
            <CartoonButton variant="white" size="md" fullWidth onClick={() => setIsMenuOpen(false)}>
              Continue Playing
            </CartoonButton>
          </>
        }
      >
        <p>
          Currently playing as{' '}
          <strong>
            {activeCharacter?.firstName} {activeCharacter?.lastName}
          </strong>{' '}
          (Age {activeCharacter?.age}).
        </p>
        <p className="text-xs text-slate-500">
          Want to start over with a fresh identity and birthplace?
        </p>
      </Modal>
    </div>
  );
}
