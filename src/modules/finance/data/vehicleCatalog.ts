import type { LicenseId } from '../../activities/types';
import type { VehicleCategory } from '../types';

export interface VehicleCatalogItem {
  id: string;
  name: string;
  category: VehicleCategory;
  price: number;
  annualUpkeep: number;
  /** Positive for appreciating collectibles, negative for depreciating vehicles. */
  annualValueRate: number;
  requiredLicense: LicenseId | null;
  looksBonus: number;
  happinessBonus: number;
  description: string;
}

export const MAX_OWNED_VEHICLES = 8;
export const VEHICLE_RESALE_RATE = 0.92;

export const VEHICLE_CATALOG: readonly VehicleCatalogItem[] = [
  // Cars (require Driver's License)
  {
    id: 'used_hatchback',
    name: 'Used Compact Hatchback',
    category: 'car',
    price: 8500,
    annualUpkeep: 900,
    annualValueRate: -0.1,
    requiredLicense: 'drivers',
    looksBonus: 0,
    happinessBonus: 1,
    description: 'Dependable daily commuter with low fuel and insurance costs.',
  },
  {
    id: 'sport_sedan',
    name: 'Executive Sport Sedan',
    category: 'car',
    price: 34000,
    annualUpkeep: 2400,
    annualValueRate: -0.12,
    requiredLicense: 'drivers',
    looksBonus: 1,
    happinessBonus: 2,
    description: 'Sharp turbo sedan with leather interior and confident road presence.',
  },
  {
    id: 'luxury_suv',
    name: 'Prestige Luxury SUV',
    category: 'car',
    price: 78000,
    annualUpkeep: 5200,
    annualValueRate: -0.12,
    requiredLicense: 'drivers',
    looksBonus: 2,
    happinessBonus: 3,
    description: 'Spacious flagship SUV turning heads from downtown to weekend retreats.',
  },
  {
    id: 'exotic_supercar',
    name: 'V12 Exotic Supercar',
    category: 'car',
    price: 260000,
    annualUpkeep: 18000,
    annualValueRate: -0.08,
    requiredLicense: 'drivers',
    looksBonus: 4,
    happinessBonus: 6,
    description: 'Mid-engine carbon-fiber collector machine built for pure prestige.',
  },

  // Watercraft (require Boating License)
  {
    id: 'bay_speedboat',
    name: 'Bay Runabout Speedboat',
    category: 'watercraft',
    price: 42000,
    annualUpkeep: 4000,
    annualValueRate: -0.1,
    requiredLicense: 'boating',
    looksBonus: 1,
    happinessBonus: 3,
    description: 'Open-bow twin-outboard cruiser perfect for sunny coastal weekends.',
  },
  {
    id: 'cabin_cruiser',
    name: 'Motor Cabin Cruiser',
    category: 'watercraft',
    price: 185000,
    annualUpkeep: 15000,
    annualValueRate: -0.09,
    requiredLicense: 'boating',
    looksBonus: 2,
    happinessBonus: 5,
    description: 'Sleeper yacht with dual staterooms and marina slip prestige.',
  },
  {
    id: 'superyacht',
    name: '120ft Ocean Superyacht',
    category: 'watercraft',
    price: 1600000,
    annualUpkeep: 110000,
    annualValueRate: -0.07,
    requiredLicense: 'boating',
    looksBonus: 5,
    happinessBonus: 10,
    description: 'Floating palace with full deck lounge, tender garage, and horizon views.',
  },

  // Aircraft (require Pilot License)
  {
    id: 'prop_plane',
    name: 'Single-Engine Prop Plane',
    category: 'aircraft',
    price: 165000,
    annualUpkeep: 16000,
    annualValueRate: -0.08,
    requiredLicense: 'pilot',
    looksBonus: 1,
    happinessBonus: 5,
    description: 'Agile personal aircraft for regional hops and weekend aviation freedom.',
  },
  {
    id: 'private_jet',
    name: 'Long-Range Private Jet',
    category: 'aircraft',
    price: 2800000,
    annualUpkeep: 190000,
    annualValueRate: -0.06,
    requiredLicense: 'pilot',
    looksBonus: 5,
    happinessBonus: 10,
    description: 'Transcontinental twin-jet delivering ultimate time sovereignty and status.',
  },

  // Luxury Collectibles (no license required, appreciate over time)
  {
    id: 'swiss_watch',
    name: 'Swiss Chronometer Watch',
    category: 'collectible',
    price: 18000,
    annualUpkeep: 250,
    annualValueRate: 0.035,
    requiredLicense: null,
    looksBonus: 2,
    happinessBonus: 1,
    description: 'Limited-edition mechanical timepiece that steadily appreciates in value.',
  },
  {
    id: 'wine_cellar',
    name: 'Rare Vintage Wine Cellar',
    category: 'collectible',
    price: 45000,
    annualUpkeep: 800,
    annualValueRate: 0.045,
    requiredLicense: null,
    looksBonus: 0,
    happinessBonus: 2,
    description: 'Climate-controlled grand cru collection maturing in auction demand.',
  },
  {
    id: 'fine_art',
    name: 'Contemporary Fine Art',
    category: 'collectible',
    price: 140000,
    annualUpkeep: 2200,
    annualValueRate: 0.05,
    requiredLicense: null,
    looksBonus: 3,
    happinessBonus: 4,
    description: 'Blue-chip gallery centerpiece insured against loss while gaining prestige.',
  },
];

export function getVehicleListing(id: string): VehicleCatalogItem | undefined {
  return VEHICLE_CATALOG.find((item) => item.id === id);
}

export function getVehiclesByCategory(
  category: VehicleCategory,
): VehicleCatalogItem[] {
  return VEHICLE_CATALOG.filter((item) => item.category === category);
}

export function getLicenseDisplayName(licenseId: LicenseId | null): string {
  if (licenseId === 'drivers') return "Driver's License";
  if (licenseId === 'boating') return 'Boating License';
  if (licenseId === 'pilot') return 'Pilot License';
  return 'None';
}
