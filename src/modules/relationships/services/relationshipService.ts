import type {
  CharacterProfile,
  ChildProfile,
  FamilyWealth,
  LifeEvent,
  PersonProfile,
  RelationshipType,
  RomanticStage,
  StatEffects,
} from '../../../types/game';
import { applyEffects } from '../../character/services/statService';
import { createId } from '../../../utils/id';
import { pickRandom, randomInt } from '../../../utils/random';
import { MALE_NAMES, FEMALE_NAMES, LAST_NAMES } from '../../character/data/names';
import { getOuting, outingScene } from '../data/outings';
import {
  CHAT_OPTIONS,
  COMPLIMENT_OPTIONS,
  GIFT_CATALOG,
  getHangoutOptions,
  INSULT_OPTIONS,
} from '../data/socialInteractions';
import { validPossessions } from '../../lifestyle/services/lifestyleService';
import { stampPlayerNetWorth } from '../../assets/services/assetService';
import type { GiftOption, SocialActionOutcome, SocialActionType } from '../types';

export interface TargetPersonRef {
  id: string;
  name: string;
  role: string;
  type: 'parent' | 'sibling' | 'friend';
  relationship: number;
  generosity?: number;
  wealth?: FamilyWealth;
  isAlive: boolean;
  age: number;
  gender?: 'male' | 'female' | 'non-binary';
  romanceUnlocked?: boolean;
  romanceMeter?: number;
  romanticStage?: 'none' | 'crush' | 'flirting' | 'dating' | 'engaged' | 'married' | 'ex' | 'widowed';
}

const clamp = (val: number, min = 0, max = 100) => Math.min(max, Math.max(min, Math.round(val)));

const COMMITTED_STAGES = new Set<RomanticStage>(['dating', 'engaged', 'married']);
const COMMITTED_TYPES = new Set<RelationshipType>(['dating', 'partner', 'spouse']);
const COMMITTED_ROLES = new Set([
  'Girlfriend',
  'Boyfriend',
  'Fiancé',
  'Fiancée',
  'Wife',
  'Husband',
  'Partner',
]);

/** Returns true if a person profile represents an active romantic partner, fiancé(e), or spouse. */
export function isPartnerProfile(person: PersonProfile): boolean {
  return (
    (person.romanticStage !== undefined && COMMITTED_STAGES.has(person.romanticStage)) ||
    (person.relationshipType !== undefined && COMMITTED_TYPES.has(person.relationshipType)) ||
    COMMITTED_ROLES.has(person.role)
  );
}

interface ResolvedOutingPerson {
  relationship: number;
  isAlive: boolean;
  romanticStage?: RomanticStage;
  relationshipType?: RelationshipType;
  role: string;
}

function finiteRelationship(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function resolveOutingPerson(
  character: CharacterProfile,
  target: TargetPersonRef,
): ResolvedOutingPerson | null {
  if (target.type === 'parent') {
    const parents = character.parents;
    const parent =
      parents?.father?.id === target.id
        ? parents.father
        : parents?.mother?.id === target.id
          ? parents.mother
          : null;
    if (!parent) return null;
    return {
      relationship: finiteRelationship(parent.relationship),
      isAlive: parent.isAlive,
      role: parent.role,
    };
  }

  if (target.type === 'sibling') {
    const sibling = (character.siblings || []).find((item) => item.id === target.id);
    if (!sibling) return null;
    return {
      relationship: finiteRelationship(sibling.relationship),
      isAlive: sibling.isAlive,
      role: sibling.role,
    };
  }

  if (target.type === 'friend') {
    const friend = (character.relationships || []).find((item) => item.id === target.id);
    const partner = character.partner?.id === target.id ? character.partner : null;
    const person = friend ?? partner;
    if (!person) return null;
    return {
      relationship: finiteRelationship(person.relationship),
      isAlive: true,
      romanticStage: person.romanticStage,
      relationshipType: person.relationshipType,
      role: person.role,
    };
  }

  return null;
}

function isCommittedPartner(
  character: CharacterProfile,
  personId: string,
  person: ResolvedOutingPerson,
): boolean {
  if (character.partner?.id === personId) return true;
  if (person.romanticStage && COMMITTED_STAGES.has(person.romanticStage)) return true;
  if (person.relationshipType && COMMITTED_TYPES.has(person.relationshipType)) return true;
  return COMMITTED_ROLES.has(person.role);
}

function ownsInstrument(character: CharacterProfile): boolean {
  return validPossessions(character).some(
    (item) => item.catalogId === 'instrument_keyboard' || item.catalogId === 'instrument_piano',
  );
}

function refuseOuting(
  character: CharacterProfile,
  target: TargetPersonRef,
  headline: string,
  narrative: string,
): { character: CharacterProfile; outcome: SocialActionOutcome } {
  return {
    character,
    outcome: {
      actionType: 'outing',
      success: false,
      headline,
      narrative,
      relationshipDelta: 0,
      statEffects: {},
      targetName: target.name,
      cashDelta: 0,
    },
  };
}

/**
 * Checks whether an interactive action has already been performed with a target this year.
 */
export function hasPerformedActionThisYear(
  character: CharacterProfile,
  targetId: string,
  actionType: SocialActionType
): boolean {
  if (actionType === 'insult') return false; // Insults can be done repeatedly
  const actions = character.yearlySocialActions?.[targetId] || [];
  return actions.includes(actionType);
}

/**
 * Executes a social action between the active player and an NPC (parent, sibling, or friend).
 */
export function executeSocialAction(
  character: CharacterProfile,
  target: TargetPersonRef,
  actionType: SocialActionType,
  giftOption?: GiftOption,
  selectedOptionId?: string
): { character: CharacterProfile; outcome: SocialActionOutcome } {
  if (!target.isAlive) {
    return {
      character,
      outcome: {
        actionType,
        success: false,
        headline: 'Rest in Peace',
        narrative: `${target.name} has passed away. You visited their resting place to pay your respects.`,
        relationshipDelta: 0,
        statEffects: {},
        targetName: target.name,
      },
    };
  }

  let relationshipDelta = 0;
  let relationshipBase = target.relationship;
  let headline = '';
  let narrative = '';
  let success = true;
  let cashDelta = 0;
  const statChanges: StatEffects = {};

  const stage =
    character.age <= 12 ? 'childhood' : character.age <= 17 ? 'teens' : 'adulthood';

  switch (actionType) {
    case 'spend_time': {
      const hangoutOptions = getHangoutOptions(stage);
      const option = selectedOptionId
        ? hangoutOptions.find((o) => o.id === selectedOptionId) || hangoutOptions[0]
        : pickRandom(hangoutOptions);
      relationshipDelta = randomInt(8, 15);
      statChanges.happiness = randomInt(4, 9);
      statChanges.stress = -4;
      headline = option.title;
      narrative = `You spent quality time with ${target.name} and ${option.activityNarrative}`;
      break;
    }

    case 'conversation': {
      const option = selectedOptionId
        ? CHAT_OPTIONS.find((o) => o.id === selectedOptionId) || CHAT_OPTIONS[0]
        : pickRandom(CHAT_OPTIONS);
      const isPositive = target.relationship >= 25 || Math.random() > 0.3;
      if (isPositive) {
        relationshipDelta = randomInt(6, 12);
        statChanges.happiness = randomInt(3, 7);
        statChanges.stress = -3;
        headline = option.title;
        narrative = `You had an engaging conversation with ${target.name}, ${option.positiveLine}`;
      } else {
        success = false;
        relationshipDelta = randomInt(-6, -2);
        statChanges.happiness = randomInt(-4, -1);
        headline = 'Awkward Silence';
        narrative = `You tried talking with ${target.name} about ${option.title.toLowerCase()}, but ended up ${option.awkwardLine}`;
      }
      break;
    }

    case 'compliment': {
      const option = selectedOptionId
        ? COMPLIMENT_OPTIONS.find((o) => o.id === selectedOptionId) || COMPLIMENT_OPTIONS[0]
        : pickRandom(COMPLIMENT_OPTIONS);
      const wellReceived = target.relationship >= 20 || Math.random() > 0.2;
      if (wellReceived) {
        relationshipDelta = randomInt(7, 14);
        statChanges.happiness = randomInt(3, 6);
        headline = 'Flattered!';
        narrative = `You warmly ${option.complimentText} ${target.name} beamed with genuine appreciation.`;
      } else {
        success = false;
        relationshipDelta = randomInt(-3, 1);
        headline = 'Skeptical Reaction';
        narrative = `You complimented ${target.name} on their ${option.title.toLowerCase()}, but they looked at you suspiciously and wondered if you were mocking them.`;
      }
      break;
    }

    case 'insult': {
      const option = selectedOptionId
        ? INSULT_OPTIONS.find((o) => o.id === selectedOptionId) || INSULT_OPTIONS[0]
        : pickRandom(INSULT_OPTIONS);
      relationshipDelta = randomInt(-28, -15);
      statChanges.happiness = randomInt(-6, -2);
      statChanges.karma = -5;
      success = false;
      headline = 'Heated Clash!';
      narrative = `You confronted ${target.name} and ${option.insultText} Things became intensely bitter between you two.`;
      break;
    }

    case 'give_gift': {
      const gift = giftOption || GIFT_CATALOG[0];
      if (gift.cost > character.cash) {
        return {
          character,
          outcome: {
            actionType,
            success: false,
            headline: 'Insufficient Funds',
            narrative: `You could not afford to purchase the ${gift.name} ($${gift.cost.toLocaleString()}).`,
            relationshipDelta: 0,
            statEffects: {},
            targetName: target.name,
          },
        };
      }

      cashDelta = -gift.cost;
      statChanges.cash = -gift.cost;

      let baseBoost = 10;
      if (gift.tier === 'thoughtful') baseBoost = 16;
      if (gift.tier === 'luxury') baseBoost = 26;
      if (gift.tier === 'lavish') baseBoost = 40;

      relationshipDelta = baseBoost + randomInt(-2, 4);
      statChanges.happiness = randomInt(3, 8);
      headline = 'Gift Accepted!';
      narrative = `You gifted ${target.name} a ${gift.name} ${gift.icon}. They were touched by your generosity!`;
      break;
    }

    case 'ask_money': {
      // Parents or close friends
      const generosity = target.generosity ?? 65;
      const wealth = target.wealth || 'modest';

      let maxAsk = 100;
      if (wealth === 'struggling') maxAsk = 60;
      if (wealth === 'modest') maxAsk = 180;
      if (wealth === 'comfortable') maxAsk = 550;
      if (wealth === 'wealthy') maxAsk = 2200;

      const willGive = (target.relationship * 0.6 + generosity * 0.4) > 55;

      if (willGive) {
        const giftAmount = randomInt(Math.round(maxAsk * 0.4), maxAsk);
        cashDelta = giftAmount;
        statChanges.cash = giftAmount;
        relationshipDelta = randomInt(1, 4);
        headline = 'Request Approved!';
        narrative = `${target.name} gladly handed you $${giftAmount.toLocaleString()} to help you out.`;
      } else {
        success = false;
        relationshipDelta = randomInt(-6, -2);
        statChanges.happiness = randomInt(-5, -2);
        headline = 'Request Denied';
        narrative = `${target.name} turned down your request for cash and advised you to be more responsible with money.`;
      }
      break;
    }

    case 'outing': {
      const resolved = resolveOutingPerson(character, target);
      if (!resolved) {
        return refuseOuting(character, target, 'Nobody There', 'That person is not part of your life.');
      }
      if (!resolved.isAlive) {
        return refuseOuting(
          character,
          target,
          'Rest in Peace',
          `${target.name} has passed away. You visited their resting place to pay your respects.`,
        );
      }
      if (isCommittedPartner(character, target.id, resolved)) {
        return refuseOuting(
          character,
          target,
          'Dates Stay on the Romance Card',
          `Dates with ${target.name} stay on the romance card.`,
        );
      }

      const outing = selectedOptionId ? getOuting(selectedOptionId) : null;
      if (!outing) {
        return refuseOuting(character, target, 'Cannot Go Out', 'That outing is not available.');
      }
      if (character.age < outing.minAge) {
        return refuseOuting(
          character,
          target,
          'Too Young',
          `You can do this from age ${outing.minAge}.`,
        );
      }
      if (outing.minRelationship !== null && resolved.relationship < outing.minRelationship) {
        return refuseOuting(
          character,
          target,
          'Not Close Enough',
          'You are not close enough for a whole day out.',
        );
      }
      if (hasPerformedActionThisYear(character, target.id, 'outing')) {
        return refuseOuting(
          character,
          target,
          'Already Went Out',
          `You already went out with ${target.name} this year.`,
        );
      }
      if (outing.price > character.cash) {
        return refuseOuting(character, target, 'Not Enough Cash', 'You do not have enough cash.');
      }

      const scene = outingScene(outing, resolved.relationship, ownsInstrument(character));
      relationshipBase = resolved.relationship;
      relationshipDelta = scene.relationshipDelta;
      headline = scene.title;
      narrative = `${scene.scene} You spent $${outing.price}.`;
      cashDelta = -outing.price;
      statChanges.cash = -outing.price;
      statChanges.happiness = scene.happinessDelta;
      statChanges.stress = -6;
      success = true;
      break;
    }
  }

  // Record this action into yearly cooldown tracking
  const currentActions = character.yearlySocialActions?.[target.id] || [];
  const updatedYearlyActions = {
    ...(character.yearlySocialActions || {}),
    [target.id]: [...currentActions, actionType],
  };

  // Update target's relationship meter in character state
  const newRelScore = clamp(relationshipBase + relationshipDelta);

  let updatedParents = character.parents;
  let updatedSiblings = character.siblings;
  let updatedRelationships = character.relationships;
  let updatedPartner = character.partner ? { ...character.partner } : null;

  if (target.type === 'parent') {
    if (target.id === character.parents.father.id) {
      updatedParents = {
        ...updatedParents,
        father: { ...updatedParents.father, relationship: newRelScore },
      };
    } else if (target.id === character.parents.mother.id) {
      updatedParents = {
        ...updatedParents,
        mother: { ...updatedParents.mother, relationship: newRelScore },
      };
    }
  } else if (target.type === 'sibling') {
    updatedSiblings = (character.siblings || []).map((sib) =>
      sib.id === target.id ? { ...sib, relationship: newRelScore } : sib
    );
  } else {
    updatedRelationships = (character.relationships || []).map((rel) =>
      rel.id === target.id
        ? {
            ...rel,
            relationship: newRelScore,
            lastInteractedAge: character.age,
            yearsNeglected: 0,
            cohortType: newRelScore >= 80 ? 'best_friend' : newRelScore >= 60 ? 'friend' : rel.cohortType,
          }
        : rel
    );
    if (updatedPartner && updatedPartner.id === target.id) {
      updatedPartner = {
        ...updatedPartner,
        relationship: newRelScore,
      };
    }
  }

  // Create Life Timeline Journal entry
  const journalEntry: LifeEvent = {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title: headline,
    message: narrative,
    category: 'relationship',
    icon: actionType === 'insult' ? '😠' : actionType === 'give_gift' ? '🎁' : '👥',
  };

  // Apply stat and cash effects to character
  const { character: affectedCharacter } = applyEffects(
    {
      ...character,
      parents: updatedParents,
      siblings: updatedSiblings,
      relationships: updatedRelationships,
      partner: updatedPartner,
      yearlySocialActions: updatedYearlyActions,
      timeline: [...character.timeline, journalEntry],
    },
    statChanges
  );

  return {
    character: affectedCharacter,
    outcome: {
      actionType,
      success,
      headline,
      narrative,
      relationshipDelta,
      statEffects: statChanges,
      targetName: target.name,
      cashDelta,
    },
  };
}

/**
 * Finds a new prospective friend based on player's current stage of life.
 */
export function findNewFriend(character: CharacterProfile): {
  character: CharacterProfile;
  friend: PersonProfile;
} {
  const isMale = Math.random() < 0.5;
  const gender = isMale ? 'male' : 'female';
  const firstName = isMale ? pickRandom(MALE_NAMES) : pickRandom(FEMALE_NAMES);
  const lastName = pickRandom(LAST_NAMES);

  let role = 'Neighbor';
  let originStory = 'You struck up a conversation at a neighborhood block party.';
  let stageMet: 'childhood' | 'middle_school' | 'high_school' | 'university' | 'adulthood' = 'adulthood';
  let age = character.age + randomInt(-2, 2);

  if (character.age <= 10) {
    stageMet = 'childhood';
    role = 'Classmate';
    originStory = 'You bonded during afternoon recess sharing colored pencils and snacks.';
    age = Math.max(5, character.age + randomInt(-1, 1));
  } else if (character.age <= 13) {
    stageMet = 'middle_school';
    role = 'Middle School Classmate';
    originStory = 'You were paired as lab partners for science class.';
    age = Math.max(11, character.age + randomInt(-1, 1));
  } else if (character.age <= 17) {
    stageMet = 'high_school';
    role = 'High School Friend';
    originStory = 'You sat together in the cafeteria and bonded over mutual interests.';
    age = Math.max(14, character.age + randomInt(-1, 1));
  } else if (character.education.currentStage === 'university') {
    stageMet = 'university';
    role = 'University Student';
    originStory = 'You met at a campus seminar and formed a study group together.';
    age = Math.max(18, character.age + randomInt(-1, 2));
  } else if (character.career.currentJob) {
    stageMet = 'adulthood';
    role = `Coworker at ${character.career.currentJob.companyName}`;
    originStory = `You met at ${character.career.currentJob.companyName} during an all-hands team lunch.`;
    age = Math.max(22, character.age + randomInt(-4, 5));
  } else {
    stageMet = 'adulthood';
    role = 'Local Friend';
    originStory = 'You met at a local gym and hit it off right away.';
    age = Math.max(18, character.age + randomInt(-3, 4));
  }

  const newFriend: PersonProfile = {
    id: createId(),
    firstName,
    lastName,
    gender,
    age,
    role,
    relationshipType: 'friend',
    relationship: randomInt(65, 85),
    originStory,
    stageMet,
    avatarEmoji: gender === 'male' ? '👦' : '👧',
  };

  const journalEntry: LifeEvent = {
    id: createId(),
    age: character.age,
    year: character.birthYear + character.age,
    title: 'New Friendship!',
    message: `You became good friends with ${firstName} ${lastName} (${role}). ${originStory}`,
    category: 'relationship',
    icon: '🤝',
  };

  return {
    character: {
      ...character,
      relationships: [...character.relationships, newFriend],
      timeline: [...character.timeline, journalEntry],
    },
    friend: newFriend,
  };
}

export type ChildParentingAction = 'spend_time' | 'praise' | 'allowance' | 'pay_tuition';

export interface ChildParentingResult {
  succeeded: boolean;
  character: CharacterProfile;
  title: string;
  message: string;
  icon: string;
  deltas: {
    cashDelta?: number;
    relationshipDelta?: number;
    relationshipLabel?: string;
    happinessDelta?: number;
    smartsDelta?: number;
  };
}

const COLLEGE_TUITION_COST = 15000;

/** Returns true only when a child is college age (18–21) and still eligible for tuition support. */
export function canPayChildCollegeTuition(child: ChildProfile): boolean {
  if (!child.isAlive) return false;
  if (child.age < 18 || child.age > 21) return false;
  if (child.collegeTuitionStatus === 'paid') return false;
  if (child.occupation === 'College Graduate' || child.occupation === 'Employed') return false;
  return true;
}

/** Returns an age- and gender-appropriate avatar emoji for a child profile. */
export function getChildAvatarEmoji(child: Pick<ChildProfile, 'age' | 'gender'>): string {
  if (child.age <= 3) return '👶';
  if (child.age <= 12) return child.gender === 'female' ? '👧' : '👦';
  if (child.age <= 17) return '🧑';
  return child.gender === 'female' ? '👩' : '👨';
}

/**
 * Applies a child parenting interaction (`spend_time`, `praise`, `allowance`, `pay_tuition`)
 * consistently for both RelationshipsScreen and RomanceScreen.
 */
export function performChildParentingAction(
  character: CharacterProfile,
  childId: string,
  action: ChildParentingAction,
  amount = 0,
): ChildParentingResult {
  const children = character.children || [];
  const child = children.find((c) => c.id === childId);
  if (!child) {
    return {
      succeeded: false,
      character,
      title: 'Unavailable',
      message: 'Child profile could not be found.',
      icon: '👶',
      deltas: {},
    };
  }

  const year = character.birthYear + character.age;

  if (action === 'spend_time') {
    const updatedChildren = children.map((c) =>
      c.id === child.id
        ? {
            ...c,
            relationship: clamp(c.relationship + 12),
            happiness: clamp(c.happiness + 10),
          }
        : c
    );
    const journalEntry: LifeEvent = {
      id: createId(),
      age: character.age,
      year,
      title: `Quality Time with ${child.firstName}`,
      message: `You spent memorable quality time with ${child.firstName}! Your bond and their happiness blossomed.`,
      category: 'relationship',
      icon: '🧸',
    };
    const nextChar: CharacterProfile = {
      ...character,
      children: updatedChildren,
      timeline: [...(character.timeline || []), journalEntry],
      stats: {
        ...character.stats,
        happiness: clamp(character.stats.happiness + 5),
      },
    };
    return {
      succeeded: true,
      character: nextChar,
      title: `Quality Time with ${child.firstName}`,
      message: `You spent quality time with ${child.firstName}. They smiled and laughed, feeling loved and supported!`,
      icon: '🧸',
      deltas: {
        relationshipDelta: 12,
        happinessDelta: 5,
      },
    };
  }

  if (action === 'praise') {
    const updatedChildren = children.map((c) =>
      c.id === child.id
        ? {
            ...c,
            relationship: clamp(c.relationship + 8),
            smarts: clamp(c.smarts + 4),
          }
        : c
    );
    const journalEntry: LifeEvent = {
      id: createId(),
      age: character.age,
      year,
      title: `Praised ${child.firstName}`,
      message: `You praised ${child.firstName} for their efforts! Their confidence and smarts soared.`,
      category: 'relationship',
      icon: '⭐',
    };
    return {
      succeeded: true,
      character: {
        ...character,
        children: updatedChildren,
        timeline: [...(character.timeline || []), journalEntry],
      },
      title: `Praised ${child.firstName}`,
      message: `You praised ${child.firstName}. Their face lit up with pride!`,
      icon: '⭐',
      deltas: {
        relationshipDelta: 8,
        smartsDelta: 4,
      },
    };
  }

  if (action === 'allowance') {
    const normalizedAmount = Math.max(0, Math.round(amount));
    if (normalizedAmount <= 0) {
      return {
        succeeded: false,
        character,
        title: 'Invalid Allowance',
        message: 'Allowance amount must be positive.',
        icon: '💵',
        deltas: {},
      };
    }
    if (character.cash < normalizedAmount) {
      return {
        succeeded: false,
        character,
        title: 'Insufficient Cash',
        message: `You need at least $${normalizedAmount.toLocaleString()} to give an allowance.`,
        icon: '💵',
        deltas: {},
      };
    }
    const updatedChildren = children.map((c) =>
      c.id === child.id
        ? {
            ...c,
            relationship: clamp(c.relationship + 10),
            happiness: clamp(c.happiness + 15),
          }
        : c
    );
    const journalEntry: LifeEvent = {
      id: createId(),
      age: character.age,
      year,
      title: `Allowance for ${child.firstName}`,
      message: `You gave ${child.firstName} a $${normalizedAmount.toLocaleString()} allowance!`,
      category: 'relationship',
      icon: '💵',
    };
    const nextChar = stampPlayerNetWorth({
      ...character,
      cash: character.cash - normalizedAmount,
      children: updatedChildren,
      timeline: [...(character.timeline || []), journalEntry],
      stats: {
        ...character.stats,
        happiness: clamp(character.stats.happiness + 5),
      },
    });
    return {
      succeeded: true,
      character: nextChar,
      title: 'Allowance Given',
      message: `You gave ${child.firstName} $${normalizedAmount.toLocaleString()}! They beamed with joy and thanked you warmly.`,
      icon: '💵',
      deltas: {
        cashDelta: -normalizedAmount,
        relationshipDelta: 10,
        happinessDelta: 5,
      },
    };
  }

  // pay_tuition
  if (!canPayChildCollegeTuition(child)) {
    return {
      succeeded: false,
      character,
      title: 'Tuition Not Needed',
      message: `${child.firstName} does not currently need college tuition support.`,
      icon: '🎓',
      deltas: {},
    };
  }
  if (character.cash < COLLEGE_TUITION_COST) {
    return {
      succeeded: false,
      character,
      title: 'Insufficient Cash',
      message: 'You need at least $15,000 for college tuition.',
      icon: '🎓',
      deltas: {},
    };
  }
  const updatedChildren = children.map((c) =>
    c.id === child.id
      ? {
          ...c,
          relationship: 100,
          occupation: 'College Graduate',
          collegeTuitionStatus: 'paid' as const,
        }
      : c
  );
  const journalEntry: LifeEvent = {
    id: createId(),
    age: character.age,
    year,
    title: `College Tuition for ${child.firstName}`,
    message: `You paid $15,000 for ${child.firstName}'s college tuition! They graduated and are deeply grateful!`,
    category: 'milestone',
    icon: '🎓',
  };
  const nextChar = stampPlayerNetWorth({
    ...character,
    cash: character.cash - COLLEGE_TUITION_COST,
    children: updatedChildren,
    timeline: [...(character.timeline || []), journalEntry],
    stats: {
      ...character.stats,
      happiness: clamp(character.stats.happiness + 20),
    },
  });
  return {
    succeeded: true,
    character: nextChar,
    title: 'College Tuition Paid! 🎓',
    message: `You paid $15,000 for ${child.firstName}'s college degree! They graduated with honors and will never forget your generosity.`,
    icon: '🎓',
    deltas: {
      cashDelta: -COLLEGE_TUITION_COST,
      relationshipDelta: Math.max(0, 100 - child.relationship),
      relationshipLabel: 'Max 100%',
      happinessDelta: 20,
    },
  };
}
