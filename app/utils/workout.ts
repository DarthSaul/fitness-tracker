import type { ActiveWorkoutResponse } from '~/types/workout'
import type { LoadType } from '~/types/program'

/** Load types whose sets log reps only, with no weight. */
const REPS_ONLY_LOAD_TYPES: ReadonlySet<string> = new Set<LoadType>(['BODYWEIGHT', 'BAND'])

/**
 * Whether an exercise's sets record a weight. BODYWEIGHT and BAND log reps
 * only; everything else keeps the weight field: EXTERNAL, no load type (an
 * ad-hoc set), and a value this bundle doesn't know (a PWA tab older than the
 * server), which the contract decodes as EXTERNAL.
 */
export function logsWeight(loadType: LoadType | null | undefined): boolean {
  return loadType == null || !REPS_ONLY_LOAD_TYPES.has(loadType)
}

/**
 * The weight a set's log form starts with: what was logged, else the
 * prescription. A reps-only set hides the field, so it never falls back to a
 * prescribed weight the user can't see; it only carries a weight already
 * logged, so editing doesn't wipe it.
 */
export function initialLogWeight(logged: number | null | undefined, prescribed: number | null, loadType: LoadType): number | null {
  return logged ?? (logsWeight(loadType) ? prescribed : null)
}

/**
 * Returns the name of the first exercise in the active workout that still has
 * at least one incomplete set, or null if all sets are done.
 */
export function findNextActiveExercise(activeWorkout: ActiveWorkoutResponse | null): string | null {
  if (!activeWorkout?.day) return null
  const completedSetIds = new Set(
    activeWorkout.session.completedSets
      .map((s) => s.exerciseSetId)
      .filter((id): id is string => id !== null),
  )
  for (const group of activeWorkout.day.exerciseGroups) {
    for (const ex of group.exercises) {
      if (ex.sets.some((s) => !completedSetIds.has(s.id))) {
        return ex.exercise.name
      }
    }
  }
  return null
}
