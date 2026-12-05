import type { LoadType } from './program'

/**
 * One row of the on-demand workout catalog, `GET /api/catalog`: a curated
 * workout, which may belong to no collection. Title it by `name`.
 */
export interface CatalogWorkout {
  id: string
  slug: string
  name: string
  description: string | null
  category: string
  order: number
  createdAt: string
  /**
   * Both set on an interval workout (a timed circuit such as a Core Strength
   * workout: each exercise entry is one work interval), otherwise both null.
   * docs/API_CONTRACT_CORE_STRENGTH.md.
   */
  intervalTimeSeconds: number | null
  intervalRestSeconds: number | null
  _count: { groups: number }
  collection: { slug: string, name: string } | null
  /**
   * The category from the lookup table; `name` equals `category`. Null only
   * on a row not yet linked to one (the server doesn't require it yet).
   */
  categoryInfo: { slug: string, name: string } | null
}

export interface StandaloneWorkoutSet {
  id: string
  setNumber: number
  reps: number | null
  weight: number | null
  rpe: number | null
  notes: string | null
  effortTarget: string | null
}

export interface StandaloneWorkoutExercise {
  id: string
  order: number
  exercise: { id: string, name: string, description: string | null, loadType: LoadType }
  sets: StandaloneWorkoutSet[]
}

export interface StandaloneWorkoutGroup {
  id: string
  order: number
  type: 'STANDARD' | 'SUPERSET'
  label: string | null
  restSeconds: number | null
  exercises: StandaloneWorkoutExercise[]
}

/** Full template from `GET /api/standalone-workouts/:id`. */
export interface StandaloneWorkoutDetail {
  id: string
  category: string
  order: number
  name: string
  description: string | null
  groups: StandaloneWorkoutGroup[]
}

export interface StandaloneCompletedSet {
  id: string
  standaloneWorkoutSessionId: string
  standaloneWorkoutSetId: string | null
  adhocExerciseName: string | null
  reps: number | null
  weight: number | null
  rpe: number | null
  notes: string | null
  completedAt: string
}

export interface StandaloneSession {
  id: string
  userId: string
  standaloneWorkoutId: string
  status: 'IN_PROGRESS' | 'COMPLETED'
  startedAt: string
  completedAt: string | null
  notes: string | null
}

/** Response from `GET /api/standalone-workout-sessions/:id`. */
export interface StandaloneSessionDetail {
  session: StandaloneSession & { completedSets: StandaloneCompletedSet[] }
  workout: StandaloneWorkoutDetail
}

/** One in-progress session as listed by `/active`. */
export interface ActiveStandaloneSession extends StandaloneSession {
  _count: { completedSets: number }
  standaloneWorkout: { id: string, category: string, order: number, name: string }
}
