defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'List my custom workouts',
    description: 'Returns the caller\'s own unarchived custom workouts ("My Workouts"), most recently changed first. Archived workouts and freestyle drafts are left out; they stay readable through the sessions logged against them. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md.',
    responses: {
      200: { description: 'Array of { id, origin, name, description, createdAt, updatedAt, _count { groups } }' },
      401: { description: 'Unauthorized' },
      500: { description: 'Internal server error' },
    },
  },
})

/** The caller's own unarchived standalone workouts, newest change first. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string

  try {
    return await prisma.standaloneWorkout.findMany({
      where: { ownerId: userId, archivedAt: null, isDraft: false },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        origin: true,
        name: true,
        description: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { groups: true } },
      },
    })
  } catch (error) {
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/standalone-workouts/mine' }, '[GET /api/standalone-workouts/mine] Failed to fetch custom workouts')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch custom workouts' })
  }
})
