defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Add an exercise to a freestyle session',
    description: 'Appends a catalog exercise to the caller\'s in-progress freestyle session, as a new STANDARD group at the end with `setCount` blank sets (default 1). Log them with POST …/:id/sets. Only a freestyle session\'s draft workout can be changed this way. Limits: 20 exercises, 20 sets per exercise. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['exerciseId'],
            properties: {
              exerciseId: { type: 'string', description: 'A non-core catalog exercise (GET /api/exercises)' },
              setCount: { type: 'integer', minimum: 1, maximum: 20, default: 1 },
            },
          },
        },
      },
    },
    responses: {
      201: { description: '{ session, workout }, in the GET /api/standalone-workout-sessions/:id shape' },
      400: { description: 'Missing exerciseId, invalid setCount, or an unknown or core exercise (data.invalid)' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session not found' },
      409: { description: 'Session not in progress, not a freestyle session, or already at 20 exercises' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'POST /api/standalone-workout-sessions/:id/exercises'

/** Appends one exercise, with blank sets, to a freestyle session's draft. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session ID' })
  }

  try {
    const body = await readBody(event)
    const exerciseId = typeof body?.exerciseId === 'string' ? body.exerciseId.trim() : ''
    if (!exerciseId) {
      throw createError({ statusCode: 400, statusMessage: 'exerciseId is required', data: { field: 'exerciseId' } })
    }
    const setCount = body.setCount ?? FREESTYLE_DEFAULT_SET_COUNT
    const { setsPerExerciseMax, groupsMax } = CUSTOM_WORKOUT_LIMITS
    if (!Number.isInteger(setCount) || setCount < 1 || setCount > setsPerExerciseMax) {
      throw createError({ statusCode: 400, statusMessage: `setCount must be a whole number from 1 to ${setsPerExerciseMax}`, data: { field: 'setCount' } })
    }

    const detail = await prisma.$transaction(async (tx) => {
      const workoutId = await lockFreestyleDraft(tx, id, userId)
      await assertCatalogExerciseIds(tx, [exerciseId])

      // Orders stay 1..n (deletes close the gap), so the count is the last order.
      const groups = await tx.standaloneWorkoutGroup.count({ where: { standaloneWorkoutId: workoutId } })
      if (groups >= groupsMax) {
        throw createError({ statusCode: 409, statusMessage: `A workout can have at most ${groupsMax} exercises` })
      }

      await tx.standaloneWorkoutGroup.create({
        data: {
          standaloneWorkoutId: workoutId,
          order: groups + 1,
          type: 'STANDARD',
          exercises: {
            create: {
              order: 1,
              exerciseId,
              sets: { create: Array.from({ length: setCount }, (_, s) => ({ setNumber: s + 1 })) },
            },
          },
        },
      })
      return loadStandaloneSessionDetail(tx, id)
    })

    event.node.res.statusCode = 201
    return detail
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to add exercise`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to add exercise' })
  }
})
