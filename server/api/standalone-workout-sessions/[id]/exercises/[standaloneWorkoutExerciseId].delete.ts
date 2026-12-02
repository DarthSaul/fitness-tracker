defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Remove an exercise from a freestyle session',
    description: 'Removes an exercise, its sets and every set logged against them from the caller\'s in-progress freestyle session. Later exercises move up, so orders stay 1..n. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
      { name: 'standaloneWorkoutExerciseId', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutExercise CUID' },
    ],
    responses: {
      200: { description: '{ session, workout }, in the GET /api/standalone-workout-sessions/:id shape' },
      400: { description: 'Missing IDs' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session, or the exercise in this session\'s workout, not found' },
      409: { description: 'Session not in progress, or not a freestyle session' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId'

/** Removes an exercise, and anything logged against it, from a freestyle draft. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  const exerciseId = getRouterParam(event, 'standaloneWorkoutExerciseId')?.trim()
  if (!id || !exerciseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session or exercise ID' })
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const workoutId = await lockFreestyleDraft(tx, id, userId)

      const exercise = await tx.standaloneWorkoutExercise.findFirst({
        where: { id: exerciseId, group: { standaloneWorkoutId: workoutId } },
        select: { group: { select: { id: true, order: true } } },
      })
      if (!exercise) {
        throw createError({ statusCode: 404, statusMessage: 'Exercise not found' })
      }

      // A freestyle group holds exactly one exercise (supersets are out of
      // scope, and a draft can't be PUT), so the exercise goes with its group.
      // Its sets and their completed sets cascade.
      await tx.standaloneWorkoutGroup.delete({ where: { id: exercise.group.id } })
      await closeGroupOrderGap(tx, workoutId, exercise.group.order)
      return loadStandaloneSessionDetail(tx, id)
    })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to remove exercise`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to remove exercise' })
  }
})
