import type { CharacterProfile, LifeEvent } from '../../../types/game';
import { createId } from '../../../utils/id';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import { getActiveApartmentLease } from '../../finance/services/financeSelectors';
import type { OwnedProperty, PropertyRentalState, TenantRiskTier } from '../types';
import {
  PROPERTY_PURCHASE_AGE,
  isValidOwnedProperty,
  stampPlayerNetWorth,
  validProperties,
} from './assetService';
import { sanitizeOrInitializeHousingState } from './housingService';

export const MAX_PROPERTY_RENOVATIONS = 2;
export const RENOVATION_COST_RATE = 0.15;
export const RENOVATION_VALUE_BOOST_RATE = 0.2;

export interface TenantTierConfig {
  id: TenantRiskTier;
  label: string;
  yieldRate: number;
  incidentChance: number;
  description: string;
}

export const TENANT_TIERS: readonly TenantTierConfig[] = [
  {
    id: 'reliable',
    label: 'Reliable Tenant',
    yieldRate: 0.065,
    incidentChance: 0.05,
    description: 'Lower annual yield with dependable rent and minimal wear.',
  },
  {
    id: 'standard',
    label: 'Standard Tenant',
    yieldRate: 0.08,
    incidentChance: 0.12,
    description: 'Balanced market rent with average annual upkeep risk.',
  },
  {
    id: 'high_yield',
    label: 'High-Yield Tenant',
    yieldRate: 0.095,
    incidentChance: 0.22,
    description: 'Top annual yield with higher risk of late rent or damage.',
  },
];

const TENANT_NAMES = [
  'Elena Vance',
  'Marcus Holloway',
  'Nadia Patel',
  'Lucas Bennett',
  'Hannah Brooks',
  'Devon Reyes',
  'Claire Takahashi',
  'Owen Kowalski',
];

export interface LandlordActionResult {
  character: CharacterProfile;
  ok: boolean;
  reason?: string;
  message?: string;
}

function fail(character: CharacterProfile, reason: string): LandlordActionResult {
  return { character, ok: false, reason };
}

function landlordEvent(
  character: CharacterProfile,
  title: string,
  message: string,
  icon = '🏠',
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

function validateLandlordAccess(character: CharacterProfile, label: string): string | null {
  if (!character.isAlive) return `${label} is unavailable after death.`;
  if (character.age < PROPERTY_PURCHASE_AGE) {
    return `${label} unlocks at age ${PROPERTY_PURCHASE_AGE}.`;
  }
  if (isCurrentlyIncarcerated(character)) {
    return `${label} is locked while incarcerated.`;
  }
  return null;
}

export function getPropertyCondition(property: OwnedProperty): number {
  return typeof property.condition === 'number' && Number.isFinite(property.condition)
    ? Math.max(0, Math.min(100, Math.round(property.condition)))
    : 100;
}

export function calculateRepairCost(property: OwnedProperty): number {
  const cond = getPropertyCondition(property);
  if (cond >= 100) return 0;
  const missingFraction = (100 - cond) / 100;
  return Math.max(250, Math.round(property.marketValue * 0.05 * missingFraction));
}

export function calculateRenovationQuote(property: OwnedProperty): {
  cost: number;
  newValue: number;
  equityGain: number;
} {
  const cost = Math.round(property.marketValue * RENOVATION_COST_RATE);
  const newValue = Math.round(property.marketValue * (1 + RENOVATION_VALUE_BOOST_RATE));
  return {
    cost,
    newValue,
    equityGain: newValue - property.marketValue - cost,
  };
}

export function estimateAnnualPropertyRent(
  property: OwnedProperty,
  riskTier: TenantRiskTier,
): number {
  const tier = TENANT_TIERS.find((t) => t.id === riskTier) ?? TENANT_TIERS[1];
  const conditionFactor = 0.7 + 0.3 * (getPropertyCondition(property) / 100);
  return Math.round(property.marketValue * tier.yieldRate * conditionFactor);
}

export function rentOutProperty(
  character: CharacterProfile,
  propertyId: string,
  riskTier: TenantRiskTier,
  rng: () => number = Math.random,
): LandlordActionResult {
  const blocked = validateLandlordAccess(character, 'Landlording');
  if (blocked) return fail(character, blocked);

  const raw = Array.isArray(character.assets?.properties) ? character.assets.properties : [];
  const idx = raw.findIndex((p) => isValidOwnedProperty(p) && p.id === propertyId);
  if (idx < 0) return fail(character, 'Property not found.');

  const target = raw[idx] as OwnedProperty;
  if (target.rental) {
    return fail(character, `${target.name} is already rented out.`);
  }

  const otherUnrentedCount = validProperties(character).filter(
    (p) => p.id !== propertyId && !p.rental,
  ).length;
  if (otherUnrentedCount === 0 && getActiveApartmentLease(character) === null) {
    return fail(
      character,
      'You cannot rent out your only home unless you own another home or hold an active apartment lease.',
    );
  }

  const annualRent = estimateAnnualPropertyRent(target, riskTier);
  const tenantName = TENANT_NAMES[Math.floor(rng() * TENANT_NAMES.length)] ?? TENANT_NAMES[0];
  const rental: PropertyRentalState = {
    tenantName,
    annualRent,
    riskTier,
    leaseStartAge: character.age,
    yearsOccupied: 0,
  };

  const nextProperties = raw.slice();
  nextProperties[idx] = {
    ...target,
    condition: getPropertyCondition(target),
    rental,
  };

  const withProperties: CharacterProfile = {
    ...character,
    assets: { properties: nextProperties },
  };
  const nextHousing = sanitizeOrInitializeHousingState(withProperties);

  const updated = stampPlayerNetWorth({
    ...withProperties,
    housing: nextHousing,
    timeline: [
      ...character.timeline,
      landlordEvent(
        character,
        `Rented Out ${target.name}`,
        `Placed tenant ${tenantName} at ${target.name} for $${annualRent.toLocaleString()}/yr.`,
        '🏘️',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `${tenantName} signed a lease for $${annualRent.toLocaleString()}/yr.`,
  };
}

export function endTenantLease(
  character: CharacterProfile,
  propertyId: string,
): LandlordActionResult {
  const blocked = validateLandlordAccess(character, 'Ending tenant leases');
  if (blocked) return fail(character, blocked);

  const raw = Array.isArray(character.assets?.properties) ? character.assets.properties : [];
  const idx = raw.findIndex((p) => isValidOwnedProperty(p) && p.id === propertyId);
  if (idx < 0) return fail(character, 'Property not found.');

  const target = raw[idx] as OwnedProperty;
  if (!target.rental) {
    return fail(character, `${target.name} does not have an active tenant.`);
  }

  const tenantName = target.rental.tenantName;
  const nextProperties = raw.slice();
  nextProperties[idx] = {
    ...target,
    rental: null,
  };

  const withProperties: CharacterProfile = {
    ...character,
    assets: { properties: nextProperties },
  };
  const nextHousing = sanitizeOrInitializeHousingState(withProperties);

  const updated = stampPlayerNetWorth({
    ...withProperties,
    housing: nextHousing,
    timeline: [
      ...character.timeline,
      landlordEvent(
        character,
        `Ended Tenant Lease`,
        `Ended ${tenantName}'s lease at ${target.name}.`,
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Ended ${tenantName}'s lease at ${target.name}.`,
  };
}

export function repairProperty(
  character: CharacterProfile,
  propertyId: string,
): LandlordActionResult {
  const blocked = validateLandlordAccess(character, 'Property repairs');
  if (blocked) return fail(character, blocked);

  const raw = Array.isArray(character.assets?.properties) ? character.assets.properties : [];
  const idx = raw.findIndex((p) => isValidOwnedProperty(p) && p.id === propertyId);
  if (idx < 0) return fail(character, 'Property not found.');

  const target = raw[idx] as OwnedProperty;
  const cond = getPropertyCondition(target);
  if (cond >= 100) {
    return fail(character, `${target.name} is already in 100% condition.`);
  }

  const cost = calculateRepairCost(target);
  if (character.cash < cost) {
    return fail(character, `You need $${cost.toLocaleString()} in wallet cash for repairs.`);
  }

  const nextProperties = raw.slice();
  nextProperties[idx] = {
    ...target,
    condition: 100,
  };

  const updated = stampPlayerNetWorth({
    ...character,
    cash: Math.round(character.cash - cost),
    assets: { properties: nextProperties },
    timeline: [
      ...character.timeline,
      landlordEvent(
        character,
        `Repaired ${target.name}`,
        `Restored ${target.name} to 100% condition for $${cost.toLocaleString()}.`,
        '🔨',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Repaired ${target.name} to 100% condition ($${cost.toLocaleString()}).`,
  };
}

export function renovateProperty(
  character: CharacterProfile,
  propertyId: string,
): LandlordActionResult {
  const blocked = validateLandlordAccess(character, 'Property renovations');
  if (blocked) return fail(character, blocked);

  const raw = Array.isArray(character.assets?.properties) ? character.assets.properties : [];
  const idx = raw.findIndex((p) => isValidOwnedProperty(p) && p.id === propertyId);
  if (idx < 0) return fail(character, 'Property not found.');

  const target = raw[idx] as OwnedProperty;
  if (target.rental) {
    return fail(character, 'End the tenant lease before renovating this property.');
  }

  const used = target.renovationCount ?? 0;
  if (used >= MAX_PROPERTY_RENOVATIONS) {
    return fail(
      character,
      `${target.name} has already reached the maximum ${MAX_PROPERTY_RENOVATIONS} value-adding renovations.`,
    );
  }

  const { cost, newValue } = calculateRenovationQuote(target);
  if (character.cash < cost) {
    return fail(character, `Renovation costs $${cost.toLocaleString()} in wallet cash.`);
  }

  const nextProperties = raw.slice();
  nextProperties[idx] = {
    ...target,
    marketValue: newValue,
    condition: 100,
    renovationCount: used + 1,
  };

  const updated = stampPlayerNetWorth({
    ...character,
    cash: Math.round(character.cash - cost),
    assets: { properties: nextProperties },
    timeline: [
      ...character.timeline,
      landlordEvent(
        character,
        `Renovated ${target.name}`,
        `Remodeled ${target.name} for $${cost.toLocaleString()}, boosting market value to $${newValue.toLocaleString()}.`,
        '🏗️',
      ),
    ],
  });

  return {
    character: updated,
    ok: true,
    message: `Renovated ${target.name}! Value increased to $${newValue.toLocaleString()}.`,
  };
}
