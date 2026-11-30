import type { EquipmentTier, HobbyId, ShowcaseReputationTier } from '../types';

export interface ActivityOutcome {
  title: string;
  message: string;
}

type Band = 'first' | 'learning' | 'advanced' | 'mastered';

function bandFor(level: number): Band {
  if (level <= 0) return 'first';
  if (level <= 2) return 'learning';
  if (level <= 4) return 'advanced';
  return 'mastered';
}

const GAMING: Record<Band, Record<string, ActivityOutcome>> = {
  first: {
    computer_home: {
      title: 'First saved game',
      message: 'You finish one short game on the home computer and save with the manual still open.',
    },
    computer_rig: {
      title: 'First night on the rig',
      message: 'The gaming rig hums while you finish one short game and save with the manual still open.',
    },
  },
  learning: {
    computer_home: {
      title: 'A little further',
      message: 'You get a little further on the home computer, then write down where you stopped.',
    },
    computer_rig: {
      title: 'A little further',
      message: 'You get a little further on the gaming rig, then write down where you stopped.',
    },
  },
  advanced: {
    computer_home: {
      title: 'Outgrown',
      message: 'You hit a game the home computer cannot run and stop for the night.',
    },
    computer_rig: {
      title: 'A clear time',
      message: 'You clear the game the old machine could not run and write down a clear time.',
    },
  },
  mastered: {
    computer_home: {
      title: 'Every corner',
      message: 'You know every corner of what this home computer can still play.',
    },
    computer_rig: {
      title: 'From memory',
      message: 'You play a full match from memory and the gaming rig keeps up.',
    },
  },
};

const MUSIC: Record<Band, Record<string, ActivityOutcome>> = {
  first: {
    instrument_keyboard: {
      title: 'First tune',
      message: 'You pick out a simple tune on the practice keyboard.',
    },
    instrument_piano: {
      title: 'First tune',
      message: 'You try a simple tune on the upright piano.',
    },
  },
  learning: {
    instrument_keyboard: {
      title: 'Scales',
      message: 'You stay with the scales until the practice keyboard feels familiar.',
    },
    instrument_piano: {
      title: 'Scales',
      message: 'You stay with the scales until the upright piano feels familiar.',
    },
  },
  advanced: {
    instrument_keyboard: {
      title: 'Out of voice',
      message: 'The piece needs a real piano. The practice keyboard runs out of voice.',
    },
    instrument_piano: {
      title: 'The middle of the piece',
      message: 'You play the middle of a real piece on the upright piano and keep your place.',
    },
  },
  mastered: {
    instrument_keyboard: {
      title: 'Everything it can hold',
      message: 'You play everything the practice keyboard can hold, cleanly.',
    },
    instrument_piano: {
      title: 'From memory',
      message: 'You play a full piece from memory on the upright piano.',
    },
  },
};

const COOKING: Record<Band, Record<string, ActivityOutcome>> = {
  first: {
    kitchen_skillet: {
      title: 'First pan supper',
      message: 'You season the cast-iron skillet, sear garlic and greens, and plate a real dinner.',
    },
    kitchen_chef_kit: {
      title: 'First test dinner',
      message: 'You lay out the copper pans and cook your first balanced dinner with calm pacing.',
    },
  },
  learning: {
    kitchen_skillet: {
      title: 'Steady heat',
      message: 'You stop rushing the skillet and start tasting each sauce before it hits the plate.',
    },
    kitchen_chef_kit: {
      title: 'Knife rhythm',
      message: 'Prep moves faster now as your knife work and timing settle into a clean kitchen rhythm.',
    },
  },
  advanced: {
    kitchen_skillet: {
      title: 'One pan limit',
      message: 'The multi-course menu crowds the single skillet, though every bite still lands warmly.',
    },
    kitchen_chef_kit: {
      title: 'Layered flavors',
      message: 'You simmer a rich stock in the Dutch oven while finishing pan reductions to order.',
    },
  },
  mastered: {
    kitchen_skillet: {
      title: 'House staples',
      message: 'You cook half a dozen dependable meals from memory on that seasoned cast iron.',
    },
    kitchen_chef_kit: {
      title: 'Effortless service',
      message: 'From roast timing to final plating, the whole kitchen moves without a wasted motion.',
    },
  },
};

const ART: Record<Band, Record<string, ActivityOutcome>> = {
  first: {
    art_sketchpad: {
      title: 'First charcoal study',
      message: 'You block in a quiet room corner with charcoal sticks and learn where shadows gather.',
    },
    art_studio_easel: {
      title: 'First primed canvas',
      message: 'You mix earth tones on the wooden palette and lay down your first unhurried brushstrokes.',
    },
  },
  learning: {
    art_sketchpad: {
      title: 'Cleaner lines',
      message: 'Your hand loosens on the sketchpad as proportions start locking together faster.',
    },
    art_studio_easel: {
      title: 'Light and color',
      message: 'You layer warm highlights over cool underpainting and watch the canvas open up.',
    },
  },
  advanced: {
    art_sketchpad: {
      title: 'Beyond monochrome',
      message: 'Your study begs for color depth that dry charcoal on paper can only hint at.',
    },
    art_studio_easel: {
      title: 'Confident brushwork',
      message: 'You finish a large oil study in one afternoon with bold edges and quiet depth.',
    },
  },
  mastered: {
    art_sketchpad: {
      title: 'Honest ink and grain',
      message: 'A few clean strokes on textured paper capture mood better than an hour of erasing.',
    },
    art_studio_easel: {
      title: 'Studio voice',
      message: 'You step back from the easel knowing every highlight belongs exactly where it sits.',
    },
  },
};

const WRITING: Record<Band, Record<string, ActivityOutcome>> = {
  first: {
    writing_notebook: {
      title: 'First clean pages',
      message: 'You fill four pages in the field notebook before your coffee cools, keeping only crisp lines.',
    },
    writing_typewriter: {
      title: 'First typed draft',
      message: 'The typewriter bell rings across the desk as your first clean draft stacks beside it.',
    },
  },
  learning: {
    writing_notebook: {
      title: 'Finding a cadence',
      message: 'You strike weak openings in the notebook until the core point reads cleanly aloud.',
    },
    writing_typewriter: {
      title: 'Tight revisions',
      message: 'You retype two pages from scratch and cut every padded sentence in half.',
    },
  },
  advanced: {
    writing_notebook: {
      title: 'Outgrowing pocket margins',
      message: 'Your outline stretches beyond small stitched pages, hungry for a real desk draft.',
    },
    writing_typewriter: {
      title: 'Long-form flow',
      message: 'An entire long essay clicks together across crisp sheets without losing its thread.',
    },
  },
  mastered: {
    writing_notebook: {
      title: 'Distilled notes',
      message: 'Every walk leaves sharp observations ready to lift straight out of the pocket notebook.',
    },
    writing_typewriter: {
      title: 'Voice on the page',
      message: 'Your prose lands clear, rhythmic, and unmistakably yours on the very first pass.',
    },
  },
};

const SCHOOL_MUSIC: ActivityOutcome = {
  title: 'Still in your hands',
  message: 'You sit down and find the school pieces are still in your hands.',
};

const SCHOOL_ART: ActivityOutcome = {
  title: 'Familiar eye',
  message: 'You pick up the pencil and find the shading and perspective habits from school art class come straight back.',
};

const SCHOOL_WRITING: ActivityOutcome = {
  title: 'Sharp margins',
  message: 'The pages fill quickly — the drafting and editing instincts from school journalism never left.',
};

const SCHOOL_GAMING: ActivityOutcome = {
  title: 'Systems intuition',
  message: 'From your school robotics years, tuning settings and learning the underlying systems clicks right away.',
};

const TABLES: Record<HobbyId, Record<Band, Record<string, ActivityOutcome>>> = {
  gaming: GAMING,
  music: MUSIC,
  cooking: COOKING,
  art: ART,
  writing: WRITING,
};

const SCHOOL_CARRYOVER: Partial<Record<HobbyId, ActivityOutcome>> = {
  music: SCHOOL_MUSIC,
  art: SCHOOL_ART,
  writing: SCHOOL_WRITING,
  gaming: SCHOOL_GAMING,
};

export const HOBBY_SHOWCASE_META: Record<
  HobbyId,
  { actionLabel: string; description: string; baseTitle: string; masteryTitle: string }
> = {
  gaming: {
    actionLabel: 'Enter Local Tournament',
    description: 'Compete in weekend brackets for prize payouts and local standings.',
    baseTitle: 'Local Tournament Prize',
    masteryTitle: 'Regional Tournament Win',
  },
  music: {
    actionLabel: 'Play Weekend Café Set',
    description: 'Book an evening set at neighborhood venues and share ticket/tip earnings.',
    baseTitle: 'Weekend Café Gig',
    masteryTitle: 'Packed Neighborhood Recital',
  },
  cooking: {
    actionLabel: 'Host Supper Club',
    description: 'Invite paying neighborhood guests for a curated multi-course dinner.',
    baseTitle: 'Neighborhood Supper Club',
    masteryTitle: 'Booked-Out Tasting Dinner',
  },
  art: {
    actionLabel: 'Offer Commissioned Prints',
    description: 'Complete custom neighborhood portraits and signed limited-run prints.',
    baseTitle: 'Art Print Commission',
    masteryTitle: 'Featured Gallery Showing',
  },
  writing: {
    actionLabel: 'Publish Freelance Essay',
    description: 'Pitch and publish paid long-form pieces to independent magazines.',
    baseTitle: 'Published Freelance Essay',
    masteryTitle: 'Featured Indie Anthology',
  },
};

export function activityOutcome(input: {
  hobby: HobbyId;
  level: number;
  equipmentId: string;
  schoolMusicYears?: number;
  schoolDisciplineYears?: number;
}): ActivityOutcome {
  const schoolYears = input.schoolDisciplineYears ?? input.schoolMusicYears ?? 0;
  if (input.level <= 0 && schoolYears > 0) {
    const carryover = SCHOOL_CARRYOVER[input.hobby];
    if (carryover) return carryover;
  }
  const band = bandFor(input.level);
  const table = TABLES[input.hobby];
  const equipmentScene = table[band][input.equipmentId];
  if (equipmentScene) return equipmentScene;
  const fallback = Object.values(table[band])[0];
  return fallback ?? { title: 'A quiet hour', message: 'You spend the hour on the hobby and leave it there.' };
}

export function showcaseOutcome(input: {
  hobby: HobbyId;
  tier: EquipmentTier;
  level: number;
  reputationTier: ShowcaseReputationTier;
  payout: number;
  studiedCraft: boolean;
}): ActivityOutcome {
  const meta = HOBBY_SHOWCASE_META[input.hobby];
  const isMastery = input.tier === 'upgrade' && input.level >= 5;
  const repLine: Record<ShowcaseReputationTier, string> = {
    newcomer: 'Word starts traveling after an encouraging debut turnout.',
    rising: 'Familiar faces show up on purpose now, giving your name real momentum.',
    regular: 'Repeat regulars fill the room early, happy to pay more for your work.',
    sought_after: 'With a sought-after local reputation, spots go fast before the week even opens.',
  };
  const craftNote = input.studiedCraft ? ' Your studied craft polish shows in every detail.' : '';
  return {
    title: isMastery ? meta.masteryTitle : meta.baseTitle,
    message: `${repLine[input.reputationTier]}${craftNote} You take home $${input.payout.toLocaleString()}.`,
  };
}

export function bookOutcome(
  title: string,
  grantedSmarts: boolean,
  pairedHobbyLabel?: string,
): ActivityOutcome {
  const craftLine = pairedHobbyLabel
    ? ` Studied Craft unlocked for ${pairedHobbyLabel} (+1 hobby level and +20% showcase payouts).`
    : '';
  if (grantedSmarts) {
    return {
      title: `Finished ${title}`,
      message: `You finish ${title} and keep one clear idea from it.${craftLine}`,
    };
  }
  return {
    title: `Finished ${title}`,
    message: `You finish ${title}. You already learned something new this year, so the book stays a pleasure rather than a lesson.${craftLine}`,
  };
}
