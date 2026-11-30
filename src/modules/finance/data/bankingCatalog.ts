export interface CdTierListing {
  id: string;
  label: string;
  termYears: number;
  apy: number;
  minAmount: number;
  maxAmount: number;
  description: string;
}

export interface PersonalLoanTierListing {
  id: string;
  label: string;
  amount: number;
  apr: number;
  termYears: number;
  description: string;
}

export interface ApartmentLeaseListing {
  id: string;
  name: string;
  annualRent: number;
  happinessBonus: number;
  description: string;
}

export const FINANCE_MIN_AGE = 18;
export const SAVINGS_ANNUAL_APY = 0.0425;
export const MAX_ACTIVE_CDS = 5;
export const CD_EARLY_WITHDRAWAL_PENALTY_RATE = 0.05;
export const MAX_ACTIVE_PERSONAL_LOANS = 2;
export const APARTMENT_MOVE_IN_DEPOSIT_RATE = 0.25;

export const CD_TIERS: readonly CdTierListing[] = [
  {
    id: 'cd_1y',
    label: '1-Year Certificate',
    termYears: 1,
    apy: 0.052,
    minAmount: 1000,
    maxAmount: 500000,
    description: 'Short-term fixed lockup beating standard savings.',
  },
  {
    id: 'cd_3y',
    label: '3-Year Certificate',
    termYears: 3,
    apy: 0.058,
    minAmount: 2500,
    maxAmount: 1000000,
    description: 'Mid-term compounded certificate with solid yield.',
  },
  {
    id: 'cd_5y',
    label: '5-Year Certificate',
    termYears: 5,
    apy: 0.065,
    minAmount: 5000,
    maxAmount: 2000000,
    description: 'Highest guaranteed CD rate for patient savers.',
  },
];

export const PERSONAL_LOAN_TIERS: readonly PersonalLoanTierListing[] = [
  {
    id: 'starter_credit',
    label: 'Starter Credit Line',
    amount: 2500,
    apr: 0.14,
    termYears: 3,
    description: 'Small unsecured installment loan for short-term cash needs.',
  },
  {
    id: 'personal_loan',
    label: 'Standard Personal Loan',
    amount: 10000,
    apr: 0.11,
    termYears: 5,
    description: 'Flexible mid-sized loan with predictable 5-year payments.',
  },
  {
    id: 'prime_line',
    label: 'Prime Personal Line',
    amount: 35000,
    apr: 0.09,
    termYears: 5,
    description: 'Large personal financing for qualified high-income borrowers.',
  },
];

export const APARTMENT_LEASE_CATALOG: readonly ApartmentLeaseListing[] = [
  {
    id: 'shared_room',
    name: 'Shared City Room',
    annualRent: 4800,
    happinessBonus: 0,
    description: 'Affordable spare room with roommates. Satisfies independent housing.',
  },
  {
    id: 'city_studio',
    name: 'Downtown Studio',
    annualRent: 9600,
    happinessBonus: 1,
    description: 'Compact private studio close to work and city transit.',
  },
  {
    id: 'modern_one_bed',
    name: 'Modern 1-Bedroom',
    annualRent: 16800,
    happinessBonus: 2,
    description: 'Bright modern apartment with full kitchen and quiet comfort.',
  },
  {
    id: 'luxury_loft',
    name: 'Skyline Luxury Loft',
    annualRent: 32000,
    happinessBonus: 4,
    description: 'Spacious high-rise loft with concierge service and skyline views.',
  },
];

export function getCdTier(id: string): CdTierListing | undefined {
  return CD_TIERS.find((tier) => tier.id === id);
}

export function getPersonalLoanTier(id: string): PersonalLoanTierListing | undefined {
  return PERSONAL_LOAN_TIERS.find((tier) => tier.id === id);
}

export function getApartmentLeaseListing(id: string): ApartmentLeaseListing | undefined {
  return APARTMENT_LEASE_CATALOG.find((listing) => listing.id === id);
}

/**
 * Standard fixed annual amortizing installment payment.
 */
export function computeScheduledLoanAnnualPayment(
  principal: number,
  apr: number,
  termYears: number,
): number {
  if (!Number.isFinite(principal) || principal <= 0) return 0;
  const safeTerms = Math.max(1, Math.trunc(termYears));
  if (!Number.isFinite(apr) || apr <= 0) {
    return Math.ceil(principal / safeTerms);
  }
  const factor = Math.pow(1 + apr, -safeTerms);
  return Math.ceil((principal * apr) / (1 - factor));
}
