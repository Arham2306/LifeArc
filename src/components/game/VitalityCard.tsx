import React from 'react'
import type { CharacterStats, StatKey } from '../../types/game'
import { VISIBLE_STATS } from '../../constants/stats'
import { getStressTierMeta } from '../../modules/character/services/stressService'

interface VitalityCardProps {
  stats: CharacterStats;
  onSelectStress?: () => void;
}

interface StatInfo {
  label: string;
  icon: string;
}

const STAT_INFO: Record<StatKey, StatInfo> = {
  health: { label: 'Health', icon: '❤️' },
  happiness: { label: 'Happiness', icon: '😄' },
  smarts: { label: 'Smarts', icon: '💡' },
  looks: { label: 'Looks', icon: '✨' },
  karma: { label: 'Karma', icon: '😇' },
  stress: { label: 'Stress', icon: '😰' },
};

/**
 * Returns dynamic stroke colors:
 * - Standard stats: >=70 green, 40-69 amber, <40 orange/red
 * - Stress (inverted): <35 green (calm), 35-64 amber, 65-84 orange, >=85 crimson
 */
function getStatColor(key: StatKey, value: number): { stroke: string; track: string } {
  if (key === 'stress') {
    return {
      stroke: getStressTierMeta(value).strokeColor,
      track: '#e2e8f0',
    };
  }
  if (value >= 70) {
    return { stroke: '#15803d', track: '#e2e8f0' };
  }
  if (value >= 40) {
    return { stroke: '#ca8a04', track: '#e2e8f0' };
  }
  return { stroke: '#ea580c', track: '#e2e8f0' };
}

const RADIUS = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS; // ~100.53

export const VitalityCard: React.FC<VitalityCardProps> = ({ stats, onSelectStress }) => {
  return (
    <div className="w-full py-1 px-0.5 select-none">
      <div className="grid grid-cols-5 gap-0.5 items-center justify-items-center">
        {VISIBLE_STATS.map((key) => {
          const info = STAT_INFO[key];
          const rawValue = stats[key] ?? 0;
          const clampedValue = Math.min(100, Math.max(0, Math.round(rawValue)));
          const strokeOffset = CIRCUMFERENCE - (CIRCUMFERENCE * clampedValue) / 100;
          const colors = getStatColor(key, clampedValue);
          const isStressButton = key === 'stress' && typeof onSelectStress === 'function';
          const titleText =
            key === 'stress'
              ? `${info.label}: ${clampedValue}% (${getStressTierMeta(clampedValue).label})`
              : `${info.label}: ${clampedValue}%`;

          const content = (
            <>
              <div className="relative w-11 h-11 flex items-center justify-center">
                <svg className="w-11 h-11 transform -rotate-90" viewBox="0 0 44 44">
                  <circle
                    cx="22"
                    cy="22"
                    r={RADIUS}
                    stroke={colors.track}
                    strokeWidth="4"
                    fill="white"
                  />
                  <circle
                    cx="22"
                    cy="22"
                    r={RADIUS}
                    stroke={colors.stroke}
                    strokeWidth="4"
                    strokeDasharray={CIRCUMFERENCE}
                    strokeDashoffset={strokeOffset}
                    strokeLinecap="round"
                    fill="transparent"
                    className="transition-all duration-500 ease-out"
                  />
                </svg>
                <span className="absolute font-black text-xs font-display text-slate-950 leading-none">
                  {clampedValue}
                </span>
              </div>

              <span className="text-[9px] font-black uppercase tracking-tight text-slate-800 mt-1 flex items-center justify-center gap-0.5 max-w-full">
                <span className="text-[10px] shrink-0 leading-none">{info.icon}</span>
                <span className="truncate">{info.label}</span>
              </span>
            </>
          );

          if (isStressButton) {
            return (
              <button
                key={key}
                type="button"
                onClick={onSelectStress}
                className="w-full flex flex-col items-center justify-center text-center group transition-transform hover:-translate-y-0.5 cursor-pointer"
                title={titleText}
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={key}
              className="w-full flex flex-col items-center justify-center text-center group transition-transform hover:-translate-y-0.5 cursor-default"
              title={titleText}
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
};
