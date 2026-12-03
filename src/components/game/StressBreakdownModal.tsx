import React from 'react';
import { ACTIVITIES_MIN_AGE } from '../../modules/activities/data/activitiesCatalog';
import {
  STRESS_CHILDHOOD_CAP,
  STRESS_CHILDHOOD_CUTOFF_AGE,
  STRESS_EXHAUSTION_LOCK_MESSAGE,
  getStressBreakdown,
  isStressExhaustionLocked,
} from '../../modules/character/services/stressService';
import { isCurrentlyIncarcerated } from '../../modules/crime/services/crimeSelectors';
import { LIFESTYLE_MIN_AGE } from '../../modules/lifestyle/services/lifestyleService';
import type { CharacterProfile } from '../../types/game';
import { Badge } from '../ui/Badge';
import { CartoonButton } from '../ui/CartoonButton';
import { Modal } from '../ui/Modal';

interface StressBreakdownModalProps {
  character: CharacterProfile;
  isOpen: boolean;
  onClose: () => void;
  onOpenActivities?: () => void;
  onOpenLifestyle?: () => void;
}

/**
 * Mobile diagnostic modal explaining current Stress tier, active annual
 * pressures/buffers, projected next-year net delta, and quick ways to unwind.
 */
export const StressBreakdownModal: React.FC<StressBreakdownModalProps> = ({
  character,
  isOpen,
  onClose,
  onOpenActivities,
  onOpenLifestyle,
}) => {
  if (!isOpen) return null;

  const { stress, meta, drivers, projectedAnnualDelta } = getStressBreakdown(character);
  const pressureDrivers = drivers.filter((d) => d.category === 'pressure');
  const reliefDrivers = drivers.filter((d) => d.category === 'relief');
  const isIncarcerated = isCurrentlyIncarcerated(character);
  const canNavigateActions = character.isAlive && !isIncarcerated;
  const projectedLabel =
    projectedAnnualDelta > 0
      ? `+${projectedAnnualDelta}/yr`
      : `${projectedAnnualDelta}/yr`;

  const actions = (
    <>
      {canNavigateActions && character.age >= ACTIVITIES_MIN_AGE && onOpenActivities && (
        <CartoonButton variant="emerald" size="md" fullWidth onClick={onOpenActivities}>
          Open Everyday Activities
        </CartoonButton>
      )}
      {canNavigateActions && character.age >= LIFESTYLE_MIN_AGE && onOpenLifestyle && (
        <CartoonButton variant="white" size="md" fullWidth onClick={onOpenLifestyle}>
          Open Lifestyle &amp; Hobbies
        </CartoonButton>
      )}
      <CartoonButton variant="slate" size="md" fullWidth onClick={onClose}>
        Close
      </CartoonButton>
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Stress & Balance"
      icon="😰"
      maxWidth="sm"
      actions={actions}
    >
      {/* Status Header Card */}
      <div className="rounded-2xl border-2 border-slate-900 bg-slate-50 p-3.5 shadow-[2px_2px_0_#0f172a] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="font-display text-2xl font-black text-slate-950 leading-none">
              {stress}/100
            </span>
            <Badge variant={meta.badgeVariant} size="xs">
              {meta.label}
            </Badge>
          </div>
          <span
            className={`text-[11px] font-black px-2 py-0.5 rounded-full border ${
              projectedAnnualDelta > 0
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            Next year: {projectedLabel}
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-slate-200 border border-slate-900/20 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.max(4, stress)}%`,
              backgroundColor: meta.strokeColor,
            }}
          />
        </div>

        <p className="text-xs font-bold text-slate-700 leading-snug">{meta.summary}</p>
      </div>

      {/* Burnout Exhaustion Lock Notice */}
      {isStressExhaustionLocked(character) && (
        <div className="rounded-xl border-2 border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-950">
          🔥 <span className="font-black">Burnout Lock Active:</span> {STRESS_EXHAUSTION_LOCK_MESSAGE}{' '}
          High-strain actions (Work Harder, Study Harder, Gym Workout, Business Expansion) stay locked until Stress drops below 90.
        </div>
      )}

      {/* Childhood Cap Notice */}
      {character.age < STRESS_CHILDHOOD_CUTOFF_AGE && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-950">
          Childhood protection active: Stress cannot climb above {STRESS_CHILDHOOD_CAP} before Age{' '}
          {STRESS_CHILDHOOD_CUTOFF_AGE}.
        </div>
      )}

      {/* Pressure Drivers */}
      <div className="space-y-1.5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">
          Annual Pressure Drivers
        </h4>
        {pressureDrivers.length > 0 ? (
          <div className="space-y-1.5">
            {pressureDrivers.map((driver) => (
              <div
                key={driver.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-bold text-slate-800"
              >
                <span className="leading-snug">{driver.label}</span>
                <span className="shrink-0 font-black text-rose-700">
                  +{driver.delta}/yr
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">
            No major stress pressures right now.
          </p>
        )}
      </div>

      {/* Relief Buffers */}
      <div className="space-y-1.5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">
          Annual Relief Buffers
        </h4>
        <div className="space-y-1.5">
          {reliefDrivers.map((driver) => (
            <div
              key={driver.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-slate-800"
            >
              <span className="leading-snug">{driver.label}</span>
              <span className="shrink-0 font-black text-emerald-700">
                {driver.delta}/yr
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Ways to Unwind */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600">
          Ways to Unwind
        </h4>
        <ul className="text-xs font-semibold text-slate-600 space-y-1 leading-snug">
          <li>• Everyday Activities: Meditate (-6), Walk/Jog (-4), Spa (-10), Therapy (-16), or Vacations (-14 to -24).</li>
          <li>• Lifestyle &amp; Social: Hobbies (-3 to -4), Wellness Books (-4), Pets (-2), Hangouts (-2), Outings (-4) &amp; Calm Dates (-6).</li>
          <li>• Pacing: Ease off extra Study Harder sessions, Slack Off at work (-6), or host a Company Retreat (-6).</li>
        </ul>
      </div>
    </Modal>
  );
};
