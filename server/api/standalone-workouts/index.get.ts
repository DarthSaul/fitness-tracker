import { STRENGTH_ON_THE_GO_SLUG } from '../../../shared/utils/standalone-collections'

defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workouts'],
    summary: 'List standalone workouts',
    description: 'Returns a summary list of the standalone workouts in one collection, ordered by category then order. With no `collection` parameter it returns only "strength-on-the-go", which is what released iOS builds expect. Collections are listed by GET /api/standalone-collections. Optionally filter by category via the `category` query parameter. Curated workouts only: the caller\'s own are listed by GET /api/standalone-workouts/mine.',
    parameters: [
      { name: 'collection', in: 'query', required: false, schema: { type: 'string', default: 'strength-on-the-go' }, description: 'Collection slug. An unknown slug returns an empty list.' },
      { name: 'category', in: 'query', required: false, schema: { type: 'string' }, description: 'Filter to a single category within the collection (e.g. "Upper Push").' },
    ],
    responses: {
      200: { description: 'Array of standalone workout summaries (id, slug, category, order, name, description, createdAt, group count, and collection { slug, name })' },
      400: { description: 'Invalid collection or category parameter' },
      401: { description: 'Unauthorized' },
      500: { description: 'Internal server error' },
    },
  },
})

/** A present query parameter must be one non-blank string; absent is undefined. */
function optionalParam(value: unknown, message: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.trim() === '') {
    throw createError({ statusCode: 400, statusMessage: message })
  }
  return value
}

/**
 * Returns a summary list of the standalone workouts in one collection,
 * ordered by category then order. Reference data available to any
 * authenticated user. Never includes user-owned workouts (see mine.get.ts).
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const collection = optionalParam(query.collection, 'Invalid collection') ?? STRENGTH_ON_THE_GO_SLUG
  const category = optionalParam(query.category, 'Invalid category')

  try {
    const workouts = await prisma.standaloneWorkout.findMany({
      where: { ownerId: null, collection: { slug: collection }, ...(category ? { category } : {}) },
      orderBy: [{ category: 'asc' }, { order: 'asc' }],
      select: {
        id: true,
        slug: true,
        category: true,
        order: true,
        name: true,
        description: true,
        createdAt: true,
        intervalTimeSeconds: true,
        intervalRestSeconds: true,
        _count: { select: { groups: true } },
        collection: { select: { slug: true, name: true } },
      },
    })
    return workouts
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/standalone-workouts' }, '[GET /api/standalone-workouts] Failed to fetch standalone workouts')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch standalone workouts' })
  }
})
