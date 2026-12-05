/**
 * The "Core Strength" collection: curated interval workouts (timed core
 * circuits). Source of truth for the seed, which creates each workout once,
 * keyed on its write-once slug, and never rewrites it.
 *
 * Each entry of `intervals` is one work interval of `timeSeconds`, followed by
 * `restSeconds`, in order; a name may repeat (a second round). The same list
 * is what `PUT /api/workouts/:id/core-workout { standaloneWorkoutId }` copies
 * into a program session's core workout, so every name must be in
 * CORE_EXERCISES. Contract: docs/API_CONTRACT_CORE_STRENGTH.md.
 */

export interface CoreStrengthWorkout {
  /** slugify(name), write-once: keep it when renaming. */
  slug: string
  name: string
  description: string
  /** Display order within the collection; the category is always "Core". */
  order: number
  timeSeconds: number
  restSeconds: number
  /** Exercise names, one per work interval. */
  intervals: readonly string[]
}

/** The collection's details; its slug is CORE_STRENGTH_SLUG. */
export const CORE_STRENGTH = {
  name: 'Core Strength',
  description: 'Timed core circuits, 45 seconds on and 15 off. Run one on its own, or add it to the end of a workout as a finisher.',
  order: 2,
}

/** Every Core Strength workout shares one category. */
export const CORE_STRENGTH_CATEGORY = 'Core'

const FLOOR = ['Dead Bug', 'Bicycle Crunch', 'Plank', 'Bodyweight Reverse Crunch', 'Hollow Body Hold'] as const
const MIXED = ['Mountain Climber', 'Russian Twist', 'Side Plank', 'Flutter Kicks', 'Bird Dog'] as const

export const CORE_STRENGTH_WORKOUTS: readonly CoreStrengthWorkout[] = [
  {
    slug: '5-min-core-floor',
    name: '5-Min Core: Floor',
    description: 'Five floor moves, 45 seconds each. No equipment.',
    order: 1,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: FLOOR,
  },
  {
    slug: '5-min-core-planks',
    name: '5-Min Core: Planks',
    description: 'Five plank variations, 45 seconds each. No equipment.',
    order: 2,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: ['Plank', 'Side Plank', 'Plank Shoulder Taps', 'Bear Plank Hold', 'Mountain Climber'],
  },
  {
    slug: '6-min-core-classic',
    name: '6-Min Core: Classic',
    description: 'Six classic core moves, 45 seconds each. No equipment.',
    order: 3,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: ['Dead Bug', 'Russian Twist', 'Flutter Kicks', 'Plank', 'Heel Taps', 'Hollow Body Hold'],
  },
  {
    slug: '6-min-core-burner',
    name: '6-Min Core: Burner',
    description: 'Six harder core moves, 45 seconds each. No equipment.',
    order: 4,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: ['Bodyweight V-Up', 'Bicycle Crunch', 'Side Plank', 'Lying Leg Raise', 'Plank Shoulder Taps', 'Superman Hold'],
  },
  {
    slug: '10-min-core-floor-x2',
    name: '10-Min Core: Floor x2',
    description: 'The five floor moves, twice through. No equipment.',
    order: 5,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: [...FLOOR, ...FLOOR],
  },
  {
    slug: '10-min-core-mixed-x2',
    name: '10-Min Core: Mixed x2',
    description: 'Five mixed core moves, twice through. No equipment.',
    order: 6,
    timeSeconds: 45,
    restSeconds: 15,
    intervals: [...MIXED, ...MIXED],
  },
]
