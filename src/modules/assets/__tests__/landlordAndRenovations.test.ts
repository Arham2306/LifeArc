import type { CharacterProfile } from '../../../types/game';
import { ageUpCharacter } from '../../aging/services/agingService';
import { createInitialCareerState } from '../../career/services/careerService';
import {
  createEmptyCrimeState,
  estimateAnnualUnderwritingIncome,
} from '../../crime/services/crimeSelectors';
import { createInitialEducation } from '../../education/services/educationService';
import { signApartmentLease } from '../../finance/services/bankingService';
import { getPropertyListing } from '../data/propertyCatalog';
import {
  calculatePlayerNetWorth,
  purchaseProperty,
  sellProperty,
  stampPlayerNetWorth,
} from '../services/assetService';
import { getHousingSummary } from '../services/housingService';
import {
  endTenantLease,
  getPropertyCondition,
  renovateProperty,
  rentOutProperty,
  repairProperty,
} from '../services/landlordService';
import type { OwnedProperty } from '../types';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeLandlord(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const base: CharacterProfile = {
    id: 'char_landlord',
    firstName: 'Elena',
    lastName: 'Brooks',
    gender: 'female',
    age: 30,
    birthYear: 1996,
    country: 'United States',
    city: 'Austin',
    occupation: 'Unemployed',
    cash: 500000,
    bankBalance: 0,
    netWorth: 500000,
    isAlive: true,
    stats: {
      health: 85,
      happiness: 80,
      smarts: 80,
      looks: 75,
      karma: 75,
    },
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Paul',
        lastName: 'Brooks',
        age: 58,
        occupation: 'Accountant',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Nora',
        lastName: 'Brooks',
        age: 56,
        occupation: 'Nurse',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      wealth: 'comfortable',
    },
    education: {
      ...createInitialEducation(),
      grades: 84,
      diplomas: ['High School Diploma'],
    },
    career: createInitialCareerState(),
    relationships: [],
    timeline: [],
    seenEventIds: [],
    ...overrides,
  };
  return stampPlayerNetWorth(base);
}

function assertNetWorthSynced(person: CharacterProfile, label: string) {
  assert(
    person.netWorth === calculatePlayerNetWorth(person),
    `${label}: stored netWorth (${person.netWorth}) matches calculatePlayerNetWorth (${calculatePlayerNetWorth(person)})`,
  );
}

// 1. Primary residence rule: cannot rent out sole owned home unless holding an apartment lease or 2nd home
{
  const buyer = purchaseProperty(makeLandlord(), 'studio_austin_loft', 'cash').character;
  const soleHomeId = (buyer.assets!.properties[0] as OwnedProperty).id;

  const blocked = rentOutProperty(buyer, soleHomeId, 'standard');
  assert(!blocked.ok, 'cannot rent out sole home without an active apartment lease');

  // Signing an apartment lease unlocks renting out your sole home ("house hacking")
  const withApartment = signApartmentLease(buyer, 'shared_room').character;
  const leasedHome = rentOutProperty(withApartment, soleHomeId, 'reliable');
  assert(leasedHome.ok, 'can rent out home when holding an active apartment lease');
  assert(
    getHousingSummary(leasedHome.character).arrangement === 'rented_accommodation',
    'housing arrangement reflects rented apartment when only owned home is rented out',
  );
  assertNetWorthSynced(leasedHome.character, 'house-hack rented out');

  // Or owning 2 homes allows renting out 1 while living in the 2nd
  const twoHomes = purchaseProperty(buyer, 'condo_seattle_ridge', 'cash').character;
  const rentalResult = rentOutProperty(twoHomes, soleHomeId, 'standard');
  assert(rentalResult.ok, 'can rent out 1st home when owning a 2nd unrented home');
  assert(
    getHousingSummary(rentalResult.character).arrangement === 'owned_property',
    'stays in owned_property housing while living in 2nd home',
  );
}

// 2. Selling rented home blocked until lease ends; landlord earns annual rent on Age Up & underwriting includes rent
{
  const twoHomes = purchaseProperty(
    purchaseProperty(makeLandlord({ cash: 600000 }), 'house_los_angeles_bungalow', 'cash').character,
    'studio_austin_loft',
    'cash',
  ).character;
  const rentalId = (twoHomes.assets!.properties[0] as OwnedProperty).id;
  const rented = rentOutProperty(twoHomes, rentalId, 'standard', () => 0.1).character;
  const rentedProp = rented.assets!.properties[0] as OwnedProperty;
  const annualRent = rentedProp.rental!.annualRent;
  assert(annualRent > 0, 'annual rent assigned');

  // Underwriting counts landlord rental income
  const uwIncome = estimateAnnualUnderwritingIncome(rented);
  assert(uwIncome >= annualRent, 'underwriting counts annual rental income');

  // Selling rented property is blocked
  const sellBlocked = sellProperty(rented, rentalId);
  assert(!sellBlocked.ok, 'selling rented property is blocked until tenant lease ends');

  // Age Up collects rent, decays condition, and leaves net cash higher than maintenance
  const cashBefore = rented.cash;
  const aged = ageUpCharacter(rented);
  const studioUpkeep = getPropertyListing('studio_austin_loft')!.annualMaintenance;
  const houseUpkeep = getPropertyListing('house_los_angeles_bungalow')!.annualMaintenance;
  const agedProp = aged.assets!.properties[0] as OwnedProperty;
  assert(getPropertyCondition(agedProp) < 100, 'rented property wears down on Age Up');
  assert(
    aged.cash >= cashBefore - studioUpkeep - houseUpkeep,
    `rental cashflow offsets maintenance (${cashBefore} -> ${aged.cash})`,
  );
  assertNetWorthSynced(aged, 'after landlord Age Up');

  // Ending lease allows sale again
  const ended = endTenantLease(aged, rentalId);
  assert(ended.ok, 'endTenantLease succeeds');
  const sold = sellProperty(ended.character, rentalId);
  assert(sold.ok, 'property sells cleanly after tenant lease ends');
  assertNetWorthSynced(sold.character, 'after post-lease sale');
}

// 3. Property repair and capped renovations (max 2 flips)
{
  const owner = purchaseProperty(
    makeLandlord({ cash: 500000 }),
    'condo_seattle_ridge',
    'cash',
  ).character;
  const propId = (owner.assets!.properties[0] as OwnedProperty).id;
  const damaged: CharacterProfile = {
    ...owner,
    assets: {
      properties: [
        {
          ...(owner.assets!.properties[0] as OwnedProperty),
          condition: 60,
        },
      ],
    },
  };

  const repaired = repairProperty(damaged, propId);
  assert(repaired.ok, 'repairProperty succeeds');
  assert(
    getPropertyCondition(repaired.character.assets!.properties[0] as OwnedProperty) === 100,
    'condition restored to 100',
  );
  assert(repaired.character.cash < damaged.cash, 'repair deducted cash');
  assertNetWorthSynced(repaired.character, 'after repair');

  const valueBefore = (repaired.character.assets!.properties[0] as OwnedProperty).marketValue;
  const flip1 = renovateProperty(repaired.character, propId);
  assert(flip1.ok, '1st renovation succeeds');
  assert(
    (flip1.character.assets!.properties[0] as OwnedProperty).marketValue ===
      Math.round(valueBefore * 1.2),
    '1st renovation increases marketValue by 20%',
  );
  assertNetWorthSynced(flip1.character, 'after 1st renovation');

  const flip2 = renovateProperty(flip1.character, propId);
  assert(flip2.ok, '2nd renovation succeeds');

  const flip3Blocked = renovateProperty(flip2.character, propId);
  assert(!flip3Blocked.ok, '3rd renovation blocked by 2-flip cap');
}

// 4. Incarceration locks landlord & renovation actions
{
  const owner = purchaseProperty(makeLandlord(), 'studio_austin_loft', 'cash').character;
  const propId = (owner.assets!.properties[0] as OwnedProperty).id;
  const prisoner: CharacterProfile = {
    ...owner,
    crime: {
      ...createEmptyCrimeState(),
      prison: {
        facilityName: 'State Prison',
        securityLevel: 'medium',
        chargeTitle: 'Burglary',
        yearsTotal: 2,
        yearsServed: 0,
        yearsRemaining: 2,
        behaviorScore: 70,
        paroleEligibleAtServed: 1,
        actionsTakenThisYear: 0,
        lastActionAge: null,
        lastProgressedAge: null,
      },
    },
  };

  assert(!renovateProperty(prisoner, propId).ok, 'renovateProperty locked in prison');
  assert(!rentOutProperty(prisoner, propId, 'standard').ok, 'rentOutProperty locked in prison');
}

console.log('landlordAndRenovations.test.ts passed');
