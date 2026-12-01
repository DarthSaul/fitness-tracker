defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'Replace a custom workout',
    description: 'Replaces the caller\'s own custom workout with the body (same shape and limits as POST /api/standalone-workouts). Logged history is never rewritten: if any session was logged against the workout, the old version is archived and a new one is created with a **new id**, and the caller\'s scheduled dates from today (in their timezone) onward move to it. With no sessions it is replaced in place and keeps its id. Always use the returned id. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkout CUID' },
    ],
    responses: {
      200: { description: 'The current version, in the GET /api/standalone-workouts/:id shape; its id differs from the path when the old version was archived' },
      400: { description: 'Missing id, invalid body (data.field), or an unknown or core exerciseId (data.invalid)' },
      401: { description: 'Unauthorized' },
      404: { description: 'Not the caller\'s own unarchived custom workout' },
      409: { description: 'A session for this workout is in progress' },
      500: { description: 'Internal server error' },
    },
  },
})

/** Full replace of a custom workout, archiving the old version if it has history. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing workout ID' })
  }
  const input = parseCustomWorkoutInput(await readBody(event))

  try {
    await assertCatalogExercises(prisma, input)

    return await prisma.$transaction(async (tx) => {
      const { origin, hasSessions } = await lockOwnedWorkoutForChange(tx, id, userId)
      const fields = { name: input.name, description: input.description, groups: customWorkoutGroupsCreate(input) }

      if (!hasSessions) {
        // Nothing was logged against the old sets, so deleting them loses nothing.
        await tx.standaloneWorkoutGroup.deleteMany({ where: { standaloneWorkoutId: id } })
        return tx.standaloneWorkout.update({ where: { id }, data: fields, include: standaloneWorkoutDetailInclude })
      }

      // Completed sets cascade from the template's sets, so the old version
      // must stay exactly as it was: archive it and start a new one.
      await tx.standaloneWorkout.update({ where: { id }, data: { archivedAt: new Date() } })
      const replacement = await tx.standaloneWorkout.create({
        data: { ownerId: userId, origin, ...fields },
        include: standaloneWorkoutDetailInclude,
      })

      // Past dates stay on the old version, which their sessions were logged against.
      const user = await tx.user.findUnique({ where: { id: userId }, select: { timezone: true } })
      await tx.scheduledWorkout.updateMany({
        where: { userId, standaloneWorkoutId: id, scheduledDate: { gte: localDateUtc(user?.timezone) } },
        data: { standaloneWorkoutId: replacement.id },
      })
      return replacement
    })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'PUT /api/standalone-workouts/:id' }, '[PUT /api/standalone-workouts/:id] Failed to replace custom workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to update workout' })
  }
})
