import type { Prisma } from '@prisma/client'
// Explicit (not auto-imported), like standalone-workouts.ts's own imports.
import { usableStandaloneWorkout } from './standalone-workouts'

/**
 * A program session's core workout (a timed circuit), as every route returns
 * it: PUT /api/workouts/:id/core-workout, PATCH …/core-workout/complete, and
 * the `coreWorkout` embeds in GET /api/workouts/:id and /active.
 * `sourceStandaloneWorkout` is the curated interval workout (Core Strength)
 * the plan was copied from, or null for one built by hand.
 * Contract: docs/API_CONTRACT_CORE_STRENGTH.md.
 */
export const coreWorkoutInclude = {
  sourceStandaloneWorkout: { select: { id: true, slug: true, name: true } },
  exercises: {
    orderBy: { order: 'asc' },
    include: { exercise: { select: { id: true, name: true } } },
  },
} satisfies Prisma.CoreWorkoutInclude

/** A core workout plan, in the shape PUT /api/workouts/:id/core-workout saves. */
export interface CorePlan {
  timeSeconds: number
  restSeconds: number
  exerciseIds: string[]
}

/**
 * The core plan of an interval workout the caller may use: its timing, and
 * one entry per interval in group then exercise order (repeats kept). 404
 * when the workout isn't usable by the caller (usableStandaloneWorkout), 400
 * when it isn't an interval workout.
 */
export async function intervalWorkoutPlan(
  db: Pick<Prisma.TransactionClient, 'standaloneWorkout'>,
  standaloneWorkoutId: string,
  userId: string,
): Promise<CorePlan> {
  const workout = await db.standaloneWorkout.findFirst({
    where: { id: standaloneWorkoutId, ...usableStandaloneWorkout(userId) },
    select: {
      id: true,
      intervalTimeSeconds: true,
      intervalRestSeconds: true,
      groups: {
        orderBy: { order: 'asc' },
        select: { exercises: { orderBy: { order: 'asc' }, select: { exerciseId: true } } },
      },
    },
  })
  if (!workout) {
    throw createError({ statusCode: 404, statusMessage: 'Workout not found' })
  }
  // The raw CHECK StandaloneWorkout_interval sets both or neither.
  if (workout.intervalTimeSeconds === null || workout.intervalRestSeconds === null) {
    throw createError({ statusCode: 400, statusMessage: 'Not an interval workout' })
  }
  return {
    timeSeconds: workout.intervalTimeSeconds,
    restSeconds: workout.intervalRestSeconds,
    exerciseIds: workout.groups.flatMap((group) => group.exercises.map((entry) => entry.exerciseId)),
  }
}
