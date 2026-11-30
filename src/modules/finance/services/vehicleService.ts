import type { CharacterProfile, LifeEvent } from '../../../types/game';
import { createId } from '../../../utils/id';
import { hasLicense } from '../../activities/services/activitiesSelectors';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import { applyEffects } from '../../character/services/statService';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import { FINANCE_MIN_AGE } from '../data/bankingCatalog';
import {
  MAX_OWNED_VEHICLES,
  VEHICLE_RESALE_RATE,
  getLicenseDisplayName,
  getVehicleListing,
} from '../data/vehicleCatalog';
import type { FinanceActionResult, OwnedVehicle, PlayerFinanceState } from '../types';
import { getSanitizedFinanceState } from './financeSelectors';

function vehicleEvent(
  character: CharacterProfile,
  title: string,
  message: string,
  icon = '🚘',
): LifeEvent {
  return {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title,
    message,
    category: 'money',
    icon,
  };
}

function validateVehicleAccess(character: CharacterProfile, label: string): string | null {
  if (!character.isAlive) return `${label} is unavailable after death.`;
  if (character.age < FINANCE_MIN_AGE) {
    return `${label} unlocks at age ${FINANCE_MIN_AGE}.`;
  }
  if (isCurrentlyIncarcerated(character)) {
    return `${label} is locked while incarcerated.`;
  }
  return null;
}

export function estimateVehicleResaleValue(vehicle: OwnedVehicle): number {
  if (vehicle.category === 'collectible') {
    return Math.round(vehicle.marketValue * VEHICLE_RESALE_RATE);
  }
  const condFactor = 0.6 + 0.4 * (Math.max(0, Math.min(100, vehicle.condition)) / 100);
  return Math.round(vehicle.marketValue * condFactor * VEHICLE_RESALE_RATE);
}

export function calculateVehicleMaintenanceCost(vehicle: OwnedVehicle): number {
  if (vehicle.condition >= 100) return 0;
  const missingFraction = (100 - Math.max(0, Math.min(100, vehicle.condition))) / 100;
  return Math.max(150, Math.round(vehicle.purchasePrice * 0.04 * missingFraction));
}

export function purchaseVehicle(
  character: CharacterProfile,
  catalogId: string,
): FinanceActionResult {
  const blocked = validateVehicleAccess(character, 'Vehicles & luxury purchases');
  if (blocked) return { character, ok: false, reason: blocked };

  const item = getVehicleListing(catalogId);
  if (!item) return { character, ok: false, reason: 'Selected item was not found.' };

  if (item.requiredLicense && !hasLicense(character, item.requiredLicense)) {
    const label = getLicenseDisplayName(item.requiredLicense);
    return {
      character,
      ok: false,
      reason: `Requires a ${label}. Earn it first in Everyday Activities → Licenses & Travel.`,
    };
  }

  const finance = getSanitizedFinanceState(character);
  const ownedVehicles = finance.vehicles ?? [];
  if (ownedVehicles.length >= MAX_OWNED_VEHICLES) {
    return {
      character,
      ok: false,
      reason: `Garage limit reached (max ${MAX_OWNED_VEHICLES} vehicles & collectibles).`,
    };
  }

  if (character.cash < item.price) {
    return {
      character,
      ok: false,
      reason: `You need $${item.price.toLocaleString()} in wallet cash to buy ${item.name}.`,
    };
  }

  const newVehicle: OwnedVehicle = {
    id: createId(),
    catalogId: item.id,
    name: item.name,
    category: item.category,
    purchasePrice: item.price,
    marketValue: item.price,
    annualUpkeep: item.annualUpkeep,
    condition: 100,
    purchaseAge: character.age,
  };

  const nextFinance: PlayerFinanceState = {
    ...finance,
    vehicles: [...ownedVehicles, newVehicle],
  };

  const { character: withStats } = applyEffects(
    {
      ...character,
      cash: Math.round(character.cash - item.price),
      finance: nextFinance,
      timeline: [
        ...character.timeline,
        vehicleEvent(
          character,
          `Acquired ${item.name}`,
          `Purchased ${item.name} for $${item.price.toLocaleString()}.`,
          item.category === 'watercraft'
            ? '🛥️'
            : item.category === 'aircraft'
              ? '✈️'
              : item.category === 'collectible'
                ? '⌚'
                : '🚘',
        ),
      ],
    },
    {
      happiness: item.happinessBonus,
      looks: item.looksBonus,
    },
  );

  const updated = stampPlayerNetWorth(withStats);
  return {
    character: updated,
    ok: true,
    message: `Purchased ${item.name} for $${item.price.toLocaleString()}!`,
  };
}

export function sellVehicle(
  character: CharacterProfile,
  vehicleId: string,
): FinanceActionResult {
  const blocked = validateVehicleAccess(character, 'Selling vehicles & collectibles');
  if (blocked) return { character, ok: false, reason: blocked };

  const finance = getSanitizedFinanceState(character);
  const vehicles = finance.vehicles ?? [];
  const target = vehicles.find((v) => v.id === vehicleId);
  if (!target) return { character, ok: false, reason: 'Owned item not found.' };

  const resale = estimateVehicleResaleValue(target);
  const nextFinance: PlayerFinanceState = {
    ...finance,
    vehicles: vehicles.filter((v) => v.id !== vehicleId),
  };

  const updated = stampPlayerNetWorth({
    ...character,
    cash: Math.round(character.cash + resale),
    finance: nextFinance,
    timeline: [
      ...character.timeline,
      vehicleEvent(
        character,
        `Sold ${target.name}`,
        `Sold ${target.name} for $${resale.toLocaleString()}.`,
        '💵',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Sold ${target.name} for $${resale.toLocaleString()}.`,
  };
}

export function maintainVehicle(
  character: CharacterProfile,
  vehicleId: string,
): FinanceActionResult {
  const blocked = validateVehicleAccess(character, 'Vehicle maintenance');
  if (blocked) return { character, ok: false, reason: blocked };

  const finance = getSanitizedFinanceState(character);
  const vehicles = finance.vehicles ?? [];
  const target = vehicles.find((v) => v.id === vehicleId);
  if (!target) return { character, ok: false, reason: 'Owned item not found.' };
  if (target.condition >= 100) {
    return { character, ok: false, reason: `${target.name} is already in 100% condition.` };
  }

  const cost = calculateVehicleMaintenanceCost(target);
  if (character.cash < cost) {
    return {
      character,
      ok: false,
      reason: `Maintenance costs $${cost.toLocaleString()} in wallet cash.`,
    };
  }

  const nextVehicles = vehicles.map((v) =>
    v.id === vehicleId ? { ...v, condition: 100 } : v,
  );

  const updated = stampPlayerNetWorth({
    ...character,
    cash: Math.round(character.cash - cost),
    finance: {
      ...finance,
      vehicles: nextVehicles,
    },
    timeline: [
      ...character.timeline,
      vehicleEvent(
        character,
        `Serviced ${target.name}`,
        `Restored ${target.name} to 100% condition for $${cost.toLocaleString()}.`,
        '🔧',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Serviced ${target.name} to 100% condition ($${cost.toLocaleString()}).`,
  };
}
