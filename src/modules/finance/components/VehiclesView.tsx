import React, { useState } from 'react';
import { Car, Gem, Lock, Plane, Ship } from 'lucide-react';
import { ActionOutcomeModal } from '../../../components/ui/ActionOutcomeModal';
import { Badge } from '../../../components/ui/Badge';
import { CartoonButton } from '../../../components/ui/CartoonButton';
import type { CharacterProfile } from '../../../types/game';
import { hasLicense } from '../../activities/services/activitiesSelectors';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import {
  MAX_OWNED_VEHICLES,
  VEHICLE_CATALOG,
  getLicenseDisplayName,
} from '../data/vehicleCatalog';
import {
  getOwnedVehicles,
  getTotalVehiclesMarketValue,
} from '../services/financeSelectors';
import {
  calculateVehicleMaintenanceCost,
  estimateVehicleResaleValue,
  maintainVehicle,
  purchaseVehicle,
  sellVehicle,
} from '../services/vehicleService';
import type { FinanceActionResult, VehicleCategory } from '../types';

type VehicleFilter = 'garage' | VehicleCategory;

interface VehiclesViewProps {
  character: CharacterProfile;
  onUpdateCharacter: (updated: CharacterProfile) => void;
}

function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

const FILTER_TABS: ReadonlyArray<{ id: VehicleFilter; label: string }> = [
  { id: 'garage', label: 'Garage' },
  { id: 'car', label: 'Cars' },
  { id: 'watercraft', label: 'Boats' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'collectible', label: 'Luxury' },
];

function categoryIcon(category: VehicleCategory): React.ReactNode {
  if (category === 'watercraft') return <Ship className="w-4 h-4 text-slate-950 stroke-[2.5]" />;
  if (category === 'aircraft') return <Plane className="w-4 h-4 text-slate-950 stroke-[2.5]" />;
  if (category === 'collectible') return <Gem className="w-4 h-4 text-slate-950 stroke-[2.5]" />;
  return <Car className="w-4 h-4 text-slate-950 stroke-[2.5]" />;
}

export const VehiclesView: React.FC<VehiclesViewProps> = ({
  character,
  onUpdateCharacter,
}) => {
  const [filter, setFilter] = useState<VehicleFilter>('garage');
  const [outcome, setOutcome] = useState<{
    title: string;
    message: string;
    succeeded: boolean;
  } | null>(null);

  const incarcerated = isCurrentlyIncarcerated(character);
  const owned = getOwnedVehicles(character);
  const totalValue = getTotalVehiclesMarketValue(character);
  const annualUpkeep = owned.reduce((sum, item) => sum + item.annualUpkeep, 0);

  const handleResult = (title: string, res: FinanceActionResult) => {
    if (res.ok) {
      onUpdateCharacter(res.character);
    }
    setOutcome({
      title,
      message: res.ok
        ? (res.message ?? 'Completed.')
        : (res.reason ?? 'Could not complete action.'),
      succeeded: res.ok,
    });
  };

  const activeCategoryLicense =
    filter === 'car'
      ? 'drivers'
      : filter === 'watercraft'
        ? 'boating'
        : filter === 'aircraft'
          ? 'pilot'
          : null;
  const missingCategoryLicense =
    activeCategoryLicense !== null && !hasLicense(character, activeCategoryLicense);

  return (
    <div className="flex flex-col gap-3">
      {/* Garage Summary Card */}
      <div className="rounded-2xl border-2 border-slate-900 bg-amber-50 p-3.5 shadow-[2px_3px_0_#0f172a] flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-black uppercase text-amber-900">
              Garage &amp; Collectibles
            </div>
            <div className="text-base font-black font-mono text-slate-950">
              {money(totalValue)}
            </div>
          </div>
          <Badge variant="amber" size="xs">
            {owned.length} / {MAX_OWNED_VEHICLES} Owned
          </Badge>
        </div>
        <div className="text-[11px] font-bold text-slate-600">
          Annual upkeep &amp; insurance: <span className="font-mono text-slate-950">{money(annualUpkeep)}/yr</span>
        </div>
      </div>

      {incarcerated && (
        <div className="rounded-2xl border-2 border-rose-800 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-900 flex items-center gap-2">
          <Lock className="w-4 h-4 flex-shrink-0" />
          <span>Buying, selling, and servicing vehicles is locked while incarcerated.</span>
        </div>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2.5 py-1.5 rounded-xl border-2 border-slate-900 text-[11px] font-black transition-all cursor-pointer ${
              filter === tab.id
                ? 'bg-amber-400 text-slate-950 shadow-[1.5px_1.5px_0_#0f172a]'
                : 'bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
            {tab.id === 'garage' && owned.length > 0 ? ` (${owned.length})` : ''}
          </button>
        ))}
      </div>

      {missingCategoryLicense && activeCategoryLicense && (
        <div className="rounded-2xl border-2 border-amber-700 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-950">
          Requires a {getLicenseDisplayName(activeCategoryLicense)}. Earn it in{' '}
          <span className="font-black">Everyday Activities → Licenses &amp; Travel</span>.
        </div>
      )}

      {filter === 'garage' ? (
        <div className="flex flex-col gap-2">
          {owned.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center text-[11px] font-bold text-slate-500">
              Your garage is empty. Browse Cars, Boats, Aircraft, or Luxury Collectibles above.
            </div>
          ) : (
            owned.map((vehicle) => {
              const maintenanceCost = calculateVehicleMaintenanceCost(vehicle);
              const resale = estimateVehicleResaleValue(vehicle);
              return (
                <div
                  key={vehicle.id}
                  className="w-full rounded-2xl border-2 border-slate-900 bg-white p-3.5 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-xl border-2 border-slate-900 bg-amber-200 flex items-center justify-center flex-shrink-0">
                        {categoryIcon(vehicle.category)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-950 truncate">
                          {vehicle.name}
                        </div>
                        <div className="text-[10px] font-bold text-slate-500">
                          Bought Age {vehicle.purchaseAge} • Upkeep {money(vehicle.annualUpkeep)}/yr
                        </div>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="text-xs font-mono font-black text-slate-950">
                        {money(vehicle.marketValue)}
                      </div>
                      <div className="text-[10px] font-bold text-slate-500">
                        Resale {money(resale)}
                      </div>
                    </div>
                  </div>

                  {vehicle.category !== 'collectible' && (
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-600">
                      <span>Condition</span>
                      <Badge
                        variant={
                          vehicle.condition >= 75
                            ? 'emerald'
                            : vehicle.condition >= 45
                              ? 'amber'
                              : 'rose'
                        }
                        size="xs"
                      >
                        {vehicle.condition}%
                      </Badge>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {vehicle.category !== 'collectible' ? (
                      <CartoonButton
                        variant="white"
                        size="sm"
                        fullWidth
                        disabled={incarcerated || vehicle.condition >= 100 || character.cash < maintenanceCost}
                        onClick={() =>
                          handleResult('Service Vehicle', maintainVehicle(character, vehicle.id))
                        }
                      >
                        {vehicle.condition >= 100
                          ? '100% Condition'
                          : `Service (${money(maintenanceCost)})`}
                      </CartoonButton>
                    ) : (
                      <div className="flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-[10px] font-black text-emerald-800">
                        Appreciating Asset
                      </div>
                    )}
                    <CartoonButton
                      variant="amber"
                      size="sm"
                      fullWidth
                      disabled={incarcerated}
                      onClick={() =>
                        handleResult('Sell Asset', sellVehicle(character, vehicle.id))
                      }
                    >
                      Sell ({money(resale)})
                    </CartoonButton>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {VEHICLE_CATALOG.filter((item) => item.category === filter).map((item) => {
            const hasReqLicense =
              !item.requiredLicense || hasLicense(character, item.requiredLicense);
            const canAfford = character.cash >= item.price;
            const atCap = owned.length >= MAX_OWNED_VEHICLES;
            const disabled = incarcerated || !hasReqLicense || !canAfford || atCap;

            return (
              <div
                key={item.id}
                className="w-full rounded-2xl border-2 border-slate-900 bg-white p-3.5 shadow-[2px_2px_0_#0f172a] flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-xl border-2 border-slate-900 bg-amber-300 flex items-center justify-center flex-shrink-0">
                      {categoryIcon(item.category)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-black text-slate-950">{item.name}</div>
                      <div className="text-[10px] font-bold text-slate-500">
                        Upkeep {money(item.annualUpkeep)}/yr •{' '}
                        {item.annualValueRate >= 0
                          ? `+${(item.annualValueRate * 100).toFixed(1)}%/yr value`
                          : `${(item.annualValueRate * 100).toFixed(0)}%/yr depr`}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-black text-slate-950 flex-shrink-0">
                    {money(item.price)}
                  </span>
                </div>

                <p className="text-[11px] font-bold text-slate-600">{item.description}</p>

                <div className="flex flex-wrap gap-1.5">
                  {item.looksBonus > 0 && (
                    <Badge variant="sky" size="xs">
                      +{item.looksBonus} Looks
                    </Badge>
                  )}
                  {item.happinessBonus > 0 && (
                    <Badge variant="emerald" size="xs">
                      +{item.happinessBonus} Happy
                    </Badge>
                  )}
                  {item.requiredLicense && (
                    <Badge variant={hasReqLicense ? 'emerald' : 'rose'} size="xs">
                      {hasReqLicense
                        ? `${getLicenseDisplayName(item.requiredLicense)} Held`
                        : `Needs ${getLicenseDisplayName(item.requiredLicense)}`}
                    </Badge>
                  )}
                </div>

                <CartoonButton
                  variant={disabled ? 'slate' : 'emerald'}
                  size="sm"
                  fullWidth
                  disabled={disabled}
                  onClick={() =>
                    handleResult('Purchase Complete', purchaseVehicle(character, item.id))
                  }
                >
                  {atCap
                    ? `Garage Full (${MAX_OWNED_VEHICLES} Max)`
                    : !hasReqLicense
                      ? `Needs ${getLicenseDisplayName(item.requiredLicense)}`
                      : !canAfford
                        ? `Need ${money(item.price)} Cash`
                        : `Buy (${money(item.price)})`}
                </CartoonButton>
              </div>
            );
          })}
        </div>
      )}

      {outcome && (
        <ActionOutcomeModal
          isOpen
          onClose={() => setOutcome(null)}
          title={outcome.title}
          message={outcome.message}
          continueVariant={outcome.succeeded ? 'emerald' : 'amber'}
        />
      )}
    </div>
  );
};
