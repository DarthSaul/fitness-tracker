import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './sets.post'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  standaloneWorkoutSession: { findUnique: vi.fn() },
  standaloneWorkoutExercise: { findFirst: vi.fn() },
  standaloneWorkoutSet: { create: vi.fn() },
}

type Event = { path: string, context: { userId: string }, node: { res: { statusCode: number } } }
const makeEvent = (): Event => ({ path: '/api/standalone-workout-sessions/s1/exercises/e1/sets', context: { userId: 'u1' }, node: { res: { statusCode: 200 } } })
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)

const detailRow = { id: 's1', userId: 'u1', completedSets: [], standaloneWorkout: { id: 'draft1', isDraft: true, groups: [] } }
let sessionState: { userId: string, status: string } | null
let params: Record<string, string | undefined>

describe('POST /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionState = { userId: 'u1', status: 'IN_PROGRESS' }
    params = { id: 's1', standaloneWorkoutExerciseId: 'e1' }
    mockGetRouterParam.mockImplementation((_e: unknown, name: string) => params[name])
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockImplementation(async (args: { include?: unknown }) => (args.include ? detailRow : sessionState))
    tx.standaloneWorkoutExercise.findFirst.mockResolvedValue({ _count: { sets: 2 } })
  })

  test('appends one blank set after the last and responds 201 with the session detail', async () => {
    const event = makeEvent()
    await expect(call(event)).resolves.toEqual({ session: { id: 's1', userId: 'u1', completedSets: [] }, workout: detailRow.standaloneWorkout })
    expect(event.node.res.statusCode).toBe(201)

    // Only an exercise in this session's draft is found.
    expect(tx.standaloneWorkoutExercise.findFirst).toHaveBeenCalledWith({
      where: { id: 'e1', group: { standaloneWorkoutId: 'draft1' } },
      select: { _count: { select: { sets: true } } },
    })
    expect(tx.standaloneWorkoutSet.create).toHaveBeenCalledWith({ data: { standaloneWorkoutExerciseId: 'e1', setNumber: 3 } })
  })

  test('400 when an id is missing', async () => {
    params.standaloneWorkoutExerciseId = ' '
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('another user\'s session is 404', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    sessionState = null
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
    expect(tx.standaloneWorkoutSet.create).not.toHaveBeenCalled()
  })

  test('an exercise from another workout (or another user\'s) is 404', async () => {
    tx.standaloneWorkoutExercise.findFirst.mockResolvedValueOnce(null)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Exercise not found' })
    expect(tx.standaloneWorkoutSet.create).not.toHaveBeenCalled()
  })

  test('a non-draft session is 409', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
  })

  test('a completed session is 409', async () => {
    sessionState = { userId: 'u1', status: 'COMPLETED' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already completed' })
  })

  test('409 once the exercise has 20 sets', async () => {
    tx.standaloneWorkoutExercise.findFirst.mockResolvedValueOnce({ _count: { sets: CUSTOM_WORKOUT_LIMITS.setsPerExerciseMax } })
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'An exercise can have at most 20 sets' })
    expect(tx.standaloneWorkoutSet.create).not.toHaveBeenCalled()
  })

  test('500 and a log line on an unexpected error', async () => {
    const dbError = new Error('connection reset')
    tx.standaloneWorkoutSet.create.mockRejectedValueOnce(dbError)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to add set' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'POST /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets' },
      '[POST /api/standalone-workout-sessions/:id/exercises/:standaloneWorkoutExerciseId/sets] Failed to add set',
    )
  })
})
