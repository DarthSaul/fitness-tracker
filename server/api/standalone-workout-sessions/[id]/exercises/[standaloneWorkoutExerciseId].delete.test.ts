import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './[standaloneWorkoutExerciseId].delete'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  standaloneWorkoutSession: { findUnique: vi.fn() },
  standaloneWorkoutExercise: { findFirst: vi.fn() },
  standaloneWorkoutGroup: { delete: vi.fn() },
}

type Event = { path: string, context: { userId: string } }
const makeEvent = (): Event => ({ path: '/api/standalone-workout-sessions/s1/exercises/e2', context: { userId: 'u1' } })
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)

const detailRow = { id: 's1', userId: 'u1', completedSets: [], standaloneWorkout: { id: 'draft1', isDraft: true, groups: [] } }
let sessionState: { userId: string, status: string } | null
let params: Record<string, string | undefined>

describe('DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionState = { userId: 'u1', status: 'IN_PROGRESS' }
    params = { id: 's1', standaloneWorkoutExerciseId: 'e2' }
    mockGetRouterParam.mockImplementation((_e: unknown, name: string) => params[name])
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockImplementation(async (args: { include?: unknown }) => (args.include ? detailRow : sessionState))
    tx.standaloneWorkoutExercise.findFirst.mockResolvedValue({ group: { id: 'g2', order: 2 } })
  })

  test('deletes the exercise\'s group (its sets and logged sets cascade), closes the order gap, and returns the session detail', async () => {
    await expect(call(makeEvent())).resolves.toEqual({ session: { id: 's1', userId: 'u1', completedSets: [] }, workout: detailRow.standaloneWorkout })

    expect(tx.standaloneWorkoutExercise.findFirst).toHaveBeenCalledWith({
      where: { id: 'e2', group: { standaloneWorkoutId: 'draft1' } },
      select: { group: { select: { id: true, order: true } } },
    })
    expect(tx.standaloneWorkoutGroup.delete).toHaveBeenCalledWith({ where: { id: 'g2' } })
    // Groups after order 2 move up, after the delete.
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2)
    expect(tx.$executeRaw.mock.calls[0]!.slice(1)).toEqual([1_000_000, 'draft1', 2])
    expect(tx.standaloneWorkoutGroup.delete.mock.invocationCallOrder[0]!).toBeLessThan(tx.$executeRaw.mock.invocationCallOrder[0]!)
  })

  test('400 when an id is missing', async () => {
    params.id = undefined
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('another user\'s session is 404 and nothing is deleted', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    sessionState = { userId: 'u2', status: 'IN_PROGRESS' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.standaloneWorkoutGroup.delete).not.toHaveBeenCalled()
  })

  test('an exercise not in this draft is 404', async () => {
    tx.standaloneWorkoutExercise.findFirst.mockResolvedValueOnce(null)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Exercise not found' })
    expect(tx.standaloneWorkoutGroup.delete).not.toHaveBeenCalled()
  })

  test('a non-draft or completed session is 409 and nothing is deleted', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })

    sessionState = { userId: 'u1', status: 'COMPLETED' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.standaloneWorkoutGroup.delete).not.toHaveBeenCalled()
  })

  test('500 and a log line on an unexpected error', async () => {
    const dbError = new Error('connection reset')
    tx.standaloneWorkoutGroup.delete.mockRejectedValueOnce(dbError)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to remove exercise' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId' },
      '[DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId] Failed to remove exercise',
    )
  })
})
