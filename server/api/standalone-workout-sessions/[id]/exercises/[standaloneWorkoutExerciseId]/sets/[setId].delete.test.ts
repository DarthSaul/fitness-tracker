import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './[setId].delete'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  standaloneWorkoutSession: { findUnique: vi.fn() },
  standaloneWorkoutSet: { findFirst: vi.fn(), delete: vi.fn() },
}

type Event = { path: string, context: { userId: string } }
const makeEvent = (): Event => ({ path: '/api/standalone-workout-sessions/s1/exercises/e1/sets/t1', context: { userId: 'u1' } })
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)

const detailRow = { id: 's1', userId: 'u1', completedSets: [], standaloneWorkout: { id: 'draft1', isDraft: true, groups: [] } }
let sessionState: { userId: string, status: string } | null
let params: Record<string, string | undefined>

describe('DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets/:setId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionState = { userId: 'u1', status: 'IN_PROGRESS' }
    params = { id: 's1', standaloneWorkoutExerciseId: 'e1', setId: 't1' }
    mockGetRouterParam.mockImplementation((_e: unknown, name: string) => params[name])
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockImplementation(async (args: { include?: unknown }) => (args.include ? detailRow : sessionState))
    tx.standaloneWorkoutSet.findFirst.mockResolvedValue({ setNumber: 1, standaloneWorkoutExercise: { _count: { sets: 3 } } })
  })

  test('deletes the set (anything logged against it cascades), renumbers the rest, and returns the session detail', async () => {
    await expect(call(makeEvent())).resolves.toEqual({ session: { id: 's1', userId: 'u1', completedSets: [] }, workout: detailRow.standaloneWorkout })

    // Only a set of this exercise, in this session's draft, is found.
    expect(tx.standaloneWorkoutSet.findFirst).toHaveBeenCalledWith({
      where: { id: 't1', standaloneWorkoutExerciseId: 'e1', standaloneWorkoutExercise: { group: { standaloneWorkoutId: 'draft1' } } },
      select: { setNumber: true, standaloneWorkoutExercise: { select: { _count: { select: { sets: true } } } } },
    })
    expect(tx.standaloneWorkoutSet.delete).toHaveBeenCalledWith({ where: { id: 't1' } })
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2)
    expect(tx.$executeRaw.mock.calls[0]!.slice(1)).toEqual([1_000_000, 'e1', 1])
  })

  test('400 when an id is missing', async () => {
    params.setId = ''
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('another user\'s session is 404', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    sessionState = { userId: 'u2', status: 'IN_PROGRESS' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.standaloneWorkoutSet.delete).not.toHaveBeenCalled()
  })

  test('a set not in this exercise of this draft is 404', async () => {
    tx.standaloneWorkoutSet.findFirst.mockResolvedValueOnce(null)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Set not found' })
  })

  test('a non-draft or completed session is 409', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })

    sessionState = { userId: 'u1', status: 'COMPLETED' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.standaloneWorkoutSet.delete).not.toHaveBeenCalled()
  })

  test('the exercise\'s last set is 409: remove the exercise instead', async () => {
    tx.standaloneWorkoutSet.findFirst.mockResolvedValueOnce({ setNumber: 1, standaloneWorkoutExercise: { _count: { sets: 1 } } })
    await expect(call(makeEvent())).rejects.toMatchObject({
      statusCode: 409, statusMessage: 'An exercise needs at least one set; remove the exercise instead',
    })
    expect(tx.standaloneWorkoutSet.delete).not.toHaveBeenCalled()
  })

  test('500 and a log line on an unexpected error', async () => {
    const dbError = new Error('connection reset')
    tx.standaloneWorkoutSet.delete.mockRejectedValueOnce(dbError)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to remove set' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets/:setId' },
      '[DELETE /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets/:setId] Failed to remove set',
    )
  })
})
