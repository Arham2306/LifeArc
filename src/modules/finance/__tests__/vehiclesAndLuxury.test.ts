import type { CharacterProfile } from '../../../types/game';
import { createEmptyActivitiesState } from '../../activities/services/activitiesSelectors';
import { ageUpCharacter } from '../../aging/services/agingService';
import { calculatePlayerNetWorth, stampPlayerNetWorth } from '../../assets/services/assetService';
import { createInitialCareerState } from '../../career/services/careerService';
import { createEmptyCrimeState } from '../../crime/services/crimeSelectors';
import { createInitialEducation } from '../../education/services/educationService';
import {
  getOwnedVehicles,
  getTotalVehiclesMarketValue,
} from '../services/financeSelectors';
import {
  estimateVehicleResaleValue,
  maintainVehicle,
  purchaseVehicle,
  sellVehicle,
} from '../services/vehicleService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeBuyer(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  const base: CharacterProfile = {
    id: 'char_vehicles',
    firstName: 'Devon',
    lastName: 'Cole',
    gender: 'male',
    age: 25,
    birthYear: 2001,
    country: 'United States',
    city: 'Miami',
    occupation: 'Consultant',
    cash: 5000000,
    bankBalance: 0,
    netWorth: 5000000,
    isAlive: true,
    stats: {
      health: 85,
      happiness: 70,
      smarts: 82,
      looks: 70,
      karma: 75,
    },
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Grant',
        lastName: 'Cole',
        age: 55,
        occupation: 'Pilot',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Diana',
        lastName: 'Cole',
        age: 53,
        occupation: 'Designer',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      wealth: 'wealthy',
    },
    education: {
      ...createInitialEducation(),
      grades: 86,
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

// 1. Feature 1 license gates enforce Driver's, Boating, and Pilot licenses while collectibles are license-free
{
  const unlicensed = makeBuyer({ cash: 4000000 });
  assert(!purchaseVehicle(unlicensed, 'sport_sedan').ok, 'car requires Driver license');
  assert(!purchaseVehicle(unlicensed, 'bay_speedboat').ok, 'boat requires Boating license');
  assert(!purchaseVehicle(unlicensed, 'prop_plane').ok, 'aircraft requires Pilot license');

  // Collectible succeeds without any license and boosts looks/happiness
  const watchBuy = purchaseVehicle(unlicensed, 'swiss_watch');
  assert(watchBuy.ok, 'collectible watch requires no license');
  assert(watchBuy.character.stats.looks === 72, 'watch boosted looks +2');
  assert(watchBuy.character.stats.happiness === 71, 'watch boosted happiness +1');
  assertNetWorthSynced(watchBuy.character, 'after buying collectible');

  // Grant all 3 Feature 1 licenses
  const licensed: CharacterProfile = {
    ...watchBuy.character,
    activities: {
      ...createEmptyActivitiesState(),
      licenses: {
        drivers: { acquiredAtAge: 18 },
        boating: { acquiredAtAge: 21 },
        pilot: { acquiredAtAge: 24 },
      },
    },
  };

  const carBuy = purchaseVehicle(licensed, 'sport_sedan');
  assert(carBuy.ok, 'car unlocks with Drivers license');
  const boatBuy = purchaseVehicle(carBuy.character, 'bay_speedboat');
  assert(boatBuy.ok, 'boat unlocks with Boating license');
  const planeBuy = purchaseVehicle(boatBuy.character, 'prop_plane');
  assert(planeBuy.ok, 'plane unlocks with Pilot license');
  assert(getOwnedVehicles(planeBuy.character).length === 4, '4 assets in garage');
  assertNetWorthSynced(planeBuy.character, 'after buying licensed fleet');
}

// 2. Age Up deducts upkeep, depreciates cars, appreciates collectibles, and penalizes condition if broke
{
  const licensedBuyer = makeBuyer({
    cash: 100000,
    activities: {
      ...createEmptyActivitiesState(),
      licenses: { drivers: { acquiredAtAge: 18 } },
    },
  });

  // Buy Sport Sedan ($34k) + Swiss Watch ($18k) -> $48k cash left
  const withWatch = purchaseVehicle(licensedBuyer, 'swiss_watch').character;
  const withBoth = purchaseVehicle(withWatch, 'sport_sedan').character;
  assert(withBoth.cash === 48000, 'cash after buying watch and sedan');

  const aged = ageUpCharacter(withBoth);
  const owned = getOwnedVehicles(aged);
  const watchAfter = owned.find((v) => v.catalogId === 'swiss_watch')!;
  const carAfter = owned.find((v) => v.catalogId === 'sport_sedan')!;
  assert(watchAfter.marketValue > 18000, `collectible appreciated (got ${watchAfter.marketValue})`);
  assert(carAfter.marketValue < 34000, `car depreciated (got ${carAfter.marketValue})`);
  assert(carAfter.condition === 96, `car condition ticked -4 (got ${carAfter.condition})`);
  assert(
    aged.cash === 48000 - 250 - 2400,
    `annual upkeep deducted from cash (${aged.cash})`,
  );
  assertNetWorthSynced(aged, 'after vehicle Age Up');

  // Unaffordable upkeep degrades car condition by -15
  const brokeDriver = { ...aged, cash: 0 };
  const afterBroke = ageUpCharacter(brokeDriver);
  const brokeCar = getOwnedVehicles(afterBroke).find((v) => v.catalogId === 'sport_sedan')!;
  assert(brokeCar.condition === 81, `deferred upkeep drops condition -15 (got ${brokeCar.condition})`);
}

// 3. Maintain restores condition, Sell pays resale value, and Prison locks actions
{
  const licensed = makeBuyer({
    cash: 100000,
    activities: {
      ...createEmptyActivitiesState(),
      licenses: { drivers: { acquiredAtAge: 18 } },
    },
  });
  const ownedChar = purchaseVehicle(licensed, 'sport_sedan').character;
  const carId = ownedChar.finance!.vehicles![0].id;
  const wornChar: CharacterProfile = {
    ...ownedChar,
    finance: {
      ...ownedChar.finance!,
      vehicles: [
        {
          ...ownedChar.finance!.vehicles![0],
          condition: 50,
        },
      ],
    },
  };

  const serviced = maintainVehicle(wornChar, carId);
  assert(serviced.ok, 'maintainVehicle succeeds');
  assert(serviced.character.finance!.vehicles![0].condition === 100, 'condition restored to 100');
  assertNetWorthSynced(serviced.character, 'after maintainVehicle');

  const expectedResale = estimateVehicleResaleValue(serviced.character.finance!.vehicles![0]);
  const sold = sellVehicle(serviced.character, carId);
  assert(sold.ok, 'sellVehicle succeeds');
  assert(getTotalVehiclesMarketValue(sold.character) === 0, 'garage empty after sale');
  assert(
    sold.character.cash === serviced.character.cash + expectedResale,
    'resale credited to cash',
  );
  assertNetWorthSynced(sold.character, 'after sellVehicle');

  const prisoner: CharacterProfile = {
    ...serviced.character,
    crime: {
      ...createEmptyCrimeState(),
      prison: {
        facilityName: 'Medium Facility',
        securityLevel: 'medium',
        chargeTitle: 'Reckless Driving',
        yearsTotal: 1,
        yearsServed: 0,
        yearsRemaining: 1,
        behaviorScore: 80,
        paroleEligibleAtServed: 1,
        actionsTakenThisYear: 0,
        lastActionAge: null,
        lastProgressedAge: null,
      },
    },
  };
  assert(!purchaseVehicle(prisoner, 'swiss_watch').ok, 'purchaseVehicle locked in prison');
  assert(!sellVehicle(prisoner, carId).ok, 'sellVehicle locked in prison');
}

console.log('vehiclesAndLuxury.test.ts passed');
