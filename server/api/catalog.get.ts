defineRouteMeta({
  openAPI: {
    tags: ['On-Demand Workout Catalog'],
    summary: 'List the on-demand workout catalog',
    description: 'Every curated standalone workout, in a collection or not. Sorted by collection display order (workouts outside any collection last), then category display order, category name, order and id. Never includes a user\'s own workouts (GET /api/standalone-workouts/mine). Title each workout by `name`. Client contract: docs/API_CONTRACT_ON_DEMAND_CATALOG.md.',
    parameters: [
      { name: 'collection', in: 'query', required: false, schema: { type: 'string' }, description: 'Collection slug. An unknown slug returns an empty list.' },
      { name: 'category', in: 'query', required: false, schema: { type: 'string' }, description: 'A single category by name (e.g. "Upper Push"), across every collection.' },
      { name: 'categorySlug', in: 'query', required: false, schema: { type: 'string' }, description: 'A single category by slug (e.g. "upper-push"), across every collection. Prefer it to `category`. An unknown slug returns an empty list.' },
    ],
    responses: {
      200: { description: 'Array of { id, slug, name, description, category, order, createdAt, intervalTimeSeconds, intervalRestSeconds, _count { groups }, collection { slug, name } | null, categoryInfo { slug, name } | null }. `category` is the name of the category as a plain string, kept for released builds; `categoryInfo` is the same category from the lookup table. The interval pair is set only on an interval workout (a timed circuit, docs/API_CONTRACT_CORE_STRENGTH.md), otherwise both null.' },
      400: { description: 'Invalid collection, category or categorySlug parameter' },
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
 * Lists the on-demand workout catalog: every curated workout, in a
 * collection or not. Reference data available to any authenticated user.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const collection = optionalParam(query.collection, 'Invalid collection')
  const category = optionalParam(query.category, 'Invalid category')
  const categorySlug = optionalParam(query.categorySlug, 'Invalid categorySlug')

  try {
    const rows = await prisma.standaloneWorkout.findMany({
      where: {
        ownerId: null,
        ...(collection ? { collection: { slug: collection } } : {}),
        ...(category ? { category } : {}),
        ...(categorySlug ? { categoryRef: { slug: categorySlug } } : {}),
      },
      // Category display order first. A row not yet linked to a category
      // (categoryId is nullable during the expand phase) sorts after the
      // linked ones, as Postgres puts NULLs last ascending, then by name.
      orderBy: [{ categoryRef: { order: 'asc' } }, { category: 'asc' }, { order: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        category: true,
        order: true,
        createdAt: true,
        intervalTimeSeconds: true,
        intervalRestSeconds: true,
        _count: { select: { groups: true } },
        collection: { select: { slug: true, name: true, order: true } },
        categoryRef: { select: { slug: true, name: true } },
      },
    })

    // Group by collection display order, collection-less last. Array sort is
    // stable, so the query's category/order/id sort holds within a group.
    const rank = (row: (typeof rows)[number]) => row.collection?.order ?? Number.MAX_SAFE_INTEGER
    return rows
      .sort((a, b) => rank(a) - rank(b))
      .map(({ collection: c, categoryRef, ...row }) => ({
        ...row,
        collection: c ? { slug: c.slug, name: c.name } : null,
        categoryInfo: categoryRef ? { slug: categoryRef.slug, name: categoryRef.name } : null,
      }))
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/catalog' }, '[GET /api/catalog] Failed to fetch the workout catalog')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch the workout catalog' })
  }
})
