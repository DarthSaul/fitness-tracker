// The custom workouts ("My Workouts") that scripts/dev/seed-workouts.ts gives
// the `me` fixture account. Pure data, in the POST /api/standalone-workouts
// body shape with exercises named rather than by id; the seed resolves names.
//
// Between them they cover what the list and builder have to render: a
// superset, a workout with no description, bodyweight sets (no weight), a
// timed set and a distance set (an effortTarget in place of reps).

export interface FixtureSet {
  reps?: number
  weight?: number
  effortTarget?: string
}

export interface FixtureGroup {
  type?: 'STANDARD' | 'SUPERSET'
  label?: string
  restSeconds?: number
  exercises: { name: string, sets: FixtureSet[] }[]
}

export interface FixtureWorkout {
  name: string
  description?: string
  groups: FixtureGroup[]
}

/** `count` identical sets. */
const sets = (count: number, set: FixtureSet): FixtureSet[] => Array.from({ length: count }, () => ({ ...set }))

/**
 * Oldest first: the seed staggers updatedAt in this order, and
 * GET /api/standalone-workouts/mine lists the most recently changed first.
 */
export const MY_WORKOUTS: FixtureWorkout[] = [
  {
    name: 'Push Day',
    description: 'Chest, shoulders and triceps.',
    groups: [
      { restSeconds: 150, exercises: [{ name: 'Bench Press', sets: sets(4, { reps: 6, weight: 165 }) }] },
      { restSeconds: 90, exercises: [{ name: 'DB Incline Press', sets: sets(3, { reps: 10, weight: 55 }) }] },
      {
        type: 'SUPERSET',
        label: 'Shoulders + Triceps',
        restSeconds: 60,
        exercises: [
          { name: 'DB Laterals', sets: sets(3, { reps: 15, weight: 20 }) },
          { name: 'Cable or Band Pushdowns', sets: sets(3, { reps: 12, weight: 50 }) },
        ],
      },
    ],
  },
  {
    name: 'Pull Day',
    description: 'Back and biceps.',
    groups: [
      { restSeconds: 120, exercises: [{ name: 'Pull Up', sets: sets(4, { reps: 8 }) }] },
      { restSeconds: 90, exercises: [{ name: 'DB 1-Arm Row', sets: sets(3, { reps: 10, weight: 70 }) }] },
      {
        type: 'SUPERSET',
        restSeconds: 60,
        exercises: [
          { name: 'Cable or Band Face Pulls', sets: sets(3, { reps: 15, weight: 30 }) },
          { name: 'DB Hammer Curls', sets: sets(3, { reps: 12, weight: 30 }) },
        ],
      },
    ],
  },
  {
    name: 'Leg Day',
    description: 'Squat-led lower body, with calves to finish.',
    groups: [
      { restSeconds: 180, exercises: [{ name: 'Front Squat', sets: [{ reps: 5, weight: 155 }, { reps: 5, weight: 165 }, { reps: 5, weight: 175 }] }] },
      { restSeconds: 120, exercises: [{ name: 'DB RDLs', sets: sets(3, { reps: 10, weight: 60 }) }] },
      { restSeconds: 90, exercises: [{ name: 'DB Walking Lunges', sets: sets(3, { reps: 12, weight: 35, effortTarget: '12 each leg' }) }] },
      { restSeconds: 45, exercises: [{ name: 'Calf Raises', sets: sets(3, { reps: 20 }) }] },
    ],
  },
  {
    name: 'Kettlebell Conditioning',
    description: 'One bell, swings and carries. About 25 minutes.',
    groups: [
      { restSeconds: 60, exercises: [{ name: 'KB Swings', sets: sets(5, { reps: 15, weight: 53 }) }] },
      {
        type: 'SUPERSET',
        restSeconds: 90,
        exercises: [
          { name: 'KB Goblet Squats', sets: sets(3, { reps: 10, weight: 53 }) },
          { name: 'KB Single Arm Suitcase Carry', sets: sets(3, { weight: 53, effortTarget: '40 yards each side' }) },
        ],
      },
    ],
  },
  {
    name: 'Hotel Room Bodyweight',
    groups: [
      {
        type: 'SUPERSET',
        label: 'Circuit',
        restSeconds: 90,
        exercises: [
          { name: 'Pushups', sets: sets(3, { reps: 15 }) },
          { name: 'Bodyweight Squats', sets: sets(3, { reps: 20 }) },
          { name: 'Reverse Lunges', sets: sets(3, { reps: 10, effortTarget: '10 each leg' }) },
          { name: 'Burpees', sets: sets(3, { reps: 10 }) },
        ],
      },
      { restSeconds: 60, exercises: [{ name: 'Bodyweight Wall Sits', sets: sets(3, { effortTarget: '45 sec' }) }] },
    ],
  },
  {
    name: 'Full Body Express',
    description: 'Three big lifts for a short day.',
    groups: [
      { restSeconds: 180, exercises: [{ name: 'Deadlift', sets: sets(3, { reps: 5, weight: 245 }) }] },
      {
        type: 'SUPERSET',
        restSeconds: 90,
        exercises: [
          { name: 'Barbell Standing Overhead Press', sets: sets(3, { reps: 8, weight: 95 }) },
          { name: 'Chin Up', sets: sets(3, { reps: 8 }) },
        ],
      },
      { restSeconds: 60, exercises: [{ name: 'Dips or Bench Dips', sets: sets(2, { reps: 12 }) }] },
    ],
  },
]
