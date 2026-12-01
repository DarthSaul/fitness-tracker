import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './index.get'

const mockFindMany = (prisma as typeof prisma).standaloneCollection.findMany as ReturnType<typeof vi.fn>

function makeEvent() {
  return { path: '/api/standalone-collections', context: { userId: 'user001' } }
}

type Handler = (e: ReturnType<typeof makeEvent>) => Promise<unknown>
const run = (): Promise<unknown> => (handler as unknown as Handler)(makeEvent())

const createdAt = new Date('2026-11-30T12:00:00Z')

describe('GET /api/standalone-collections', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('returns collections in order, each with a flat workoutCount', async () => {
    mockFindMany.mockResolvedValueOnce([
      { id: 'c1', slug: 'strength-on-the-go', name: 'Strength on the Go', description: 'Any day', order: 1, createdAt, _count: { workouts: 24 } },
      { id: 'c2', slug: 'mobility', name: 'Mobility', description: null, order: 2, createdAt, _count: { workouts: 0 } },
    ])

    expect(await run()).toEqual([
      { id: 'c1', slug: 'strength-on-the-go', name: 'Strength on the Go', description: 'Any day', order: 1, createdAt, workoutCount: 24 },
      { id: 'c2', slug: 'mobility', name: 'Mobility', description: null, order: 2, createdAt, workoutCount: 0 },
    ])
    expect(mockFindMany).toHaveBeenCalledWith({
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
  })

  test('returns an empty array when there are no collections', async () => {
    mockFindMany.mockResolvedValueOnce([])
    expect(await run()).toEqual([])
  })

  test('throws 500 and logs when findMany rejects', async () => {
    const dbError = new Error('connection reset')
    mockFindMany.mockRejectedValueOnce(dbError)

    await expect(run()).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch standalone collections' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'GET /api/standalone-collections' },
      '[GET /api/standalone-collections] Failed to fetch standalone collections',
    )
  })
})
