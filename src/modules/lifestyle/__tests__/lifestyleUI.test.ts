import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MenuScreen } from '../../../components/layout/MenuScreen';
import type { CharacterProfile } from '../../../types/game';
import { createInitialCareerState } from '../../career/services/careerService';
import { createInitialEducation } from '../../education/services/educationService';
import { LIFESTYLE_ILLUSTRATION_IDS, lifestyleIllustrationId } from '../data/illustrationIds';
import { POSSESSION_CATALOG, getPossessionListing } from '../data/possessionCatalog';
import { LifestyleDetailModal } from '../components/LifestyleDetailModal';
import {
  buyPossession,
  formatStatEffectBadges,
  getHobbyPracticeEffects,
  getShowcaseEligibility,
  readBook,
  validPossessions,
} from '../services/lifestyleService';

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function makeCharacter(overrides: Partial<CharacterProfile> = {}): CharacterProfile {
  return {
    id: 'char_lifestyle_ui',
    firstName: 'Mina',
    lastName: 'Cole',
    gender: 'female',
    age: 22,
    birthYear: 2000,
    city: 'Austin',
    country: 'United States',
    isAlive: true,
    stats: { health: 80, happiness: 70, smarts: 82, looks: 60, karma: 55 },
    cash: 5000,
    bankBalance: 1000,
    netWorth: 6000,
    occupation: 'Unemployed',
    parents: {
      father: {
        id: 'dad',
        role: 'father',
        firstName: 'Owen',
        lastName: 'Cole',
        age: 50,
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
        age: 48,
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

// 1. All 18 catalog items across all 6 Marketplace categories map to known illustration IDs
{
  const groups = new Set(POSSESSION_CATALOG.map((item) => item.group));
  for (const expectedGroup of ['reading', 'electronics', 'music', 'kitchen', 'creative', 'writing'] as const) {
    assert(groups.has(expectedGroup), `Catalog must contain category ${expectedGroup}`);
  }
  assert(LIFESTYLE_ILLUSTRATION_IDS.length === 11, 'Expected 11 lifestyle illustration IDs');
  for (const listing of POSSESSION_CATALOG) {
    assert(
      lifestyleIllustrationId(listing.id) !== null,
      `Every catalog listing (${listing.id}) must resolve a known illustration ID`,
    );
  }
  assert(lifestyleIllustrationId('not_real') === null, 'Unknown catalog ID resolves to null');

  const statBadges = formatStatEffectBadges({ health: 3, happiness: 2, smarts: 1, karma: 2 });
  assert(
    statBadges.join(', ') === '+3 Health, +2 Happiness, +1 Smarts, +2 Karma',
    'formatStatEffectBadges formats stat deltas cleanly',
  );
}

// 2. MenuScreen shows updated Shopping & Lifestyle subtitle when unlocked
{
  const menuHtml = renderToStaticMarkup(
    React.createElement(MenuScreen, {
      character: makeCharacter({ age: 20 }),
      onOpenRelationships: () => {},
      onOpenLifestyle: () => {},
    }),
  );
  assert(
    menuHtml.includes('Books, hobbies, creative gear &amp; side gigs'),
    'MenuScreen renders updated Shopping & Lifestyle subtitle',
  );
}

// 3. Owned Level 4 hobby detail modal renders Showcase button, payout breakdown, Studied Craft, and Reputation
{
  let host = buyPossession(makeCharacter(), 'book_home_cooking').character;
  const bookId = validPossessions(host)[0]!.id;
  host = readBook(host, bookId).character;
  host = buyPossession(host, 'kitchen_chef_kit').character;
  host = {
    ...host,
    lifestyle: {
      possessions: host.lifestyle!.possessions,
      hobbies: [{ id: 'cooking', level: 4, lastActionAge: null, showcaseCount: 2, lastShowcaseAge: null }],
      readingGainAge: host.lifestyle!.readingGainAge,
    },
  };

  const listing = getPossessionListing('kitchen_chef_kit')!;
  const owned = validPossessions(host).find((item) => item.catalogId === 'kitchen_chef_kit')!;
  const showcaseInfo = getShowcaseEligibility(host, 'cooking');
  const modalHtml = renderToStaticMarkup(
    React.createElement(LifestyleDetailModal, {
      listing,
      owned,
      imageSrc: null,
      cash: host.cash,
      starter: null,
      hobby: { id: 'cooking', level: 4, lastActionAge: null, showcaseCount: 2, lastShowcaseAge: null },
      practiceEffects: getHobbyPracticeEffects('cooking', 'upgrade', 4),
      showcaseInfo,
      studiedCraft: true,
      canBreakthrough: false,
      error: null,
      scene: null,
      actionsDisabled: false,
      confirmingSale: false,
      usedThisYear: false,
      alreadyOwned: true,
      mode: 'activity',
      onClose: () => {},
      onBuy: () => {},
      onReplace: () => {},
      onStartSale: () => {},
      onCancelSale: () => {},
      onConfirmSale: () => {},
      onRead: () => {},
      onPracticeHobby: () => {},
      onShowcase: () => {},
    }),
  );
  assert(modalHtml.includes('Host Supper Club (+$780)'), 'Modal shows showcase button with exact computed payout ($500 * 1.3 * 1.2)');
  assert(modalHtml.includes('Base $500'), 'Modal shows base payout breakdown');
  assert(modalHtml.includes('Studied Craft (+20%)'), 'Modal displays Studied Craft badge');
  assert(modalHtml.includes('Rising Name'), 'Modal displays Reputation tier badge');
  assert(modalHtml.includes('+3 Health / session'), 'Modal shows practice stat effect preview');
}

// 4. Paired book modal callout & Sharp Mind Breakthrough hint
{
  const bookListing = getPossessionListing('book_light_shadow')!;
  const bookModalHtml = renderToStaticMarkup(
    React.createElement(LifestyleDetailModal, {
      listing: bookListing,
      owned: null,
      imageSrc: null,
      cash: 1000,
      starter: null,
      hobby: null,
      practiceEffects: null,
      showcaseInfo: null,
      studiedCraft: false,
      canBreakthrough: false,
      error: null,
      scene: null,
      actionsDisabled: false,
      confirmingSale: false,
      usedThisYear: false,
      alreadyOwned: false,
      mode: 'listing',
      onClose: () => {},
      onBuy: () => {},
      onReplace: () => {},
      onStartSale: () => {},
      onCancelSale: () => {},
      onConfirmSale: () => {},
      onRead: () => {},
      onPracticeHobby: () => {},
      onShowcase: () => {},
    }),
  );
  assert(bookModalHtml.includes('Studied Craft: Visual Arts (+1 Lv, +20% Showcase)'), 'Paired book modal explains Studied Craft perk');
  assert(bookModalHtml.includes('+2 Happiness'), 'New book modal displays secondary stat badge');

  const artListing = getPossessionListing('art_sketchpad')!;
  const artHost = {
    ...buyPossession(makeCharacter(), 'art_sketchpad').character,
    lifestyle: {
      possessions: buyPossession(makeCharacter(), 'art_sketchpad').character.lifestyle!.possessions,
      hobbies: [{ id: 'art' as const, level: 1, lastActionAge: null }],
    },
  };
  const artModalHtml = renderToStaticMarkup(
    React.createElement(LifestyleDetailModal, {
      listing: artListing,
      owned: validPossessions(artHost)[0]!,
      imageSrc: null,
      cash: 1000,
      starter: null,
      hobby: { id: 'art', level: 1, lastActionAge: null },
      practiceEffects: getHobbyPracticeEffects('art', 'starter', 1),
      showcaseInfo: getShowcaseEligibility(artHost, 'art'),
      studiedCraft: false,
      canBreakthrough: true,
      error: null,
      scene: null,
      actionsDisabled: false,
      confirmingSale: false,
      usedThisYear: false,
      alreadyOwned: true,
      mode: 'activity',
      onClose: () => {},
      onBuy: () => {},
      onReplace: () => {},
      onStartSale: () => {},
      onCancelSale: () => {},
      onConfirmSale: () => {},
      onRead: () => {},
      onPracticeHobby: () => {},
      onShowcase: () => {},
    }),
  );
  assert(
    artModalHtml.includes('Sharp Mind Bonus'),
    'High-Smarts practice modal displays Breakthrough hint below Lv 4',
  );
  assert(
    artModalHtml.includes('Reach Visual Arts Level 3 to unlock showcases.'),
    'Level 1 modal explains when Showcase unlocks',
  );
}

console.log('lifestyleUI tests passed');
