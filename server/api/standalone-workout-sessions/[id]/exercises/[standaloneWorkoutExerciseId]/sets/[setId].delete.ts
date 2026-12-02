defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Remove a set from a freestyle exercise',
    description: 'Removes a set (a template set, not a logged one) and anything logged against it from an exercise in the caller\'s in-progress freestyle session. Later sets move up, so set numbers stay 1..n. An exercise keeps at least one set: remove the exercise instead. To undo a logged set but keep the set, use DELETE …/:id/sets/:setId. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
      { name: 'standaloneWorkoutExerciseId', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutExercise CUID' },
      { name: 'setId', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSet CUID, from workout.groups[].exercises[].sets[].id' },
    ],
    responses: {
      200: { description: '{ session, workout }, in the GET /api/standalone-workout-sessions/:id shape' },
      400: { description: 'Missing IDs' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session, or the set in this exercise, not found' },
      409: { description: 'Session not in progress, not a freestyle session, or the exercise\'s last set' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets/:setId'

/** Removes a template set, and anything logged against it, from a freestyle draft. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  const exerciseId = getRouterParam(event, 'standaloneWorkoutExerciseId')?.trim()
  const setId = getRouterParam(event, 'setId')?.trim()
  if (!id || !exerciseId || !setId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session, exercise or set ID' })
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const workoutId = await lockFreestyleDraft(tx, id, userId)

      const set = await tx.standaloneWorkoutSet.findFirst({
        where: {
          id: setId,
          standaloneWorkoutExerciseId: exerciseId,
          standaloneWorkoutExercise: { group: { standaloneWorkoutId: workoutId } },
        },
        select: { setNumber: true, standaloneWorkoutExercise: { select: { _count: { select: { sets: true } } } } },
      })
      if (!set) {
        throw createError({ statusCode: 404, statusMessage: 'Set not found' })
      }
      if (set.standaloneWorkoutExercise._count.sets <= 1) {
        throw createError({ statusCode: 409, statusMessage: 'An exercise needs at least one set; remove the exercise instead' })
      }

      // Completed sets logged against it cascade.
      await tx.standaloneWorkoutSet.delete({ where: { id: setId } })
      await closeSetNumberGap(tx, exerciseId, set.setNumber)
      return loadStandaloneSessionDetail(tx, id)
    })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to remove set`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to remove set' })
  }
})
