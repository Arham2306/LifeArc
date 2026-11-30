import type { CharacterProfile, PersonProfile, ChildProfile } from '../../../types/game';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import { createId } from '../../../utils/id';
import { MALE_NAMES, FEMALE_NAMES } from '../../character/data/names';

export const TRY_FOR_BABY_ACTION_KEY = 'romance_try_baby';
export const TRY_FOR_BABY_MAX_PER_YEAR = 3;
export const FAMILY_PLANNING_MIN_ROMANCE = 40;
export const FAMILY_PLANNING_MIN_RELATIONSHIP = 50;
export const NATURAL_CONCEPTION_MIN_AGE = 16;
export const NATURAL_CONCEPTION_MAX_AGE = 46;

/** Returns a short block reason if natural conception is biologically infeasible, or null when viable. */
export function getNaturalConceptionBlockReason(
  character: CharacterProfile,
  partner: PersonProfile
): string | null {
  const isBiologicallyViable =
    (character.gender === 'female' && partner.gender === 'male') ||
    (character.gender === 'male' && partner.gender === 'female');
  if (!isBiologicallyViable) {
    return 'Natural conception requires male & female biological parents (use IVF or Adoption)';
  }
  const femaleAge = character.gender === 'female' ? character.age : partner.age;
  if (femaleAge < NATURAL_CONCEPTION_MIN_AGE) {
    return `Must be at least ${NATURAL_CONCEPTION_MIN_AGE} years old to try for a baby`;
  }
  if (femaleAge > NATURAL_CONCEPTION_MAX_AGE) {
    return `Natural conception unavailable over age ${NATURAL_CONCEPTION_MAX_AGE} (${femaleAge} yrs old) — consider Adoption`;
  }
  return null;
}

export interface FamilyPlanningEligibility {
  eligible: boolean;
  isMarried: boolean;
  meetsBond: boolean;
  reason?: string;
}

/**
 * Canonical source of truth for whether Family Planning is available with a partner.
 * Requires the partner to be married (`romanticStage === 'married'`) and meet both
 * the romance meter (>= 40) and relationship (>= 50) thresholds.
 */
export function evaluateFamilyPlanningEligibility(
  partner: PersonProfile | null | undefined,
  character?: Pick<CharacterProfile, 'crime'>
): FamilyPlanningEligibility {
  const isMarried = partner?.romanticStage === 'married';
  const romance = partner?.romanceMeter ?? 0;
  const relationship = partner?.relationship ?? 0;
  const meetsBond =
    romance >= FAMILY_PLANNING_MIN_ROMANCE &&
    relationship >= FAMILY_PLANNING_MIN_RELATIONSHIP;

  if (character && isCurrentlyIncarcerated(character)) {
    return {
      eligible: false,
      isMarried,
      meetsBond,
      reason: 'Family Planning is unavailable while incarcerated.',
    };
  }

  if (!partner || !isMarried) {
    return {
      eligible: false,
      isMarried: false,
      meetsBond,
      reason: 'Family Planning is only available after getting married.',
    };
  }

  if (!meetsBond) {
    return {
      eligible: false,
      isMarried: true,
      meetsBond: false,
      reason: `Requires at least ${FAMILY_PLANNING_MIN_ROMANCE}% Love and ${FAMILY_PLANNING_MIN_RELATIONSHIP}% Relationship with your spouse.`,
    };
  }

  return {
    eligible: true,
    isMarried: true,
    meetsBond: true,
  };
}

export interface FamilyPlanningBlockedNotice {
  title: string;
  icon: string;
  message: string;
}

/**
 * Shared handler guard for Family Planning triggers (picker open and actions).
 */
export function runGuardedFamilyPlanningAction(
  partner: PersonProfile | null | undefined,
  onAllowed: (verifiedPartner: PersonProfile) => void,
  onBlocked: (notice: FamilyPlanningBlockedNotice) => void,
  character?: Pick<CharacterProfile, 'crime'>
): boolean {
  const eligibility = evaluateFamilyPlanningEligibility(partner, character);
  if (eligibility.eligible && partner) {
    onAllowed(partner);
    return true;
  }

  const incarcerated = Boolean(character && isCurrentlyIncarcerated(character));
  onBlocked({
    title: incarcerated
      ? 'Unavailable In Prison 🔒'
      : eligibility.isMarried
      ? 'Bond Too Low 💔'
      : 'Marriage Required 💍',
    icon: incarcerated ? '🔒' : eligibility.isMarried ? '💔' : '💍',
    message: eligibility.reason || 'Family Planning is only available after getting married.',
  });
  return false;
}

export function getTryForBabyAttemptsThisYear(character: CharacterProfile): number {
  const actionsMap = character.yearlySocialActions;
  if (!actionsMap) return 0;
  let count = 0;
  for (const entries of Object.values(actionsMap)) {
    if (!Array.isArray(entries)) continue;
    for (const action of entries) {
      if (action === TRY_FOR_BABY_ACTION_KEY) {
        count++;
      }
    }
  }
  return count;
}

export function canTryForBabyThisYear(character: CharacterProfile): boolean {
  return getTryForBabyAttemptsThisYear(character) < TRY_FOR_BABY_MAX_PER_YEAR;
}

export function recordTryForBabyAttempt(
  character: CharacterProfile,
  partnerId: string
): CharacterProfile {
  if (!canTryForBabyThisYear(character)) {
    return character;
  }
  const existingForPartner = character.yearlySocialActions?.[partnerId] || [];
  return {
    ...character,
    yearlySocialActions: {
      ...(character.yearlySocialActions || {}),
      [partnerId]: [...existingForPartner, TRY_FOR_BABY_ACTION_KEY],
    },
  };
}

export interface TryForBabyResult {
  success: boolean;
  conceptionOccurred: boolean;
  alreadyPregnant?: boolean;
  annualLimitReached?: boolean;
  notViable?: boolean;
  message: string;
  relationshipDelta: number;
  romanceDelta: number;
  happinessDelta: number;
}

export class ReproductionService {
  /**
   * Deliberately attempts natural conception with partner.
   * Evaluates pregnancy status, annual age limit (3/year), biological viability, maternal age, and fertility.
   */
  executeTryForBaby(
    character: CharacterProfile,
    partner: PersonProfile
  ): TryForBabyResult {
    if (isCurrentlyIncarcerated(character)) {
      return {
        success: false,
        conceptionOccurred: false,
        message: 'You cannot try for a baby while serving a prison sentence.',
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    // 1. Check if already expecting
    const playerPregnant = !!character.isPregnant;
    const partnerPregnant = !!partner.partnerStats?.isPregnant;
    if (playerPregnant || partnerPregnant) {
      return {
        success: false,
        conceptionOccurred: false,
        alreadyPregnant: true,
        message: `You and ${partner.firstName} are already expecting a baby! The little one will arrive when you age up (+1 Year). 🍼`,
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    // 2. Enforce annual Try for a Baby cap (max 3 attempts per age)
    if (!canTryForBabyThisYear(character)) {
      return {
        success: false,
        conceptionOccurred: false,
        annualLimitReached: true,
        message: `You have already tried for a baby ${TRY_FOR_BABY_MAX_PER_YEAR} times at age ${character.age}. Age up (+1 Year) to try again!`,
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    // 3. Check biological viability (opposite biological sexes)
    const isBiologicallyViable =
      (character.gender === 'female' && partner.gender === 'male') ||
      (character.gender === 'male' && partner.gender === 'female');
    if (!isBiologicallyViable) {
      return {
        success: false,
        conceptionOccurred: false,
        notViable: true,
        message: `Natural biological conception requires male and female biological parents. You and ${partner.firstName} can start a beautiful family through IVF Treatment or Adoption! 🔬🍼`,
        relationshipDelta: 2,
        romanceDelta: 2,
        happinessDelta: 0,
      };
    }

    // 4. Determine maternal age & fertility
    const isPlayerMother = character.gender === 'female';
    const isPartnerMother = partner.gender === 'female';
    const femaleAge = isPlayerMother ? character.age : isPartnerMother ? partner.age : partner.age;
    const femaleFertility = isPlayerMother ? 75 : (partner.partnerStats?.fertility ?? 70);

    // 5. Check maternal age feasibility
    if (femaleAge < NATURAL_CONCEPTION_MIN_AGE) {
      return {
        success: false,
        conceptionOccurred: false,
        notViable: true,
        message: `Must be at least ${NATURAL_CONCEPTION_MIN_AGE} years old to try for a family.`,
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    if (femaleAge > NATURAL_CONCEPTION_MAX_AGE) {
      return {
        success: false,
        conceptionOccurred: false,
        notViable: true,
        message: `At ${femaleAge} years old, natural conception is no longer biologically feasible. Consider Adoption to grow your family! 🍼`,
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    // 5. Active Conception Probability
    // Deliberate attempts have a high base probability so the action feels responsive and effective
    let baseChance = 0.60; // 60% base for prime reproductive years
    if (femaleAge > 35) baseChance = 0.45;
    if (femaleAge > 40) baseChance = 0.25;
    if (femaleAge > 44) baseChance = 0.10;

    const fertilityMod = Math.max(0.6, femaleFertility / 100);
    const finalChance = Math.min(0.85, Math.max(0.35, baseChance * fertilityMod));

    const roll = Math.random();
    const conceptionOccurred = roll < finalChance;

    const relDelta = Math.floor(Math.random() * 3) + 4; // +4 to +6
    const romanceDelta = Math.floor(Math.random() * 3) + 4; // +4 to +6

    if (conceptionOccurred) {
      return {
        success: true,
        conceptionOccurred: true,
        message: `You and ${partner.firstName} spent a tender and hopeful night trying for a baby. A few weeks later, a pregnancy test confirms: Positive! 🍼 Two pink lines appear—you are officially expecting a baby!`,
        relationshipDelta: relDelta + 5,
        romanceDelta: romanceDelta + 5,
        happinessDelta: 25,
      };
    }

    return {
      success: true,
      conceptionOccurred: false,
      message: `You and ${partner.firstName} spent a loving night trying for a baby. The home pregnancy test came back negative this time. Don't lose heart—you can try again next time or explore fertility treatments!`,
      relationshipDelta: relDelta,
      romanceDelta,
      happinessDelta: -2,
    };
  }

  /**
   * Executes intimate encounter with chosen protection style.
   */
  executeIntimacy(
    character: CharacterProfile,
    partner: PersonProfile,
    protection: 'unprotected' | 'pill' | 'condom'
  ): {
    success: boolean;
    conceptionOccurred: boolean;
    message: string;
    relationshipDelta: number;
    romanceDelta: number;
    happinessDelta: number;
  } {
    if (isCurrentlyIncarcerated(character)) {
      return {
        success: false,
        conceptionOccurred: false,
        message: 'Private romantic intimacy is unavailable while incarcerated.',
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    const relDelta = Math.floor(Math.random() * 3) + 5; // +5 to +7
    const romanceDelta = Math.floor(Math.random() * 3) + 5; // +5 to +7
    const happinessDelta = 12;

    let conceptionOccurred = false;

    // Check conception eligibility
    // One partner must be female and one must be male for natural conception
    const isBiologicallyViable =
      (character.gender === 'female' && partner.gender === 'male') ||
      (character.gender === 'male' && partner.gender === 'female');

    const femaleAge = character.gender === 'female' ? character.age : partner.age;
    const femaleFertility =
      character.gender === 'female'
        ? 75
        : (partner.partnerStats?.fertility ?? 65);

    if (isBiologicallyViable && femaleAge >= 16 && femaleAge <= 46) {
      let baseChance = 0.25; // 25% base for youth
      if (femaleAge > 35) baseChance = 0.15;
      if (femaleAge > 40) baseChance = 0.05;
      if (femaleAge > 44) baseChance = 0.01;

      // Fertility modifier
      const fertilityMod = femaleFertility / 100;
      let finalChance = baseChance * fertilityMod;

      if (protection === 'pill') {
        finalChance *= 0.01; // 1% failure rate
      } else if (protection === 'condom') {
        finalChance *= 0.02; // 2% failure rate
      }

      const roll = Math.random();
      if (roll < finalChance) {
        conceptionOccurred = true;
      }
    }

    let message = `You and ${partner.firstName} spent a deeply passionate, intimate evening together.`;
    if (protection === 'unprotected') {
      message += ` (Unprotected intimacy).`;
      if (conceptionOccurred) {
        message += ` ✨ A life has begun! (Pregnancy conceived).`;
      }
    } else {
      message += ` (Safe intimacy with ${protection === 'pill' ? 'birth control' : 'protection'}).`;
    }

    return {
      success: true,
      conceptionOccurred,
      message,
      relationshipDelta: relDelta,
      romanceDelta,
      happinessDelta,
    };
  }

  /**
   * Performs an In Vitro Fertilization (IVF) cycle at a fertility clinic.
   */
  executeIVF(
    character: CharacterProfile,
    partner: PersonProfile
  ): { success: boolean; message: string; cashDelta: number } {
    if (isCurrentlyIncarcerated(character)) {
      return {
        success: false,
        message: 'Fertility clinic IVF treatments are unavailable while incarcerated.',
        cashDelta: 0,
      };
    }

    const cost = 15000;
    if (character.cash < cost) {
      return {
        success: false,
        message: `You cannot afford the IVF cycle ($${cost.toLocaleString()}).`,
        cashDelta: 0,
      };
    }

    const successRoll = Math.random();
    const isSuccess = successRoll < 0.65; // 65% success

    if (isSuccess) {
      return {
        success: true,
        message: `The IVF implantation was a complete success! You and ${partner.firstName} are expecting a baby! 🍼🎉`,
        cashDelta: -cost,
      };
    }

    return {
      success: false,
      message: `Unfortunately, the IVF cycle did not take this time. The medical team advised resting before trying again.`,
      cashDelta: -cost,
    };
  }

  /**
   * Adopts a child through a licensed adoption agency.
   */
  executeAdoption(
    character: CharacterProfile,
    ageGroup: 'infant' | 'toddler' | 'child',
    customFirstName?: string
  ): { success: boolean; child?: ChildProfile; message: string; cashDelta: number } {
    const fee = 6000;
    if (isCurrentlyIncarcerated(character)) {
      return {
        success: false,
        message: 'The adoption agency cannot approve placements while a prospective parent is incarcerated.',
        cashDelta: 0,
      };
    }

    if (character.age < 21) {
      return {
        success: false,
        message: 'The adoption agency requires prospective parents to be at least 21 years old.',
        cashDelta: 0,
      };
    }

    if (character.cash < fee) {
      return {
        success: false,
        message: `You need at least $${fee.toLocaleString()} to cover legal and agency adoption fees.`,
        cashDelta: 0,
      };
    }

    let age = 0;
    let occupation = 'Infant';
    if (ageGroup === 'toddler') {
      age = Math.floor(Math.random() * 3) + 2; // 2 - 4
      occupation = 'Toddler';
    } else if (ageGroup === 'child') {
      age = Math.floor(Math.random() * 4) + 6; // 6 - 9
      occupation = 'Elementary Student';
    }

    const gender: 'male' | 'female' = Math.random() < 0.5 ? 'male' : 'female';
    const pool = gender === 'female' ? FEMALE_NAMES : MALE_NAMES;
    const firstName = customFirstName || pool[Math.floor(Math.random() * pool.length)];

    const child: ChildProfile = {
      id: createId(),
      firstName,
      lastName: character.lastName,
      age,
      gender,
      relationship: 90,
      smarts: Math.floor(Math.random() * 40) + 50,
      looks: Math.floor(Math.random() * 40) + 50,
      happiness: 85,
      health: 90,
      isAdopted: true,
      occupation,
      isAlive: true,
    };

    return {
      success: true,
      child,
      message: `Congratulations! The court has finalized the adoption paperwork. Welcome little ${child.firstName} ${child.lastName} to your family! 👶🏠`,
      cashDelta: -fee,
    };
  }

  /**
   * Family Planning entrypoint for natural conception (enforces marriage + bond eligibility).
   */
  executeFamilyPlanningTryForBaby(
    character: CharacterProfile,
    partner: PersonProfile | null | undefined
  ): TryForBabyResult {
    const eligibility = evaluateFamilyPlanningEligibility(partner, character);
    if (!eligibility.eligible || !partner) {
      return {
        success: false,
        conceptionOccurred: false,
        message: eligibility.reason ?? 'Family Planning is only available after getting married.',
        relationshipDelta: 0,
        romanceDelta: 0,
        happinessDelta: 0,
      };
    }

    return this.executeTryForBaby(character, partner);
  }

  /**
   * Family Planning entrypoint for IVF (enforces marriage + bond eligibility).
   */
  executeFamilyPlanningIVF(
    character: CharacterProfile,
    partner: PersonProfile | null | undefined
  ): { success: boolean; message: string; cashDelta: number } {
    const eligibility = evaluateFamilyPlanningEligibility(partner, character);
    if (!eligibility.eligible || !partner) {
      return {
        success: false,
        message: eligibility.reason ?? 'Family Planning is only available after getting married.',
        cashDelta: 0,
      };
    }

    return this.executeIVF(character, partner);
  }

  /**
   * Family Planning entrypoint for agency adoption (enforces marriage + bond eligibility).
   */
  executeFamilyPlanningAdoption(
    character: CharacterProfile,
    partner: PersonProfile | null | undefined,
    ageGroup: 'infant' | 'toddler' | 'child',
    customFirstName?: string
  ): { success: boolean; child?: ChildProfile; message: string; cashDelta: number } {
    const eligibility = evaluateFamilyPlanningEligibility(partner, character);
    if (!eligibility.eligible || !partner) {
      return {
        success: false,
        message: eligibility.reason ?? 'Family Planning is only available after getting married.',
        cashDelta: 0,
      };
    }

    return this.executeAdoption(character, ageGroup, customFirstName);
  }

  /**
   * Generates a biological newborn baby inheriting parental genetics.
   */
  generateBaby(
    parentA: CharacterProfile,
    parentB?: PersonProfile,
    customFirstName?: string
  ): ChildProfile {
    const gender: 'male' | 'female' = Math.random() < 0.5 ? 'male' : 'female';
    const pool = gender === 'female' ? FEMALE_NAMES : MALE_NAMES;
    const firstName = customFirstName || pool[Math.floor(Math.random() * pool.length)];

    const parentLooks = parentA.stats.looks;
    const partnerLooks = parentB?.partnerStats?.looks ?? 60;
    const blendedLooks = Math.round((parentLooks + partnerLooks) / 2) + Math.floor(Math.random() * 11) - 5;

    const parentSmarts = parentA.stats.smarts;
    const partnerSmarts = parentB?.partnerStats?.smarts ?? 60;
    const blendedSmarts = Math.round((parentSmarts + partnerSmarts) / 2) + Math.floor(Math.random() * 11) - 5;

    return {
      id: createId(),
      firstName,
      lastName: parentA.lastName,
      age: 0,
      gender,
      relationship: 95,
      looks: Math.min(100, Math.max(10, blendedLooks)),
      smarts: Math.min(100, Math.max(10, blendedSmarts)),
      happiness: 100,
      health: 95,
      isAdopted: false,
      occupation: 'Infant',
      isAlive: true,
    };
  }
}

export const reproductionService = new ReproductionService();
