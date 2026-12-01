import type { LifeEventTemplate } from '../types';

/**
 * Interactive High-Stress & Burnout life events unlocked only when Stress crosses
 * sustained thresholds (`minStress >= 65`), offering high-stakes relief-vs-ambition trade-offs.
 */
export const STRESS_EVENTS: LifeEventTemplate[] = [
  {
    id: 'stress_sleepless_spiral',
    title: '3 AM Sleepless Spiral',
    icon: '🌙',
    category: 'health',
    minAge: 16,
    maxAge: 85,
    minStress: 65,
    weight: 1.5,
    repeatable: true,
    prisonCompatible: false,
    description:
      'It is 3:14 AM and your mind is racing through unfinished tasks, overdue worries, and worst-case scenarios while your alarm looms hours away.',
    choices: [
      {
        id: 'meditate_and_journal',
        label: 'Put the phone away, journal your thoughts, and practice slow breathing',
        icon: '🧘',
        outcomes: [
          {
            message:
              'You unloaded the mental clutter onto paper and finally drifted into two hours of real sleep.',
            effects: { stress: -10, happiness: 3, health: 1 },
          },
        ],
      },
      {
        id: 'midnight_doomscroll',
        label: 'Stay awake drinking coffee and clearing next week’s inbox',
        icon: '☕',
        outcomes: [
          {
            message:
              'You got a head start on the backlog, though your eyes burned and your nerves stayed frayed all day.',
            effects: { smarts: 1, stress: 4, health: -3, happiness: -2 },
          },
        ],
      },
      {
        id: 'call_late_night_friend',
        label: 'Call someone you trust just to hear a calm voice',
        icon: '📞',
        outcomes: [
          {
            message:
              'Talking through what was weighing on you took the edge off the spiral before sunrise.',
            effects: { stress: -6, happiness: 4 },
          },
        ],
      },
    ],
  },
  {
    id: 'stress_doctors_burnout_warning',
    title: "Doctor's Burnout Warning",
    icon: '🩺',
    category: 'health',
    minAge: 18,
    maxAge: 85,
    minStress: 70,
    weight: 1.6,
    repeatable: true,
    prisonCompatible: false,
    description:
      'During a routine checkup, your doctor points at your elevated blood pressure and exhaustion markers: "If you keep running at this pace without relief, your body is going to force a stop."',
    choices: [
      {
        id: 'book_therapy_and_rest',
        label: 'Commit to counseling and cut back late nights ($150)',
        icon: '💚',
        minCash: 150,
        outcomes: [
          {
            message:
              'You booked a recovery plan and immediately canceled three non-essential commitments.',
            effects: { cash: -150, stress: -16, health: 4, happiness: 4 },
          },
        ],
      },
      {
        id: 'slow_daily_pace',
        label: 'Promise yourself daily evening walks and strict bedtime boundaries',
        icon: '🚶',
        outcomes: [
          {
            message:
              'Stepping away from screens every evening helped your blood pressure settle slightly.',
            effects: { stress: -8, health: 2, happiness: 2 },
          },
        ],
      },
      {
        id: 'brush_off_warning',
        label: 'Dismiss the warning — you have too much momentum to slow down',
        icon: '💼',
        outcomes: [
          {
            message:
              'You ignored the chart and charged back into your schedule, carrying the tension straight into your shoulders.',
            effects: { stress: 6, health: -4, happiness: -3 },
          },
        ],
      },
    ],
  },
  {
    id: 'stress_mental_health_day',
    title: 'Mandatory Mental Health Day',
    icon: '🌿',
    category: 'career',
    minAge: 18,
    maxAge: 75,
    minStress: 65,
    requiresEmployed: true,
    weight: 1.5,
    repeatable: true,
    prisonCompatible: false,
    description:
      'A manager notices dark circles under your eyes before morning standup and quietly pulls you aside: "Take a paid recharge day if you need it—no questions asked."',
    choices: [
      {
        id: 'unplug_completely',
        label: 'Accept the day off, turn off notifications, and rest offline',
        icon: '🛋️',
        outcomes: [
          {
            message:
              'A quiet day with zero alerts reset your focus and kept you from snapping at coworkers.',
            effects: { stress: -12, happiness: 6, health: 2, jobPerformance: -2 },
          },
        ],
      },
      {
        id: 'half_day_compromise',
        label: 'Finish only your critical handoffs by noon, then leave early',
        icon: '🌤️',
        outcomes: [
          {
            message:
              'You wrapped up the urgent items responsibly and still salvaged an afternoon outdoors.',
            effects: { stress: -7, happiness: 3, jobPerformance: 1 },
          },
        ],
      },
      {
        id: 'decline_and_overwork',
        label: 'Refuse the day off and volunteer to cover another teammate’s tasks',
        icon: '📈',
        outcomes: [
          {
            message:
              'Leadership noted your hustle on the spreadsheet, while exhaustion hollowed out the rest of your week.',
            effects: { jobPerformance: 5, stress: 7, health: -3, happiness: -5 },
          },
        ],
      },
    ],
  },
  {
    id: 'stress_executive_breaking_point',
    title: 'Executive Breaking Point',
    icon: '📊',
    category: 'business',
    minAge: 20,
    maxAge: 80,
    minStress: 80,
    requiresBusiness: true,
    weight: 1.8,
    repeatable: true,
    prisonCompatible: false,
    description:
      'Back-to-back vendor escalations and sleepless board prep push you to the brink of burnout right before a quarterly operations review.',
    choices: [
      {
        id: 'delegate_to_leads',
        label: 'Hand daily firefighting over to department leads and take a short retreat ($400)',
        icon: '🤝',
        minCash: 400,
        outcomes: [
          {
            message:
              'Stepping back gave your leads room to own decisions and lifted massive weight off your shoulders.',
            effects: { cash: -400, stress: -15, happiness: 5, health: 2 },
          },
        ],
      },
      {
        id: 'cancel_noncritical_meetings',
        label: 'Cancel every non-essential meeting for the next two weeks',
        icon: '🗓️',
        outcomes: [
          {
            message:
              'Clearing your calendar created enough breathing room to think strategically again.',
            effects: { stress: -9, happiness: 3, smarts: 1 },
          },
        ],
      },
      {
        id: 'micromanage_everything',
        label: 'Double down and personally review every invoice until midnight',
        icon: '🔥',
        outcomes: [
          {
            message:
              'You caught two small errors at the cost of a splitting migraine and near-total exhaustion.',
            effects: { stress: 8, health: -5, happiness: -6 },
          },
        ],
      },
    ],
  },
  {
    id: 'stress_overdue_panic',
    title: 'Overdue Panic',
    icon: '📬',
    category: 'money',
    minAge: 18,
    maxAge: 85,
    minStress: 75,
    weight: 1.5,
    repeatable: true,
    prisonCompatible: false,
    description:
      'A stack of unopened bills, appointment reminders, and financial paperwork on the kitchen table suddenly feels impossible to look at—your chest tightens just walking past it.',
    choices: [
      {
        id: 'tackle_one_by_one',
        label: 'Set a 30-minute timer, sort the stack calmly, and pay down urgent fees ($200)',
        icon: '🗂️',
        minCash: 200,
        outcomes: [
          {
            message:
              'Facing the pile in small pieces turned dread into relief once everything was sorted and scheduled.',
            effects: { cash: -200, stress: -12, happiness: 5, smarts: 1 },
          },
        ],
      },
      {
        id: 'ask_trusted_advice',
        label: 'Sit down with a grounded friend to organize a step-by-step checklist',
        icon: '📝',
        outcomes: [
          {
            message:
              'Turning vague dread into a three-step checklist immediately calmed your nerves.',
            effects: { stress: -7, happiness: 3, smarts: 1 },
          },
        ],
      },
      {
        id: 'shove_into_drawer',
        label: 'Shove the entire stack into a drawer and pretend it does not exist',
        icon: '🙈',
        outcomes: [
          {
            message:
              'Out of sight did not mean out of mind—the worry followed you straight through the rest of the month.',
            effects: { stress: 7, happiness: -5 },
          },
        ],
      },
    ],
  },
];
