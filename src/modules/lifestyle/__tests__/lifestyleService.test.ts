import type { CharacterProfile } from '../../../types/game';
import { createInitialCareerState } from '../../career/services/careerService';
import { createEmptyCrimeState } from '../../crime/services/crimeSelectors';
import { createInitialEducation } from '../../education/services/educationService';
import { calculatePlayerNetWorth } from '../../assets/services/assetService';
import { getPropertyListing } from '../../assets/data/propertyCatalog';
import type { OwnedProperty } from '../../assets/types';
import { lifestyleIllustrationId } from '../data/illustrationIds';
import { POSSESSION_CATALOG, getPossessionListing } from '../data/possessionCatalog';
import {
  buyPossession,
  cookMeal,
  createArt,
  getLifestyleCareerPerformanceBonus,
  getShowcaseEligibility,
  getShowcaseReputation,
  hasStudiedCraft,
  isValidHobby,
  performHobbyShowcase,
  playGame,
  practiceMusic,
  readBook,
  replaceEquipment,
  sellDurable,
  validHobbies,
  validPossessions,
  writePiece,
} from '../services/lifestyleService';

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function character(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  return {
    id: 'char_lifestyle',
    firstName: 'Mina',
    lastName: 'Cole',
    gender: 'female',
    age: 16,
    birthYear: 2000,
    city: 'Austin',
    country: 'United States',
    isAlive: true,
    stats: { health: 80, happiness: 70, smarts: 40, looks: 60, karma: 55 },
    cash: 5000,
    bankBalance: 800,
    netWorth: 5800,
    occupation: 'Unemployed',
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Owen',
        lastName: 'Cole',
        age: 45,
        occupation: 'Teacher',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      mother: {
        id: 'mom',
        role: 'mother',
        firstName: 'Irene',
        lastName: 'Cole',
        age: 43,
        occupation: 'Nurse',
        isAlive: true,
        relationship: 80,
        generosity: 60,
      },
      wealth: 'comfortable',
    },
    relationships: [],
    education: createInitialEducation(),
    career: createInitialCareerState(),
    timeline: [],
    seenEventIds: [],
    ...overrides,
  };
}

function home(): OwnedProperty {
  const listing = getPropertyListing('studio_austin_loft');
  if (!listing) throw new Error('Missing loft listing');
  return {
    id: 'loft-1',
    catalogId: listing.id,
    type: listing.type,
    name: listing.name,
    city: listing.city,
    purchasePrice: listing.purchasePrice,
    purchaseAge: 18,
    marketValue: 88000,
    mortgage: null,
  };
}

function bookCopy(id: string, catalogId = 'book_short_stories') {
  return {
    id,
    catalogId,
    kind: 'consumable' as const,
    purchasePrice: 12,
    purchaseAge: 16,
    status: 'owned' as const,
  };
}

const young = character({ age: 15, cash: 5000 });
const refusedAge = buyPossession(young, 'book_short_stories');
assert(refusedAge.ok === false && refusedAge.character === young, 'under 16 returns the same character');

const broke = character({ cash: 10, bankBalance: 9000 });
const refusedCash = buyPossession(broke, 'book_short_stories');
assert(refusedCash.ok === false && refusedCash.character === broke, 'unaffordable purchase returns the same character');
assert(broke.bankBalance === 9000 && broke.cash === 10, 'bank balance is not a wallet');

const buyer = character({ cash: 5000, bankBalance: 800, assets: { properties: [home()] } });
const beforeWorth = calculatePlayerNetWorth(buyer);
const bought = buyPossession(buyer, 'computer_home');
assert(bought.ok, 'home computer purchase succeeds');
const owner = bought.character;
assert(owner.cash === 4350, 'cash falls by the catalog price once');
assert(owner.stats.happiness === buyer.stats.happiness, 'purchase does not change happiness');
assert(owner.bankBalance === 800, 'bank balance stays put');
assert(owner.assets?.properties?.[0] === buyer.assets?.properties?.[0], 'property record is untouched');
const deed = owner.assets?.properties?.[0] as OwnedProperty;
assert(deed.marketValue === 88000, 'property market value stays 88000');
assert(calculatePlayerNetWorth(owner) === beforeWorth - 650, 'net worth moves only by the cash delta');
assert(owner.netWorth === calculatePlayerNetWorth(owner), 'stored net worth matches the formula');
assert(validPossessions(owner).length === 1, 'one possession is recorded');
assert(owner.timeline.length === 1 && owner.timeline[0]?.category === 'money', 'purchase writes one money event');
assert(!buyer.lifestyle, 'the original character still has no lifestyle field');

const noShelf = character();
assert(calculatePlayerNetWorth(noShelf) === 5800, 'a life with no lifestyle field keeps the existing net worth');

const upgradeOnly = buyPossession(character({ cash: 3000 }), 'computer_rig');
assert(upgradeOnly.ok && upgradeOnly.character.cash === 900, 'buying the rig with nothing owned charges the full price');

const starter = buyPossession(character({ cash: 3000 }), 'computer_home').character;
const blockedUpgrade = buyPossession(starter, 'computer_rig');
assert(blockedUpgrade.character === starter, 'an upgrade while the starter is owned is not a normal purchase');

const shortOnReplace = {
  ...starter,
  cash: 100,
  lifestyle: {
    possessions: [
      {
        ...validPossessions(starter)[0]!,
        purchasePrice: 650,
      },
    ],
    hobbies: [{ id: 'gaming' as const, level: 3, lastActionAge: 16 }],
  },
};
const failedReplace = replaceEquipment(shortOnReplace, 'computer_rig');
assert(failedReplace.character === shortOnReplace, 'an unaffordable replacement returns the same character');
assert(validPossessions(failedReplace.character).some((item) => item.catalogId === 'computer_home'), 'the starter stays');
assert(!validPossessions(failedReplace.character).some((item) => item.catalogId === 'computer_rig'), 'the upgrade is not added');

const ready = {
  ...starter,
  cash: 2000,
  lifestyle: {
    possessions: validPossessions(starter),
    hobbies: [{ id: 'gaming' as const, level: 3, lastActionAge: 15 }],
  },
};
const replaced = replaceEquipment(ready, 'computer_rig');
assert(replaced.ok, 'replacement succeeds when the net amount is covered');
const upgraded = replaced.character;
assert(upgraded.cash === 2000 - (2100 - Math.round(650 * 0.4)), 'one cash delta equals price minus resale');
assert(validPossessions(upgraded).length === 1 && validPossessions(upgraded)[0]?.catalogId === 'computer_rig', 'the starter is gone and the rig is owned');
assert(validPossessions(upgraded)[0]?.purchasePrice === 2100, 'the new possession stores the catalog price');
assert(validHobbies(upgraded)[0]?.level === 3 && validHobbies(upgraded)[0]?.lastActionAge === 15, 'hobby level and last action age stay');
assert(upgraded.timeline.filter((event) => event.category === 'money').length === starter.timeline.length + 1, 'replacement writes one money line');

const customPrice = character({
  cash: 1000,
  lifestyle: {
    possessions: [{
      id: 'custom-pc',
      catalogId: 'computer_home',
      kind: 'durable',
      purchasePrice: 500,
      purchaseAge: 16,
      status: 'owned',
    }],
    hobbies: [],
  },
});
const soldCustom = sellDurable(customPrice, 'custom-pc');
assert(soldCustom.ok && soldCustom.character.cash === 1200, 'resale uses the stored purchase price');
assert(soldCustom.character.timeline[0]?.message.includes('$200'), 'the timeline names the stored-price credit');

const novel = buyPossession(character(), 'book_short_stories').character;
const keptBook = sellDurable(novel, validPossessions(novel)[0]!.id);
assert(keptBook.character === novel && keptBook.ok === false, 'a book cannot be sold');

const afterSale = soldCustom.character;
const noMachine = playGame(afterSale);
assert(noMachine.character === afterSale && noMachine.ok === false, 'play fails after the computer is sold');

const gamer = buyPossession(character({ age: 16 }), 'computer_home').character;
const firstPlay = playGame(gamer);
assert(firstPlay.ok, 'the first play succeeds');
assert(firstPlay.character.timeline.at(-1)?.message.includes('manual still open'), 'level 0 uses the first home-computer scene');
assert(validHobbies(firstPlay.character)[0]?.level === 1, 'the first play raises the level after the scene');
const sameYear = playGame(firstPlay.character);
assert(sameYear.character === firstPlay.character, 'a second play in the same year returns the same character');
assert(sameYear.character.timeline.length === firstPlay.character.timeline.length, 'the second play does not grow the timeline');

const nextYear = playGame({ ...firstPlay.character, age: 17 });
assert(nextYear.ok, 'the next age can play again');
assert(nextYear.character.timeline.at(-1)?.message.includes('a little further'), 'the second year uses the level from before the increase');
assert(validHobbies(nextYear.character)[0]?.level === 2, 'the second play raises the level to 2');

const master = character({
  age: 20,
  lifestyle: {
    possessions: [{
      id: 'piano-1',
      catalogId: 'instrument_piano',
      kind: 'durable',
      purchasePrice: 1600,
      purchaseAge: 18,
      status: 'owned',
    }],
    hobbies: [{ id: 'music', level: 5, lastActionAge: 19 }],
  },
});
const mastered = practiceMusic(master);
assert(mastered.ok, 'a mastered hobby can still be practiced');
assert(mastered.character.timeline.at(-1)?.message.includes('full piece from memory'), 'level 5 uses the mastered piano scene');
assert(validHobbies(mastered.character)[0]?.level === 5, 'level stays at 5');

const ceiling = character({
  lifestyle: {
    possessions: [{
      id: 'pc-ceiling',
      catalogId: 'computer_home',
      kind: 'durable',
      purchasePrice: 650,
      purchaseAge: 16,
      status: 'owned',
    }],
    hobbies: [{ id: 'gaming', level: 3, lastActionAge: null }],
  },
});
const ceilingPlay = playGame(ceiling);
assert(ceilingPlay.character.timeline.at(-1)?.message.includes('cannot run'), 'level 3 on the home computer uses the ceiling scene');

const rigPlay = playGame(character({
  lifestyle: {
    possessions: [{
      id: 'rig-1',
      catalogId: 'computer_rig',
      kind: 'durable',
      purchasePrice: 2100,
      purchaseAge: 16,
      status: 'owned',
    }],
    hobbies: [{ id: 'gaming', level: 3, lastActionAge: null }],
  },
}));
assert(rigPlay.character.timeline.at(-1)?.message.includes('write down a clear time'), 'level 3 on the rig uses the rig scene');

const reader = character({ stats: { health: 80, happiness: 70, smarts: 40, looks: 60, karma: 55 } });
const firstBook = buyPossession(reader, 'book_short_stories').character;
const secondBook = buyPossession(firstBook, 'book_programming').character;
const firstRead = readBook(secondBook, validPossessions(secondBook).find((item) => item.catalogId === 'book_short_stories')!.id);
const secondRead = readBook(firstRead.character, validPossessions(firstRead.character).find((item) => item.catalogId === 'book_programming')!.id);
assert(firstRead.character.stats.smarts === 41, 'the first book this year grants one smarts');
assert(secondRead.character.stats.smarts === 41, 'the second book the same year does not grant smarts');
assert(secondRead.character.lifestyle?.readingGainAge === secondRead.character.age, 'reading gain age is the current age');
assert(secondRead.character.timeline.at(-1)?.message.includes('already learned something new this year'), 'the capped read says so');
assert(secondRead.character.timeline.filter((event) => event.category === 'social').length === 2, 'both reads are on the timeline');
const laterBook = buyPossession({ ...secondRead.character, age: 17 }, 'book_music_life').character;
const laterRead = readBook(laterBook, validPossessions(laterBook).find((item) => item.catalogId === 'book_music_life')!.id);
assert(laterRead.character.stats.smarts === 42, 'the next age can grant smarts again');

const school = character();
school.education.disciplines.music.totalYears = 2;
const withKeyboard = buyPossession(school, 'instrument_keyboard').character;
const practiced = practiceMusic(withKeyboard);
assert(practiced.character.timeline.at(-1)?.message.includes('school pieces are still in your hands'), 'school music colors the first practice');
assert(practiced.character.education.disciplines.music.totalYears === 2, 'practice does not write the school discipline');

const broken = { id: 'not-a-possession' };
const shelf = character({
  cash: 100,
  lifestyle: { possessions: [broken], hobbies: [{ id: 'nope' }] },
});
const stillBroken = buyPossession(shelf, 'book_short_stories');
assert(stillBroken.ok, 'a malformed row does not block a purchase under the cap');
assert(stillBroken.character.lifestyle?.possessions[0] === broken, 'the malformed possession is preserved');
assert(validPossessions(stillBroken.character).length === 1, 'the malformed row is ignored');

const crowded = character({
  lifestyle: {
    possessions: Array.from({ length: 8 }, (_, index) => bookCopy(`copy-${index}`)),
    hobbies: [],
  },
});
const full = buyPossession(crowded, 'computer_home');
assert(full.character === crowded, 'eight valid possessions fill the shelf');

assert(lifestyleIllustrationId('book_programming') === 'book_plate', 'books share one illustration id');
assert(lifestyleIllustrationId('computer_rig') === 'computer_rig', 'the rig has its own illustration id');
assert(lifestyleIllustrationId('missing') === null, 'unknown items have no illustration');
assert(getPossessionListing('instrument_piano')?.price === 1600, 'the piano keeps the approved price');
assert(getPossessionListing('instrument_piano')?.replaces === 'instrument_keyboard', 'the piano replaces the keyboard');

const prisonCrime = {
  ...createEmptyCrimeState(),
  prison: {
    facilityName: 'State Prison',
    securityLevel: 'medium' as const,
    chargeTitle: 'Theft',
    yearsTotal: 2,
    yearsServed: 0,
    yearsRemaining: 2,
    behaviorScore: 70,
    paroleEligibleAtServed: 1,
    actionsTakenThisYear: 0,
    lastActionAge: null,
    lastProgressedAge: null,
  },
};
const jailedBuyer = buyPossession(character({ age: 20, cash: 5000 }), 'computer_home').character;
const incarceratedAdult = { ...jailedBuyer, crime: prisonCrime };
const blockedBuy = buyPossession(incarceratedAdult, 'book_short_stories');
assert(!blockedBuy.ok && blockedBuy.reason?.toLowerCase().includes('incarcerated'), 'buyPossession locked while incarcerated');
const blockedGame = playGame(incarceratedAdult);
assert(!blockedGame.ok && blockedGame.reason?.toLowerCase().includes('incarcerated'), 'playGame locked while incarcerated');
const under16Prisoner = character({ age: 15, cash: 5000, crime: prisonCrime });
const blockedUnder16 = buyPossession(under16Prisoner, 'book_short_stories');
assert(!blockedUnder16.ok && blockedUnder16.reason === 'You can shop for this from age 16.', 'under-16 age check still precedes prison lock');

// Expanded Lifestyle & Hobbies Tests

// 1. All 18 catalog items have valid illustration IDs
for (const listing of POSSESSION_CATALOG) {
  assert(lifestyleIllustrationId(listing.id) !== null, `illustration id exists for ${listing.id}`);
}

// 2. Three new hobby tracks: Cooking, Visual Arts, Writing (buy, practice perks, upgrade, sell, school carryover)
{
  const chefStart = buyPossession(character({ stats: { health: 70, happiness: 70, smarts: 50, looks: 60, karma: 55 } }), 'kitchen_skillet').character;
  const cooked1 = cookMeal(chefStart);
  assert(cooked1.ok, 'cookMeal succeeds with skillet');
  assert(cooked1.character.stats.health === 72 && cooked1.character.stats.happiness === 71, 'starter skillet gives +2 Health, +1 Happiness');
  assert(validHobbies(cooked1.character).find((h) => h.id === 'cooking')?.level === 1, 'cooking advances to level 1');

  const upgradedChef = replaceEquipment({ ...cooked1.character, cash: 3000 }, 'kitchen_chef_kit');
  assert(upgradedChef.ok, 'upgrade to Chef Kit succeeds');
  assert(validHobbies(upgradedChef.character).find((h) => h.id === 'cooking')?.level === 1, 'upgrading cookware keeps cooking level');
  const cooked2 = cookMeal({ ...upgradedChef.character, age: 17 });
  assert(cooked2.ok && cooked2.character.stats.health === 75 && cooked2.character.stats.happiness === 73, 'Chef Kit gives +3 Health, +2 Happiness');

  const soldKit = sellDurable(cooked2.character, validPossessions(cooked2.character)[0]!.id);
  assert(soldKit.ok && cookMeal({ ...soldKit.character, age: 18 }).ok === false, 'selling cookware removes cooking access');
}

{
  const artistSchool = character({ stats: { health: 80, happiness: 70, smarts: 50, looks: 60, karma: 55 } });
  artistSchool.education.disciplines.visual_arts.totalYears = 2;
  const artist = buyPossession(artistSchool, 'art_sketchpad').character;
  const sketched = createArt(artist);
  assert(sketched.ok && sketched.character.stats.happiness === 72, 'sketchpad gives +2 Happiness');
  assert(sketched.character.timeline.at(-1)?.message.includes('school art class'), 'visual_arts discipline colors level-0 art scene');
  assert(sketched.character.education.disciplines.visual_arts.totalYears === 2, 'school visual_arts record stays read-only');

  const upgradePainter = buyPossession(character({ stats: { health: 80, happiness: 70, smarts: 50, looks: 60, karma: 55 } }), 'art_studio_easel').character;
  const primed = {
    ...upgradePainter,
    lifestyle: {
      possessions: upgradePainter.lifestyle!.possessions,
      hobbies: [{ id: 'art' as const, level: 3, lastActionAge: null }],
    },
  };
  const painted = createArt(primed);
  assert(painted.ok && painted.character.stats.happiness === 73 && painted.character.stats.smarts === 51, 'Studio Easel at Lv 3+ gives +3 Happiness, +1 Smarts');
}

{
  const writerSchool = character({ stats: { health: 80, happiness: 70, smarts: 50, looks: 60, karma: 55 } });
  writerSchool.education.disciplines.journalism.totalYears = 3;
  const writer = buyPossession(writerSchool, 'writing_notebook').character;
  const drafted = writePiece(writer);
  assert(drafted.ok && drafted.character.stats.smarts === 51 && drafted.character.stats.happiness === 71, 'notebook gives +1 Smarts, +1 Happiness');
  assert(drafted.character.timeline.at(-1)?.message.includes('school journalism'), 'journalism discipline colors level-0 writing scene');

  const typewriterWriter = buyPossession(character({ stats: { health: 80, happiness: 70, smarts: 50, looks: 60, karma: 55 } }), 'writing_typewriter').character;
  const typed = writePiece(typewriterWriter);
  assert(typed.ok && typed.character.stats.smarts === 52 && typed.character.stats.happiness === 71, 'typewriter gives +2 Smarts, +1 Happiness');

  const roboticsGamer = character({ stats: { health: 80, happiness: 70, smarts: 50, looks: 60, karma: 55 } });
  roboticsGamer.education.disciplines.robotics.totalYears = 1;
  const gamed = playGame(buyPossession(roboticsGamer, 'computer_home').character);
  assert(gamed.character.timeline.at(-1)?.message.includes('school robotics'), 'robotics discipline colors level-0 gaming scene');
}

// 3. Five new books (secondary stat perks + freeing active shelf slot while preventing repurchase)
{
  const shelfWith8Finished = {
    ...character({ cash: 5000, stats: { health: 70, happiness: 65, smarts: 50, looks: 60, karma: 50 } }),
    lifestyle: {
      possessions: Array.from({ length: 8 }, (_, i) => ({
        ...bookCopy(`done-${i}`),
        catalogId: i === 0 ? 'book_short_stories' : `book_${i}`,
        status: 'read' as const,
      })),
      hobbies: [],
    },
  };
  const boughtPastReadBooks = buyPossession(shelfWith8Finished, 'book_stoic_walk');
  assert(boughtPastReadBooks.ok, 'finished books do not block active shelf slots');
  const stoicId = validPossessions(boughtPastReadBooks.character).find((p) => p.catalogId === 'book_stoic_walk')!.id;
  const readStoic = readBook(boughtPastReadBooks.character, stoicId);
  assert(readStoic.ok, 'reading Stoic Walk succeeds');
  assert(readStoic.character.stats.smarts === 51 && readStoic.character.stats.happiness === 67 && readStoic.character.stats.karma === 52, 'Stoic Walk adds +1 Smarts (first book), +2 Happiness, +2 Karma');
  const duplicateBuy = buyPossession(readStoic.character, 'book_stoic_walk');
  assert(!duplicateBuy.ok, 'finished book in Reading Log still cannot be repurchased');
}

// 4. Studied Craft (paired books grant +1 hobby level preserving lastActionAge + +20% showcase bonus)
{
  const cookBase = buyPossession(character({ age: 20, cash: 5000, stats: { health: 75, happiness: 70, smarts: 50, looks: 60, karma: 50 } }), 'book_home_cooking').character;
  const bookId = validPossessions(cookBase)[0]!.id;
  const readCookBook = readBook(cookBase, bookId);
  assert(readCookBook.ok, 'reading Salt, Heat & Weeknights succeeds');
  assert(readCookBook.character.stats.health === 77 && readCookBook.character.stats.smarts === 51, 'paired cooking book grants +2 Health and +1 Smarts');
  assert(hasStudiedCraft(readCookBook.character, 'cooking'), 'hasStudiedCraft becomes true after reading paired book');
  const cookRecord = validHobbies(readCookBook.character).find((h) => h.id === 'cooking');
  assert(cookRecord?.level === 1 && cookRecord.lastActionAge === null, 'reading paired book gives +1 hobby level without spending yearly practice cooldown');

  const boughtSkillet = buyPossession(readCookBook.character, 'kitchen_skillet').character;
  const practicedAfterBook = cookMeal(boughtSkillet);
  assert(practicedAfterBook.ok && validHobbies(practicedAfterBook.character).find((h) => h.id === 'cooking')?.level === 2, 'player can still practice the same year after reading paired book');
}

// 5. High-Smarts Breakthrough (Smarts >= 75 + deterministic rng)
{
  const smartArtist = buyPossession(character({ stats: { health: 80, happiness: 70, smarts: 75, looks: 60, karma: 55 } }), 'art_sketchpad').character;
  const breakthrough = createArt(smartArtist, () => 0.1);
  assert(breakthrough.ok && validHobbies(breakthrough.character).find((h) => h.id === 'art')?.level === 2, 'Smarts >= 75 with rng < 0.35 advances +2 levels');
  assert(breakthrough.character.stats.happiness === 73, 'Breakthrough adds +1 extra Happiness (+2 base + 1)');
  assert(breakthrough.character.timeline.at(-1)?.message.includes('Breakthrough session!'), 'Breakthrough notes +2 progress on timeline');

  const noLuckyRoll = createArt(smartArtist, () => 0.9);
  assert(validHobbies(noLuckyRoll.character).find((h) => h.id === 'art')?.level === 1 && noLuckyRoll.character.stats.happiness === 72, 'Smarts >= 75 with rng >= 0.35 advances normal +1 level');

  const normalSmarts = buyPossession(character({ stats: { health: 80, happiness: 70, smarts: 74, looks: 60, karma: 55 } }), 'art_sketchpad').character;
  const noBreakthrough = createArt(normalSmarts, () => 0.0);
  assert(validHobbies(noBreakthrough.character).find((h) => h.id === 'art')?.level === 1, 'Smarts < 75 never triggers a Breakthrough');
}

// 6. Compounding Reputation Showcases & Mastery Payouts
{
  const lv2 = buyPossession(character({ age: 20, cash: 2000 }), 'writing_notebook').character;
  const lv2Host = {
    ...lv2,
    lifestyle: {
      possessions: lv2.lifestyle!.possessions,
      hobbies: [{ id: 'writing' as const, level: 2, lastActionAge: null }],
    },
  };
  assert(!performHobbyShowcase(lv2Host, 'writing').ok, 'Showcase rejects below Level 3');

  // Starter Lv 3 Newcomer ($120), then Studied Craft ($120 * 1.15 * 1.2 = $166)
  const lv3 = {
    ...lv2,
    lifestyle: {
      possessions: lv2.lifestyle!.possessions,
      hobbies: [{ id: 'writing' as const, level: 3, lastActionAge: null }],
    },
  };
  const show1 = performHobbyShowcase(lv3, 'writing');
  assert(show1.ok, 'Showcase succeeds at Level 3');
  assert(show1.character.cash === lv3.cash + 120, 'Starter Lv 3 Newcomer pays $120');
  assert(show1.character.netWorth === calculatePlayerNetWorth(show1.character), 'Showcase stamps updated net worth');
  assert(!(show1.character.timeline.at(-1)?.title?.startsWith('Sold ')), 'Showcase title avoids Sold prefix');
  assert(!performHobbyShowcase(show1.character, 'writing').ok, 'Second showcase in same year is rejected');

  // Practice cooldown stays independent of Showcase cooldown
  const writeSameYear = writePiece(show1.character);
  assert(writeSameYear.ok && validHobbies(writeSameYear.character)[0]?.showcaseCount === 1, 'Practicing in same year works and preserves showcaseCount');

  // Incarceration blocks showcase
  assert(!performHobbyShowcase({ ...lv3, crime: prisonCrime }, 'writing').ok, 'Showcase locked while incarcerated');

  // Reputation ladder & 2.0x cap + Studied Craft on Lv 5 Upgrade ($750 * 2.0 * 1.2 = $1800)
  assert(getShowcaseReputation(0).tier === 'newcomer' && getShowcaseReputation(0).multiplier === 1, '0 showcases -> Newcomer 1.0x');
  assert(getShowcaseReputation(1).tier === 'rising' && getShowcaseReputation(2).multiplier === 1.3, '2 showcases -> Rising 1.3x');
  assert(getShowcaseReputation(4).tier === 'regular' && getShowcaseReputation(4).multiplier === 1.6, '4 showcases -> Regular 1.6x');
  assert(getShowcaseReputation(10).tier === 'sought_after' && getShowcaseReputation(10).multiplier === 2, '10 showcases caps at Sought-After 2.0x');

  let maestro = buyPossession(character({ age: 30, cash: 5000 }), 'instrument_piano').character;
  maestro = buyPossession(maestro, 'book_music_life').character;
  const musicBookId = validPossessions(maestro).find((p) => p.catalogId === 'book_music_life')!.id;
  maestro = readBook(maestro, musicBookId).character;
  maestro = {
    ...maestro,
    lifestyle: {
      possessions: maestro.lifestyle!.possessions,
      hobbies: [{ id: 'music' as const, level: 5, lastActionAge: 29, lastShowcaseAge: 29, showcaseCount: 8 }],
    },
  };
  const elig = getShowcaseEligibility(maestro, 'music');
  assert(elig.eligible && elig.payout === 1800 && elig.isMasteryShowcase, 'Lv 5 Upgrade + Sought-After 2.0x + Studied Craft 1.2x pays $1,800');
  const peakShow = performHobbyShowcase(maestro, 'music');
  assert(peakShow.ok && peakShow.character.cash === maestro.cash + 1800, 'Mastery showcase pays $1,800 cash');
  assert(peakShow.character.stats.happiness === maestro.stats.happiness + 3, 'Mastery showcase grants +3 Happiness');
  assert(isValidHobby(validHobbies(peakShow.character)[0]), 'Updated HobbyRecord with showcase fields remains valid');

  // Upgrade replacement preserves showcaseCount and lastShowcaseAge
  const withSkillet = {
    ...buyPossession(character({ age: 25, cash: 5000 }), 'kitchen_skillet').character,
    lifestyle: {
      possessions: buyPossession(character({ age: 25, cash: 5000 }), 'kitchen_skillet').character.lifestyle!.possessions,
      hobbies: [{ id: 'cooking' as const, level: 4, lastActionAge: 24, lastShowcaseAge: 24, showcaseCount: 3 }],
    },
  };
  const upgraded = replaceEquipment(withSkillet, 'kitchen_chef_kit');
  const kept = validHobbies(upgraded.character).find((h) => h.id === 'cooking');
  assert(kept?.level === 4 && kept.showcaseCount === 3 && kept.lastShowcaseAge === 24, 'Upgrading gear preserves hobby level, showcaseCount, and lastShowcaseAge');
}

// 7. Career Starting Performance Synergy (Lv 4+ matching hobby -> +4 bonus)
{
  const lv3Tech = {
    ...character(),
    lifestyle: { possessions: [], hobbies: [{ id: 'gaming' as const, level: 3, lastActionAge: null }] },
  };
  assert(getLifestyleCareerPerformanceBonus(lv3Tech, 'technology') === 0, 'Level 3 gaming grants 0 career bonus');

  const lv4Tech = {
    ...character(),
    lifestyle: { possessions: [], hobbies: [{ id: 'gaming' as const, level: 4, lastActionAge: null }] },
  };
  assert(getLifestyleCareerPerformanceBonus(lv4Tech, 'technology') === 4, 'Level 4 gaming grants +4 Technology career bonus');
  assert(getLifestyleCareerPerformanceBonus(lv4Tech, 'medicine_healthcare') === 0, 'Level 4 gaming grants 0 to unrelated Medicine field');

  const lv4Chef = {
    ...character(),
    lifestyle: { possessions: [], hobbies: [{ id: 'cooking' as const, level: 4, lastActionAge: null }] },
  };
  assert(getLifestyleCareerPerformanceBonus(lv4Chef, 'hospitality_retail') === 4, 'Level 4 cooking grants +4 Hospitality career bonus');

  const lv5Writer = {
    ...character(),
    lifestyle: { possessions: [], hobbies: [{ id: 'writing' as const, level: 5, lastActionAge: null }] },
  };
  assert(getLifestyleCareerPerformanceBonus(lv5Writer, 'arts_media') === 4, 'Level 5 writing grants +4 Arts/Media career bonus');
}

console.log('lifestyleService tests passed');
