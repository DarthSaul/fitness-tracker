defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'Create a custom workout',
    description: 'Creates a custom workout owned by the caller (origin USER) from `{ name, description?, groups: [{ type?, label?, restSeconds?, exercises: [{ exerciseId, sets: [{ reps?, weight?, rpe?, effortTarget?, notes? }] }] }] }`, in one transaction. Order and set numbers follow array position. exerciseId must be a non-core catalog exercise (GET /api/exercises). Limits: name 1–100 characters, 1–20 groups, 1–10 exercises per group, 1–20 sets per exercise, 100 unarchived workouts per user. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md.',
    responses: {
      201: { description: 'The created workout, in the GET /api/standalone-workouts/:id shape' },
      400: { description: 'Invalid body (data.field names the path), or an unknown or core exerciseId (data.invalid lists them)' },
      401: { description: 'Unauthorized' },
      409: { description: 'The caller already has 100 unarchived custom workouts' },
      500: { description: 'Internal server error' },
    },
  },
})

/** Creates a custom standalone workout for the caller. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const input = parseCustomWorkoutInput(await readBody(event))

  try {
    await assertCatalogExercises(prisma, input)

    // A soft cap: two concurrent creates can pass it together, which is fine.
    const owned = await prisma.standaloneWorkout.count({ where: { ownerId: userId, archivedAt: null, isDraft: false } })
    if (owned >= CUSTOM_WORKOUT_LIMITS.activeWorkoutsMax) {
      throw createError({ statusCode: 409, statusMessage: `You can have at most ${CUSTOM_WORKOUT_LIMITS.activeWorkoutsMax} workouts` })
    }

    // One nested create, so the workout and all its groups, exercises and sets
    // are written in a single transaction.
    const workout = await prisma.standaloneWorkout.create({
      data: {
        ownerId: userId,
        origin: 'USER',
        name: input.name,
        description: input.description,
        groups: customWorkoutGroupsCreate(input),
      },
      include: standaloneWorkoutDetailInclude,
    })

    event.node.res.statusCode = 201
    return workout
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'POST /api/standalone-workouts' }, '[POST /api/standalone-workouts] Failed to create custom workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to create workout' })
  }
})
