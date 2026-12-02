defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Add a set to a freestyle exercise',
    description: 'Appends one blank set to an exercise in the caller\'s in-progress freestyle session. Log it with POST …/:id/sets. At most 20 sets per exercise. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
      { name: 'standaloneWorkoutExerciseId', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutExercise CUID, from workout.groups[].exercises[].id' },
    ],
    responses: {
      201: { description: '{ session, workout }, in the GET /api/standalone-workout-sessions/:id shape' },
      400: { description: 'Missing IDs' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session, or the exercise in this session\'s workout, not found' },
      409: { description: 'Session not in progress, not a freestyle session, or the exercise already has 20 sets' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'POST /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets'

/** Appends one blank set to an exercise in a freestyle session's draft. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  const exerciseId = getRouterParam(event, 'standaloneWorkoutExerciseId')?.trim()
  if (!id || !exerciseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session or exercise ID' })
  }

  try {
    const detail = await prisma.$transaction(async (tx) => {
      const workoutId = await lockFreestyleDraft(tx, id, userId)

      const exercise = await tx.standaloneWorkoutExercise.findFirst({
        where: { id: exerciseId, group: { standaloneWorkoutId: workoutId } },
        select: { _count: { select: { sets: true } } },
      })
      if (!exercise) {
        throw createError({ statusCode: 404, statusMessage: 'Exercise not found' })
      }
      const { setsPerExerciseMax } = CUSTOM_WORKOUT_LIMITS
      if (exercise._count.sets >= setsPerExerciseMax) {
        throw createError({ statusCode: 409, statusMessage: `An exercise can have at most ${setsPerExerciseMax} sets` })
      }

      // Set numbers stay 1..n (deletes close the gap), so the count is the last one.
      await tx.standaloneWorkoutSet.create({
        data: { standaloneWorkoutExerciseId: exerciseId, setNumber: exercise._count.sets + 1 },
      })
      return loadStandaloneSessionDetail(tx, id)
    })

    event.node.res.statusCode = 201
    return detail
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to add set`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to add set' })
  }
})
