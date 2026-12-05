/**
 * Tests for server/api/catalog.get.ts, the on-demand workout catalog.
 *
 * Coverage strategy:
 *  - Lists every curated workout (ownerId null), in a collection or not; never
 *    an owned workout or a draft
 *  - Row shape: id, slug, name, description, category, order, createdAt,
 *    _count.groups, collection { slug, name } | null, categoryInfo
 *    { slug, name } | null (each relation's order is used for sorting and
 *    never leaks)
 *  - Sort: collection display order, collection-less workouts last, then
 *    category display order, category name, order, id
 *  - Filters: `collection` (slug), `category` (name) and `categorySlug`,
 *    alone and together
 *  - Validation: 400 on a blank, whitespace or repeated parameter, before any
 *    query
 *  - Errors: 500 with a structured log when findMany rejects; an H3 error
 *    passes through
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './catalog.get'

const mockFindMany = (prisma as typeof prisma).standaloneWorkout.findMany as ReturnType<typeof vi.fn>
const mockGetQuery = getQuery as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

type Handler = (e: unknown) => Promise<unknown>

function makeEvent() {
  return { path: '/api/catalog', context: {} }
}

const createdAt = new Date('2026-12-01T10:00:00.000Z')

function row(
  id: string,
  category: string,
  order: number,
  collection: { slug: string, name: string, order: number } | null,
  categoryRef: { slug: string, name: string, order: number } | null = null,
) {
  return {
    id,
    slug: `${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${order}`,
    name: `${category} #${order}`,
    description: null,
    category,
    order,
    createdAt,
    _count: { groups: 3 },
    collection,
    categoryRef,
  }
}

const SOTG = { slug: 'strength-on-the-go', name: 'Strength on the Go', order: 1 }
const MOBILITY = { slug: 'mobility', name: 'Mobility', order: 2 }
const ARMS_ONLY = { slug: 'arms-only', name: 'Arms Only', order: 1 }

describe('GET /api/catalog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetQuery.mockReturnValue({})
    mockCreateError.mockImplementation((opts: { statusCode: number, statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number, statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
  })

  test('queries every curated workout, in a collection or not, and nothing owned', async () => {
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith({
      where: { ownerId: null },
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
  })

  test('returns a collection-less workout with collection null and its name, category and order set', async () => {
    mockFindMany.mockResolvedValueOnce([row('sw-free', 'Mobility Flow', 1, null)])

    const result = await (handler as Handler)(makeEvent())

    expect(result).toEqual([
      {
        id: 'sw-free',
        slug: 'mobility-flow-1',
        name: 'Mobility Flow #1',
        description: null,
        category: 'Mobility Flow',
        order: 1,
        createdAt,
        _count: { groups: 3 },
        collection: null,
        categoryInfo: null,
      },
    ])
  })

  test('exposes the category lookup as categoryInfo { slug, name }, beside the unchanged category string', async () => {
    mockFindMany.mockResolvedValueOnce([row('sw1', 'Arms Only', 1, SOTG, ARMS_ONLY)])

    const [first] = await (handler as Handler)(makeEvent()) as Record<string, unknown>[]

    expect(first!.category).toBe('Arms Only')
    expect(first!.categoryInfo).toEqual({ slug: 'arms-only', name: 'Arms Only' })
    expect(first).not.toHaveProperty('categoryRef')
  })

  test('exposes collection as { slug, name } only: the order used for sorting does not leak', async () => {
    mockFindMany.mockResolvedValueOnce([row('sw1', 'Arms Only', 1, SOTG)])

    const [first] = await (handler as Handler)(makeEvent()) as { collection: unknown }[]

    expect(first!.collection).toEqual({ slug: 'strength-on-the-go', name: 'Strength on the Go' })
  })

  test('sorts by collection display order, collection-less last, keeping category/order/id within each', async () => {
    // findMany already returns rows by (category, order, id); the handler
    // only groups them by collection without disturbing that order.
    mockFindMany.mockResolvedValueOnce([
      row('a', 'Arms Only', 1, MOBILITY),
      row('b', 'Arms Only', 1, null),
      row('c', 'Arms Only', 1, SOTG),
      row('d', 'Arms Only', 2, SOTG),
      row('e', 'Core', 1, null),
      row('f', 'Upper Push', 1, SOTG),
    ])

    const result = await (handler as Handler)(makeEvent()) as { id: string }[]

    expect(result.map((w) => w.id)).toEqual(['c', 'd', 'f', 'a', 'b', 'e'])
  })

  test('filters by collection slug', async () => {
    mockGetQuery.mockReturnValue({ collection: 'mobility' })
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: null, collection: { slug: 'mobility' } } }),
    )
  })

  test('filters by category slug across every collection', async () => {
    mockGetQuery.mockReturnValue({ categorySlug: 'arms-only' })
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: null, categoryRef: { slug: 'arms-only' } } }),
    )
  })

  test('combines collection and categorySlug', async () => {
    mockGetQuery.mockReturnValue({ collection: 'strength-on-the-go', categorySlug: 'arms-only' })
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: null, collection: { slug: 'strength-on-the-go' }, categoryRef: { slug: 'arms-only' } } }),
    )
  })

  test('filters by category across every collection', async () => {
    mockGetQuery.mockReturnValue({ category: 'Arms Only' })
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: null, category: 'Arms Only' } }),
    )
  })

  test('combines collection and category', async () => {
    mockGetQuery.mockReturnValue({ collection: 'strength-on-the-go', category: 'Arms Only' })
    mockFindMany.mockResolvedValueOnce([])

    await (handler as Handler)(makeEvent())

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: null, collection: { slug: 'strength-on-the-go' }, category: 'Arms Only' } }),
    )
  })

  test('an unknown collection slug returns an empty list', async () => {
    mockGetQuery.mockReturnValue({ collection: 'no-such-collection' })
    mockFindMany.mockResolvedValueOnce([])

    expect(await (handler as Handler)(makeEvent())).toEqual([])
  })

  test.each([
    ['collection', 'an empty string', '', 'Invalid collection'],
    ['collection', 'whitespace only', '   ', 'Invalid collection'],
    ['collection', 'repeated', ['a', 'b'], 'Invalid collection'],
    ['category', 'an empty string', '', 'Invalid category'],
    ['category', 'whitespace only', '   ', 'Invalid category'],
    ['category', 'repeated', ['a', 'b'], 'Invalid category'],
    ['categorySlug', 'an empty string', '', 'Invalid categorySlug'],
    ['categorySlug', 'whitespace only', '   ', 'Invalid categorySlug'],
    ['categorySlug', 'repeated', ['a', 'b'], 'Invalid categorySlug'],
  ])('throws 400 when %s is %s', async (param, _label, value, message) => {
    mockGetQuery.mockReturnValue({ [param]: value })

    await expect((handler as Handler)(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: message })
    expect(mockFindMany).not.toHaveBeenCalled()
  })

  test('throws 500 and logs when findMany rejects', async () => {
    const dbError = new Error('database connection lost')
    mockFindMany.mockRejectedValueOnce(dbError)

    await expect((handler as Handler)(makeEvent())).rejects.toMatchObject({
      statusCode: 500,
      statusMessage: 'Failed to fetch the workout catalog',
    })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'GET /api/catalog' },
      '[GET /api/catalog] Failed to fetch the workout catalog',
    )
  })

  test('re-throws an H3 error from findMany without wrapping it as 500', async () => {
    const h3Error = Object.assign(new Error('Forbidden'), { statusCode: 403, statusMessage: 'Forbidden' })
    mockFindMany.mockRejectedValueOnce(h3Error)

    const thrown = await (handler as Handler)(makeEvent()).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(403)
    expect(mockCreateError).not.toHaveBeenCalledWith(expect.objectContaining({ statusCode: 500 }))
  })
})
