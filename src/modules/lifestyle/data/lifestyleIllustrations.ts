import bookPlate from '../illustrations/book_plate.webp';
import computerHome from '../illustrations/computer_home.webp';
import computerRig from '../illustrations/computer_rig.webp';
import keyboard from '../illustrations/instrument_keyboard.webp';
import piano from '../illustrations/instrument_piano.webp';
import kitchenSkillet from '../illustrations/kitchen_skillet.svg';
import kitchenChefKit from '../illustrations/kitchen_chef_kit.webp';
import artSketchpad from '../illustrations/art_sketchpad.webp';
import artStudioEasel from '../illustrations/art_studio_easel.webp';
import writingNotebook from '../illustrations/writing_notebook.svg';
import writingTypewriter from '../illustrations/writing_typewriter.svg';
import { lifestyleIllustrationId, type LifestyleIllustrationId } from './illustrationIds';

const ILLUSTRATIONS: Record<LifestyleIllustrationId, string> = {
  book_plate: bookPlate,
  computer_home: computerHome,
  computer_rig: computerRig,
  instrument_keyboard: keyboard,
  instrument_piano: piano,
  kitchen_skillet: kitchenSkillet,
  kitchen_chef_kit: kitchenChefKit,
  art_sketchpad: artSketchpad,
  art_studio_easel: artStudioEasel,
  writing_notebook: writingNotebook,
  writing_typewriter: writingTypewriter,
};

export function lifestyleIllustration(catalogId: string): string | null {
  const id = lifestyleIllustrationId(catalogId);
  if (!id) return null;
  return ILLUSTRATIONS[id] ?? null;
}
