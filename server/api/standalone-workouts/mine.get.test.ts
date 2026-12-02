import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './mine.get'

const mockFindMany = prisma.standaloneWorkout.findMany as ReturnType<typeof vi.fn>
type Event = { path: string, context: { userId: string } }
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)
const makeEvent = (): Event => ({ path: '/api/standalone-workouts/mine', context: { userId: 'u1' } })

describe('GET /api/standalone-workouts/mine', () => {
  beforeEach(() => vi.clearAllMocks())

  test('lists only the caller\'s unarchived workouts, most recently changed first', async () => {
    const rows = [{ id: 'w1', origin: 'USER', name: 'Push', description: null, createdAt: new Date(), updatedAt: new Date(), _count: { groups: 2 } }]
    mockFindMany.mockResolvedValueOnce(rows)

    await expect(call(makeEvent())).resolves.toEqual(rows)
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { ownerId: 'u1', archivedAt: null, isDraft: false },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true, origin: true, name: true, description: true, createdAt: true, updatedAt: true,
        _count: { select: { groups: true } },
      },
    })
  })

  test('500 with a structured log when the query fails', async () => {
    const failure = new Error('db down')
    mockFindMany.mockRejectedValueOnce(failure)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500 })
    expect(logger.error).toHaveBeenCalledWith(
      { err: failure, route: 'GET /api/standalone-workouts/mine' },
      expect.any(String),
    )
  })
})
