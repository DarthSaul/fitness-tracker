defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'List standalone collections',
    description: 'Returns the standalone workout collections (e.g. "Strength on the Go") in display order, each with how many workouts it holds. Fetch a collection\'s workouts with GET /api/standalone-workouts?collection=<slug>.',
    responses: {
      200: { description: 'Array of collections: id, slug, name, description, order, createdAt, workoutCount' },
      401: { description: 'Unauthorized' },
      500: { description: 'Internal server error' },
    },
  },
})

/**
 * Lists the standalone collections in order with their workout counts.
 * Reference data available to any authenticated user (not user-owned).
 */
export default defineEventHandler(async (event) => {
  try {
    const collections = await prisma.standaloneCollection.findMany({
      orderBy: { order: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        order: true,
        createdAt: true,
        _count: { select: { workouts: true } },
      },
    })
    return collections.map(({ _count, ...collection }) => ({ ...collection, workoutCount: _count.workouts }))
  } catch (error) {
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/standalone-collections' }, '[GET /api/standalone-collections] Failed to fetch standalone collections')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch standalone collections' })
  }
})
