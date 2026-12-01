import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import handler from './[id].delete'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  standaloneWorkoutSession: { findMany: vi.fn() },
  standaloneWorkout: { update: vi.fn(), delete: vi.fn() },
  user: { findUnique: vi.fn() },
  scheduledWorkout: { deleteMany: vi.fn() },
}

type Event = { path: string, context: { userId: string } }
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)
const makeEvent = (): Event => ({ path: '/api/standalone-workouts/w1', context: { userId: 'u1' } })

describe('DELETE /api/standalone-workouts/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
    mockGetRouterParam.mockReturnValue('w1')
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: null }])
    tx.standaloneWorkoutSession.findMany.mockResolvedValue([])
    tx.user.findUnique.mockResolvedValue({ timezone: null })
  })

  afterEach(() => vi.useRealTimers())

  test('with no sessions, deletes the workout outright', async () => {
    await expect(call(makeEvent())).resolves.toEqual({ success: true, archived: false })
    expect(tx.standaloneWorkout.delete).toHaveBeenCalledWith({ where: { id: 'w1' } })
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
  })

  test('with history, archives instead of deleting, keeping sessions and sets, and drops future dates', async () => {
    tx.standaloneWorkoutSession.findMany.mockResolvedValueOnce([{ status: 'COMPLETED' }])

    await expect(call(makeEvent())).resolves.toEqual({ success: true, archived: true })

    expect(tx.standaloneWorkout.delete).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.update).toHaveBeenCalledWith({ where: { id: 'w1' }, data: { archivedAt: new Date('2026-12-01T12:00:00Z') } })
    // No timezone: today in UTC.
    expect(tx.scheduledWorkout.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', standaloneWorkoutId: 'w1', scheduledDate: { gte: new Date('2026-12-01T00:00:00Z') } },
    })
  })

  test('404, not 403, for another user\'s, a curated or an already archived workout', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })

    tx.$queryRaw.mockResolvedValueOnce([{ origin: 'USER', archivedAt: new Date() }])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })

    expect(tx.standaloneWorkout.delete).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
  })

  test('409 while a session is in progress', async () => {
    tx.standaloneWorkoutSession.findMany.mockResolvedValueOnce([{ status: 'IN_PROGRESS' }])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.standaloneWorkout.delete).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
  })

  test('400 without an id', async () => {
    mockGetRouterParam.mockReturnValueOnce(undefined)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('500 with a structured log when the transaction fails', async () => {
    const failure = new Error('db down')
    mockTransaction.mockRejectedValueOnce(failure)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to delete workout' })
    expect(logger.error).toHaveBeenCalledWith({ err: failure, route: 'DELETE /api/standalone-workouts/:id' }, expect.any(String))
  })
})
