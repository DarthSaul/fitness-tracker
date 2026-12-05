import type { LoadType } from '@prisma/client'

/** Shape returned by GET /api/programs for each program in the library. */
export interface ProgramSummary {
  id: string
  name: string
  description: string | null
  createdAt: string
  _count: { weeks: number }
}

/** Week summary nested inside ProgramDetail. */
export interface ProgramWeekSummary {
  id: string
  weekNumber: number
  days: string[]
}

/** Shape returned by GET /api/programs/:id. */
export interface ProgramDetail {
  id: string
  name: string
  description: string | null
  createdAt: string
  weeks: ProgramWeekSummary[]
}

/**
 * Prisma `LoadType`. BODYWEIGHT and BAND exercises log reps with no weight
 * and trend on the most reps in a set; EXTERNAL ones log weight and trend on
 * e1RM, as does an unknown value. Branch on `logsWeight` (`~/utils/workout`).
 */
export type { LoadType }

/** Set detail nested inside ProgramExerciseDetail. */
export interface ExerciseSetDetail {
  id: string
  setNumber: number
  reps: number | null
  weight: number | null
  rpe: number | null
  notes: string | null
  effortTarget: string | null
}

/** Exercise detail with its sets, nested inside ExerciseGroupDetail. */
export interface ProgramExerciseDetail {
  id: string
  order: number
  exercise: { id: string; name: string; description: string | null; loadType: LoadType }
  sets: ExerciseSetDetail[]
}

/** Exercise group detail nested inside ProgramDayDetail. */
export interface ExerciseGroupDetail {
  id: string
  order: number
  type: 'STANDARD' | 'SUPERSET'
  restSeconds: number | null
  exercises: ProgramExerciseDetail[]
}

/** Shape returned by GET /api/programs/days/:id. */
export interface ProgramDayDetail {
  id: string
  dayNumber: number
  name: string | null
  warmUp: string | null
  exerciseGroups: ExerciseGroupDetail[]
}

/** Exercise summary returned by GET /api/exercises, with its catalog details. */
export interface ExerciseSummary {
  id: string
  name: string
  description: string | null
  /** Primary muscles, most-targeted first (Prisma `MuscleGroup`). */
  muscleFocus: string[]
  /** Every implement named or needed (Prisma `Equipment`). */
  equipment: string[]
  /** Prisma `MovementPattern`; null only for a row the catalog hasn't reached. */
  movementPattern: string | null
  measuredBy: 'REPS' | 'TIME' | 'DISTANCE'
  loadType: LoadType
}

/**
 * Demonstration media returned by GET /api/exercises/:exerciseId/info.
 *
 * The two hosted-media URLs are short-lived signed links (about 15 minutes);
 * re-fetch the route once `mediaExpiresAt` has passed. Play inline only and
 * never expose a download, share, or copy-link affordance for them.
 */
export interface ExerciseInfo {
  id: string
  name: string
  videoUrl: string | null
  /** Signed URL for the hosted 720x720 demo clip, or null when none is attached. */
  animationUrl: string | null
  /** Signed URL for the still frame of `animationUrl`, same dimensions. */
  posterUrl: string | null
  /** ISO timestamp after which `animationUrl` and `posterUrl` stop working; null when there is no media. */
  mediaExpiresAt: string | null
}
