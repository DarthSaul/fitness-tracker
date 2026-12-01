defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'Get standalone workout by ID',
    description: 'Returns the full detail of a single standalone workout, including its collection ({ slug, name }), groups (with the optional "Cardio" label), exercises, and sets. Any collection\'s workout can be fetched by id, as can the caller\'s own custom workouts (origin USER). Another user\'s workout, or one of the caller\'s that is archived, is 404; an archived workout stays readable through the sessions logged against it.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkout CUID' },
    ],
    responses: {
      200: { description: 'Full standalone workout with collection { slug, name } and nested group/exercise/set structure' },
      400: { description: 'Missing workout ID' },
      401: { description: 'Unauthorized' },
      404: { description: 'Workout not found, another user\'s, or archived' },
      500: { description: 'Internal server error' },
    },
  },
})

/**
 * Returns the full detail of a single standalone workout:
 * groups → exercises → sets, each ordered.
 */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing workout ID' })
  }

  try {
    const workout = await prisma.standaloneWorkout.findFirst({
      where: { id, ...usableStandaloneWorkout(userId) },
      include: standaloneWorkoutDetailInclude,
    })

    if (!workout) {
      throw createError({ statusCode: 404, statusMessage: 'Workout not found' })
    }

    return workout
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/standalone-workouts/:id' }, '[GET /api/standalone-workouts/:id] Failed to fetch standalone workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch standalone workout' })
  }
})
