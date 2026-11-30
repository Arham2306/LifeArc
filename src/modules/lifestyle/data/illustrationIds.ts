export const LIFESTYLE_ILLUSTRATION_IDS = [
  'book_plate',
  'computer_home',
  'computer_rig',
  'instrument_keyboard',
  'instrument_piano',
  'kitchen_skillet',
  'kitchen_chef_kit',
  'art_sketchpad',
  'art_studio_easel',
  'writing_notebook',
  'writing_typewriter',
] as const;

export type LifestyleIllustrationId = (typeof LIFESTYLE_ILLUSTRATION_IDS)[number];

const ILLUSTRATION_BY_CATALOG: Record<string, LifestyleIllustrationId> = {
  book_short_stories: 'book_plate',
  book_programming: 'book_plate',
  book_music_life: 'book_plate',
  book_home_cooking: 'book_plate',
  book_light_shadow: 'book_plate',
  book_clear_sentences: 'book_plate',
  book_quiet_compounding: 'book_plate',
  book_stoic_walk: 'book_plate',
  computer_home: 'computer_home',
  computer_rig: 'computer_rig',
  instrument_keyboard: 'instrument_keyboard',
  instrument_piano: 'instrument_piano',
  kitchen_skillet: 'kitchen_skillet',
  kitchen_chef_kit: 'kitchen_chef_kit',
  art_sketchpad: 'art_sketchpad',
  art_studio_easel: 'art_studio_easel',
  writing_notebook: 'writing_notebook',
  writing_typewriter: 'writing_typewriter',
};

export function lifestyleIllustrationId(catalogId: string): LifestyleIllustrationId | null {
  return ILLUSTRATION_BY_CATALOG[catalogId] ?? null;
}
