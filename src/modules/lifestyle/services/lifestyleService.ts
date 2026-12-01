import { isStatDeltaBeneficial } from '../../../constants/stats';
import type { CharacterProfile, LifeEvent, StatEffects } from '../../../types/game';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import type { CareerField } from '../../career/types';
import { applyEffects } from '../../character/services/statService';
import { isCurrentlyIncarcerated } from '../../crime/services/crimeSelectors';
import type { DisciplineId } from '../../education/types';
import { createId } from '../../../utils/id';
import { activityOutcome, bookOutcome, showcaseOutcome } from '../data/activityOutcomes';
import { getPossessionListing } from '../data/possessionCatalog';
import type {
  EquipmentTier,
  HobbyId,
  HobbyRecord,
  OwnedPossession,
  PossessionKind,
  PossessionStatus,
  ShowcaseReputationTier,
} from '../types';

export const LIFESTYLE_MIN_AGE = 16;
export const POSSESSION_CAP = 8;
export const RESALE_RATE = 0.4;
export const HOBBY_LEVEL_CAP = 5;
export const SHOWCASE_MIN_LEVEL = 3;
export const BREAKTHROUGH_MIN_SMARTS = 75;
export const BREAKTHROUGH_CHANCE = 0.35;
export const STUDIED_CRAFT_MULTIPLIER = 1.2;
export const REPUTATION_STEP_BONUS = 0.15;
export const REPUTATION_MAX_MULTIPLIER = 2.0;

const HOBBY_IDS: readonly HobbyId[] = ['gaming', 'music', 'cooking', 'art', 'writing'];
const KINDS: readonly PossessionKind[] = ['durable', 'consumable'];
const STATUSES: readonly PossessionStatus[] = ['owned', 'read'];

export const HOBBY_LABELS: Record<HobbyId, { name: string; verb: string; shortVerb: string }> = {
  gaming: { name: 'Gaming', verb: 'Play a game', shortVerb: 'Play' },
  music: { name: 'Music', verb: 'Practice music', shortVerb: 'Practice' },
  cooking: { name: 'Cooking', verb: 'Cook a meal', shortVerb: 'Cook' },
  art: { name: 'Visual Arts', verb: 'Sketch & paint', shortVerb: 'Create' },
  writing: { name: 'Writing', verb: 'Write a piece', shortVerb: 'Write' },
};

const HOBBY_DISCIPLINE_MAP: Partial<Record<HobbyId, DisciplineId>> = {
  music: 'music',
  art: 'visual_arts',
  writing: 'journalism',
  gaming: 'robotics',
};

const CAREER_HOBBY_MATCH: Partial<Record<CareerField, readonly HobbyId[]>> = {
  technology: ['gaming'],
  arts_media: ['music', 'art', 'writing'],
  hospitality_retail: ['cooking'],
};

const SHOWCASE_BASE_PAYOUT: Record<EquipmentTier, Record<number, number>> = {
  starter: { 3: 120, 4: 180, 5: 260 },
  upgrade: { 3: 320, 4: 500, 5: 750 },
};

export interface LifestyleResult {
  character: CharacterProfile;
  ok: boolean;
  reason?: string;
}

export function resaleValue(purchasePrice: number): number {
  return Math.round(purchasePrice * RESALE_RATE);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rawPossessions(character: CharacterProfile): unknown[] {
  const possessions = character.lifestyle?.possessions;
  return Array.isArray(possessions) ? possessions : [];
}

function rawHobbies(character: CharacterProfile): unknown[] {
  const hobbies = character.lifestyle?.hobbies;
  return Array.isArray(hobbies) ? hobbies : [];
}

function readingGainAgeOf(character: CharacterProfile): number | null {
  const age = character.lifestyle?.readingGainAge;
  return finiteNumber(age) ? age : null;
}

export function isValidPossession(value: unknown): value is OwnedPossession {
  if (!isPlainRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.trim() === '') return false;
  if (typeof value.catalogId !== 'string') return false;
  const listing = getPossessionListing(value.catalogId);
  if (!listing) return false;
  if (value.kind !== listing.kind || !KINDS.includes(value.kind as PossessionKind)) return false;
  if (!finiteNumber(value.purchasePrice) || value.purchasePrice < 0) return false;
  if (!finiteNumber(value.purchaseAge) || value.purchaseAge < 0) return false;
  if (!STATUSES.includes(value.status as PossessionStatus)) return false;
  if (listing.kind === 'durable' && value.status !== 'owned') return false;
  return true;
}

export function isValidHobby(value: unknown): value is HobbyRecord {
  if (!isPlainRecord(value)) return false;
  if (!HOBBY_IDS.includes(value.id as HobbyId)) return false;
  if (!finiteNumber(value.level) || !Number.isInteger(value.level)) return false;
  if (value.level < 0 || value.level > HOBBY_LEVEL_CAP) return false;
  if (
    value.lastActionAge !== null &&
    (!finiteNumber(value.lastActionAge) || value.lastActionAge < 0)
  ) {
    return false;
  }
  if (
    value.lastShowcaseAge !== undefined &&
    value.lastShowcaseAge !== null &&
    (!finiteNumber(value.lastShowcaseAge) || !Number.isInteger(value.lastShowcaseAge) || value.lastShowcaseAge < 0)
  ) {
    return false;
  }
  if (
    value.showcaseCount !== undefined &&
    (!finiteNumber(value.showcaseCount) || !Number.isInteger(value.showcaseCount) || value.showcaseCount < 0)
  ) {
    return false;
  }
  return true;
}

export function validPossessions(character: CharacterProfile): OwnedPossession[] {
  return rawPossessions(character).filter(isValidPossession);
}

export function validHobbies(character: CharacterProfile): HobbyRecord[] {
  return rawHobbies(character).filter(isValidHobby);
}

function fail(character: CharacterProfile, reason: string): LifestyleResult {
  return { character, ok: false, reason };
}

function spendableCash(character: CharacterProfile): number {
  return finiteNumber(character.cash) && character.cash > 0 ? character.cash : 0;
}

function withLifestyle(
  character: CharacterProfile,
  possessions: unknown[],
  hobbies: unknown[],
  readingGainAge: number | null,
): CharacterProfile {
  return {
    ...character,
    lifestyle: {
      possessions,
      hobbies,
      readingGainAge,
    },
  };
}

function journal(
  character: CharacterProfile,
  category: LifeEvent['category'],
  title: string,
  message: string,
): LifeEvent {
  return {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title,
    message,
    category,
  };
}

function commit(
  character: CharacterProfile,
  cashDelta: number,
  statDelta: StatEffects,
  entry: LifeEvent,
): CharacterProfile {
  const hasStats =
    Boolean(statDelta.health) ||
    Boolean(statDelta.happiness) ||
    Boolean(statDelta.smarts) ||
    Boolean(statDelta.karma) ||
    Boolean(statDelta.stress);
  const paid = cashDelta !== 0 || hasStats
    ? applyEffects(character, {
        ...(cashDelta !== 0 ? { cash: cashDelta } : {}),
        ...(statDelta.health ? { health: statDelta.health } : {}),
        ...(statDelta.happiness ? { happiness: statDelta.happiness } : {}),
        ...(statDelta.smarts ? { smarts: statDelta.smarts } : {}),
        ...(statDelta.karma ? { karma: statDelta.karma } : {}),
        ...(statDelta.stress ? { stress: statDelta.stress } : {}),
      }).character
    : character;
  return stampPlayerNetWorth({
    ...paid,
    timeline: [...paid.timeline, entry],
  });
}

function requireLifestyleAccess(character: CharacterProfile): LifestyleResult | null {
  if (character.age < LIFESTYLE_MIN_AGE) {
    return fail(character, 'You can shop for this from age 16.');
  }
  if (isCurrentlyIncarcerated(character)) {
    return fail(character, 'Shopping and hobbies are locked while incarcerated.');
  }
  return null;
}

function ownedEquipment(character: CharacterProfile, hobby: HobbyId): OwnedPossession | null {
  const matches = validPossessions(character).filter((item) => {
    const listing = getPossessionListing(item.catalogId);
    return listing?.hobby === hobby && listing.kind === 'durable' && item.status === 'owned';
  });
  return matches.find((item) => getPossessionListing(item.catalogId)?.tier === 'upgrade') ?? matches[0] ?? null;
}

function hobbyRecord(character: CharacterProfile, hobby: HobbyId): HobbyRecord | null {
  return validHobbies(character).find((entry) => entry.id === hobby) ?? null;
}

function schoolDisciplineYears(character: CharacterProfile, hobby: HobbyId): number {
  const discipline = HOBBY_DISCIPLINE_MAP[hobby];
  if (!discipline) return 0;
  const years = character.education?.disciplines?.[discipline]?.totalYears;
  return finiteNumber(years) && years > 0 ? years : 0;
}

export function hasStudiedCraft(character: CharacterProfile, hobby: HobbyId): boolean {
  return validPossessions(character).some(
    (item) =>
      item.status === 'read' &&
      getPossessionListing(item.catalogId)?.bookBonus?.pairsWithHobby === hobby,
  );
}

export function getHobbyPracticeEffects(
  hobby: HobbyId,
  tier: EquipmentTier,
  level: number,
): StatEffects {
  const upgraded = tier === 'upgrade';
  const stress = upgraded ? -4 : -3;
  switch (hobby) {
    case 'cooking':
      return {
        health: upgraded ? 3 : 2,
        happiness: upgraded ? 2 : 1,
        stress,
      };
    case 'writing':
      return {
        smarts: upgraded ? 2 : 1,
        happiness: 1,
        stress,
      };
    case 'gaming':
    case 'music':
    case 'art':
      return {
        happiness: upgraded ? 3 : 2,
        stress,
        ...(upgraded && level >= 3 ? { smarts: 1 } : {}),
      };
  }
}

export function formatStatEffectBadgeItems(
  effects: StatEffects | null | undefined,
): Array<{ label: string; positive: boolean }> {
  if (!effects) return [];
  const badges: Array<{ label: string; positive: boolean }> = [];
  if (effects.health) {
    badges.push({
      label: `${effects.health > 0 ? '+' : ''}${effects.health} Health`,
      positive: isStatDeltaBeneficial('health', effects.health),
    });
  }
  if (effects.happiness) {
    badges.push({
      label: `${effects.happiness > 0 ? '+' : ''}${effects.happiness} Happiness`,
      positive: isStatDeltaBeneficial('happiness', effects.happiness),
    });
  }
  if (effects.smarts) {
    badges.push({
      label: `${effects.smarts > 0 ? '+' : ''}${effects.smarts} Smarts`,
      positive: isStatDeltaBeneficial('smarts', effects.smarts),
    });
  }
  if (effects.karma) {
    badges.push({
      label: `${effects.karma > 0 ? '+' : ''}${effects.karma} Karma`,
      positive: isStatDeltaBeneficial('karma', effects.karma),
    });
  }
  if (effects.stress) {
    badges.push({
      label: `${effects.stress > 0 ? '+' : ''}${effects.stress} Stress`,
      positive: isStatDeltaBeneficial('stress', effects.stress),
    });
  }
  return badges;
}

export function formatStatEffectBadges(effects: StatEffects | null | undefined): string[] {
  return formatStatEffectBadgeItems(effects).map((item) => item.label);
}

export function getShowcaseReputation(showcaseCount: number): {
  tier: ShowcaseReputationTier;
  label: string;
  multiplier: number;
} {
  const count = Math.max(0, Math.floor(showcaseCount));
  const multiplier = Math.min(
    REPUTATION_MAX_MULTIPLIER,
    Number((1 + count * REPUTATION_STEP_BONUS).toFixed(2)),
  );
  if (count >= 6) return { tier: 'sought_after', label: 'Sought-After', multiplier };
  if (count >= 3) return { tier: 'regular', label: 'Local Regular', multiplier };
  if (count >= 1) return { tier: 'rising', label: 'Rising Name', multiplier };
  return { tier: 'newcomer', label: 'Newcomer', multiplier };
}

export interface ShowcaseEligibility {
  eligible: boolean;
  reason?: string;
  usedThisYear: boolean;
  payout: number;
  basePayout: number;
  reputation: { tier: ShowcaseReputationTier; label: string; multiplier: number };
  studiedCraft: boolean;
  isMasteryShowcase: boolean;
  showcaseCount: number;
}

export function getShowcaseEligibility(
  character: CharacterProfile,
  hobby: HobbyId,
): ShowcaseEligibility {
  const equipment = ownedEquipment(character, hobby);
  const listing = equipment ? getPossessionListing(equipment.catalogId) : null;
  const tier: EquipmentTier = listing?.tier === 'upgrade' ? 'upgrade' : 'starter';
  const current = hobbyRecord(character, hobby);
  const level = current?.level ?? 0;
  const showcaseCount = current?.showcaseCount ?? 0;
  const reputation = getShowcaseReputation(showcaseCount);
  const studiedCraft = hasStudiedCraft(character, hobby);
  const usedThisYear = Boolean(current && current.lastShowcaseAge === character.age);
  const effectiveLevel = Math.min(HOBBY_LEVEL_CAP, Math.max(SHOWCASE_MIN_LEVEL, level));
  const basePayout = SHOWCASE_BASE_PAYOUT[tier][effectiveLevel] ?? SHOWCASE_BASE_PAYOUT[tier][SHOWCASE_MIN_LEVEL];
  const payout = Math.round(
    basePayout * reputation.multiplier * (studiedCraft ? STUDIED_CRAFT_MULTIPLIER : 1),
  );
  const isMasteryShowcase = tier === 'upgrade' && level >= HOBBY_LEVEL_CAP;

  if (character.age < LIFESTYLE_MIN_AGE) {
    return {
      eligible: false,
      reason: 'You can shop for this from age 16.',
      usedThisYear,
      payout,
      basePayout,
      reputation,
      studiedCraft,
      isMasteryShowcase,
      showcaseCount,
    };
  }
  if (isCurrentlyIncarcerated(character)) {
    return {
      eligible: false,
      reason: 'Shopping and hobbies are locked while incarcerated.',
      usedThisYear,
      payout,
      basePayout,
      reputation,
      studiedCraft,
      isMasteryShowcase,
      showcaseCount,
    };
  }
  if (!equipment) {
    return {
      eligible: false,
      reason: 'You need the equipment first.',
      usedThisYear,
      payout,
      basePayout,
      reputation,
      studiedCraft,
      isMasteryShowcase,
      showcaseCount,
    };
  }
  if (level < SHOWCASE_MIN_LEVEL) {
    return {
      eligible: false,
      reason: `Reach ${HOBBY_LABELS[hobby].name} Level ${SHOWCASE_MIN_LEVEL} to unlock showcases.`,
      usedThisYear,
      payout,
      basePayout,
      reputation,
      studiedCraft,
      isMasteryShowcase,
      showcaseCount,
    };
  }
  if (usedThisYear) {
    return {
      eligible: false,
      reason: 'You already ran a showcase for this hobby this year.',
      usedThisYear: true,
      payout,
      basePayout,
      reputation,
      studiedCraft,
      isMasteryShowcase,
      showcaseCount,
    };
  }
  return {
    eligible: true,
    usedThisYear: false,
    payout,
    basePayout,
    reputation,
    studiedCraft,
    isMasteryShowcase,
    showcaseCount,
  };
}

export function getLifestyleCareerPerformanceBonus(
  character: CharacterProfile,
  field: CareerField,
): number {
  const matchedHobbies = CAREER_HOBBY_MATCH[field];
  if (!matchedHobbies || matchedHobbies.length === 0) return 0;
  const hobbies = validHobbies(character);
  return hobbies.some((entry) => matchedHobbies.includes(entry.id) && entry.level >= 4) ? 4 : 0;
}

export function buyPossession(character: CharacterProfile, catalogId: string): LifestyleResult {
  const denied = requireLifestyleAccess(character);
  if (denied) return denied;
  const listing = getPossessionListing(catalogId);
  if (!listing) return fail(character, 'That item is not for sale.');
  const owned = validPossessions(character);
  if (owned.some((item) => item.catalogId === listing.id)) {
    return fail(character, 'You already own this.');
  }
  if (listing.hobby) {
    const current = ownedEquipment(character, listing.hobby);
    if (current && listing.tier === 'upgrade' && current.catalogId === listing.replaces) {
      return fail(character, 'Replace the one you already own.');
    }
    if (current) return fail(character, 'You already have something for this hobby.');
  }
  const activeShelfCount = owned.filter((item) => item.status === 'owned').length;
  if (activeShelfCount >= POSSESSION_CAP) return fail(character, 'Your shelf is full.');
  if (spendableCash(character) < listing.price) {
    return fail(character, 'You do not have enough cash.');
  }

  const item: OwnedPossession = {
    id: createId(),
    catalogId: listing.id,
    kind: listing.kind,
    purchasePrice: listing.price,
    purchaseAge: character.age,
    status: 'owned',
  };
  const next = withLifestyle(
    character,
    [...rawPossessions(character), item],
    rawHobbies(character),
    readingGainAgeOf(character),
  );
  return {
    ok: true,
    character: commit(
      next,
      -listing.price,
      {},
      journal(character, 'money', `Bought ${listing.name}`, `You bought ${listing.name} for $${listing.price.toLocaleString()}.`),
    ),
  };
}

export function replaceEquipment(character: CharacterProfile, upgradeCatalogId: string): LifestyleResult {
  const denied = requireLifestyleAccess(character);
  if (denied) return denied;
  const upgrade = getPossessionListing(upgradeCatalogId);
  if (!upgrade || !upgrade.replaces) return fail(character, 'That item is not an upgrade.');
  const starter = validPossessions(character).find(
    (item) => item.catalogId === upgrade.replaces && item.status === 'owned',
  );
  if (!starter) return fail(character, 'You do not own the item this replaces.');
  if (validPossessions(character).some((item) => item.catalogId === upgrade.id)) {
    return fail(character, 'You already own this.');
  }
  const credit = resaleValue(starter.purchasePrice);
  const netDue = upgrade.price - credit;
  if (spendableCash(character) < netDue) return fail(character, 'You do not have enough cash.');

  const replacement: OwnedPossession = {
    id: createId(),
    catalogId: upgrade.id,
    kind: upgrade.kind,
    purchasePrice: upgrade.price,
    purchaseAge: character.age,
    status: 'owned',
  };
  let removed = false;
  const possessions = rawPossessions(character).flatMap((entry) => {
    if (!removed && isValidPossession(entry) && entry.id === starter.id) {
      removed = true;
      return [];
    }
    return [entry];
  });
  const next = withLifestyle(
    character,
    [...possessions, replacement],
    rawHobbies(character),
    readingGainAgeOf(character),
  );
  const starterName = getPossessionListing(starter.catalogId)?.name ?? 'the old one';
  return {
    ok: true,
    character: commit(
      next,
      -netDue,
      {},
      journal(
        character,
        'money',
        `Upgraded to ${upgrade.name}`,
        `You sold the ${starterName} for $${credit.toLocaleString()} and bought a ${upgrade.name} for $${upgrade.price.toLocaleString()}.`,
      ),
    ),
  };
}

export function sellDurable(character: CharacterProfile, possessionId: string): LifestyleResult {
  const denied = requireLifestyleAccess(character);
  if (denied) return denied;
  const item = validPossessions(character).find((entry) => entry.id === possessionId);
  if (!item) return fail(character, 'You do not own that.');
  if (item.kind !== 'durable' || item.status !== 'owned') {
    return fail(character, 'That item cannot be sold.');
  }
  let removed = false;
  const possessions = rawPossessions(character).flatMap((entry) => {
    if (!removed && isValidPossession(entry) && entry.id === item.id) {
      removed = true;
      return [];
    }
    return [entry];
  });
  const credit = resaleValue(item.purchasePrice);
  const next = withLifestyle(character, possessions, rawHobbies(character), readingGainAgeOf(character));
  const name = getPossessionListing(item.catalogId)?.name ?? 'item';
  return {
    ok: true,
    character: commit(
      next,
      credit,
      {},
      journal(character, 'money', `Sold ${name}`, `You sold the ${name} for $${credit.toLocaleString()}.`),
    ),
  };
}

function upsertHobbyRecord(raw: unknown[], nextRecord: HobbyRecord): unknown[] {
  let replaced = false;
  const hobbies = raw.map((entry) => {
    if (!replaced && isValidHobby(entry) && entry.id === nextRecord.id) {
      replaced = true;
      return nextRecord;
    }
    return entry;
  });
  if (!replaced) hobbies.push(nextRecord);
  return hobbies;
}

export function readBook(character: CharacterProfile, possessionId: string): LifestyleResult {
  const denied = requireLifestyleAccess(character);
  if (denied) return denied;
  const item = validPossessions(character).find((entry) => entry.id === possessionId);
  if (!item || item.kind !== 'consumable') return fail(character, 'You do not have that book.');
  if (item.status === 'read') return fail(character, 'You already read this.');
  const listing = getPossessionListing(item.catalogId);
  if (!listing) return fail(character, 'You do not have that book.');

  const grant = readingGainAgeOf(character) !== character.age;
  let updated = false;
  const possessions = rawPossessions(character).map((entry) => {
    if (!updated && isValidPossession(entry) && entry.id === item.id) {
      updated = true;
      return { ...entry, status: 'read' as const };
    }
    return entry;
  });

  let hobbies = rawHobbies(character);
  const pairedHobby = listing.bookBonus?.pairsWithHobby;
  if (pairedHobby) {
    const existing = hobbyRecord(character, pairedHobby);
    const boostedLevel = Math.min(HOBBY_LEVEL_CAP, (existing?.level ?? 0) + 1);
    const boostedRecord: HobbyRecord = {
      id: pairedHobby,
      level: boostedLevel,
      lastActionAge: existing?.lastActionAge ?? null,
      ...(existing?.lastShowcaseAge !== undefined ? { lastShowcaseAge: existing.lastShowcaseAge } : {}),
      ...(existing?.showcaseCount !== undefined ? { showcaseCount: existing.showcaseCount } : {}),
    };
    hobbies = upsertHobbyRecord(hobbies, boostedRecord);
  }

  const effects: StatEffects = {};
  if (grant) effects.smarts = 1;
  if (listing.bookBonus?.happiness) effects.happiness = listing.bookBonus.happiness;
  if (listing.bookBonus?.health) effects.health = listing.bookBonus.health;
  if (listing.bookBonus?.karma) effects.karma = listing.bookBonus.karma;
  if (listing.bookBonus?.stress) effects.stress = listing.bookBonus.stress;

  const next = withLifestyle(
    character,
    possessions,
    hobbies,
    grant ? character.age : readingGainAgeOf(character),
  );
  const pairedLabel = pairedHobby ? HOBBY_LABELS[pairedHobby].name : undefined;
  const scene = bookOutcome(listing.name, grant, pairedLabel);
  return {
    ok: true,
    character: commit(next, 0, effects, journal(character, 'social', scene.title, scene.message)),
  };
}

function performHobby(
  character: CharacterProfile,
  hobby: HobbyId,
  rng: () => number = Math.random,
): LifestyleResult {
  const denied = requireLifestyleAccess(character);
  if (denied) return denied;
  const equipment = ownedEquipment(character, hobby);
  if (!equipment) return fail(character, 'You need the equipment first.');
  const current = hobbyRecord(character, hobby);
  if (current && current.lastActionAge === character.age) {
    return fail(character, 'You already did that this year.');
  }
  const listing = getPossessionListing(equipment.catalogId);
  const tier: EquipmentTier = listing?.tier === 'upgrade' ? 'upgrade' : 'starter';
  const level = current?.level ?? 0;
  const scene = activityOutcome({
    hobby,
    level,
    equipmentId: equipment.catalogId,
    schoolDisciplineYears: schoolDisciplineYears(character, hobby),
  });

  const canBreakthrough =
    character.stats.smarts >= BREAKTHROUGH_MIN_SMARTS && level <= HOBBY_LEVEL_CAP - 2;
  const didBreakthrough = canBreakthrough && rng() < BREAKTHROUGH_CHANCE;
  const levelGain = didBreakthrough ? 2 : 1;
  const nextLevel = Math.min(HOBBY_LEVEL_CAP, level + levelGain);

  const effects: StatEffects = {
    ...getHobbyPracticeEffects(hobby, tier, level),
  };
  if (didBreakthrough) {
    effects.happiness = (effects.happiness ?? 0) + 1;
  }

  const nextRecord: HobbyRecord = {
    id: hobby,
    level: nextLevel,
    lastActionAge: character.age,
    ...(current?.lastShowcaseAge !== undefined ? { lastShowcaseAge: current.lastShowcaseAge } : {}),
    ...(current?.showcaseCount !== undefined ? { showcaseCount: current.showcaseCount } : {}),
  };
  const hobbies = upsertHobbyRecord(rawHobbies(character), nextRecord);
  const next = withLifestyle(character, rawPossessions(character), hobbies, readingGainAgeOf(character));
  const message = didBreakthrough
    ? `${scene.message} Breakthrough session! Your sharp mind pushes your skill forward twice as fast (+2 levels).`
    : scene.message;
  return {
    ok: true,
    character: commit(next, 0, effects, journal(character, 'social', scene.title, message)),
  };
}

export function practiceHobby(
  character: CharacterProfile,
  hobby: HobbyId,
  rng: () => number = Math.random,
): LifestyleResult {
  return performHobby(character, hobby, rng);
}

export function playGame(character: CharacterProfile, rng?: () => number): LifestyleResult {
  return performHobby(character, 'gaming', rng);
}

export function practiceMusic(character: CharacterProfile, rng?: () => number): LifestyleResult {
  return performHobby(character, 'music', rng);
}

export function cookMeal(character: CharacterProfile, rng?: () => number): LifestyleResult {
  return performHobby(character, 'cooking', rng);
}

export function createArt(character: CharacterProfile, rng?: () => number): LifestyleResult {
  return performHobby(character, 'art', rng);
}

export function writePiece(character: CharacterProfile, rng?: () => number): LifestyleResult {
  return performHobby(character, 'writing', rng);
}

export function performHobbyShowcase(character: CharacterProfile, hobby: HobbyId): LifestyleResult {
  const eligibility = getShowcaseEligibility(character, hobby);
  if (!eligibility.eligible) {
    return fail(character, eligibility.reason ?? 'Showcase is unavailable right now.');
  }
  const equipment = ownedEquipment(character, hobby);
  if (!equipment) return fail(character, 'You need the equipment first.');
  const listing = getPossessionListing(equipment.catalogId);
  const tier: EquipmentTier = listing?.tier === 'upgrade' ? 'upgrade' : 'starter';
  const current = hobbyRecord(character, hobby);
  if (!current) return fail(character, `Reach ${HOBBY_LABELS[hobby].name} Level ${SHOWCASE_MIN_LEVEL} to unlock showcases.`);

  const nextShowcaseCount = (current.showcaseCount ?? 0) + 1;
  const nextRecord: HobbyRecord = {
    ...current,
    lastShowcaseAge: character.age,
    showcaseCount: nextShowcaseCount,
  };
  const hobbies = upsertHobbyRecord(rawHobbies(character), nextRecord);
  const next = withLifestyle(character, rawPossessions(character), hobbies, readingGainAgeOf(character));
  const scene = showcaseOutcome({
    hobby,
    tier,
    level: current.level,
    reputationTier: eligibility.reputation.tier,
    payout: eligibility.payout,
    studiedCraft: eligibility.studiedCraft,
  });
  const happinessGain = eligibility.isMasteryShowcase ? 3 : 2;
  return {
    ok: true,
    character: commit(
      next,
      eligibility.payout,
      { happiness: happinessGain },
      journal(character, 'money', scene.title, scene.message),
    ),
  };
}
