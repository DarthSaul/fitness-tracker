defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'Delete a custom workout',
    description: 'Deletes the caller\'s own custom workout. If any session was logged against it, it is archived instead (`archived: true`): it leaves My Workouts and can no longer be started or scheduled, its history stays intact, and its scheduled dates from today (in the caller\'s timezone) onward are removed. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkout CUID' },
    ],
    responses: {
      200: { description: '{ success: true, archived: boolean }' },
      400: { description: 'Missing workout ID' },
      401: { description: 'Unauthorized' },
      404: { description: 'Not the caller\'s own unarchived custom workout' },
      409: { description: 'A session for this workout is in progress' },
      500: { description: 'Internal server error' },
    },
  },
})

/** Deletes a custom workout, or archives it when it has history. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing workout ID' })
  }

  try {
    const archived = await prisma.$transaction(async (tx) => {
      const { hasSessions } = await lockOwnedWorkoutForChange(tx, id, userId)

      if (!hasSessions) {
        // Cascades to its groups, sets and scheduled dates; nothing was logged.
        await tx.standaloneWorkout.delete({ where: { id } })
        return false
      }

      await tx.standaloneWorkout.update({ where: { id }, data: { archivedAt: new Date() } })
      // No reminders for a workout the user deleted. Past dates are kept.
      const user = await tx.user.findUnique({ where: { id: userId }, select: { timezone: true } })
      await tx.scheduledWorkout.deleteMany({
        where: { userId, standaloneWorkoutId: id, scheduledDate: { gte: localDateUtc(user?.timezone) } },
      })
      return true
    })

    return { success: true, archived }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'DELETE /api/standalone-workouts/:id' }, '[DELETE /api/standalone-workouts/:id] Failed to delete custom workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to delete workout' })
  }
})
