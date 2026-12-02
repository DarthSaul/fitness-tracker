import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './exercises.post'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  standaloneWorkoutSession: { findUnique: vi.fn() },
  exercise: { findMany: vi.fn() },
  standaloneWorkoutGroup: { count: vi.fn(), create: vi.fn() },
}

type Event = { path: string, context: { userId: string }, node: { res: { statusCode: number } } }
const makeEvent = (): Event => ({ path: '/api/standalone-workout-sessions/s1/exercises', context: { userId: 'u1' }, node: { res: { statusCode: 200 } } })
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)

const detailRow = { id: 's1', userId: 'u1', completedSets: [], standaloneWorkout: { id: 'draft1', isDraft: true, groups: [] } }
/** What lockFreestyleDraft reads back after taking the lock. */
let sessionState: { userId: string, status: string } | null

describe('POST /api/standalone-workout-sessions/:id/exercises', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionState = { userId: 'u1', status: 'IN_PROGRESS' }
    mockGetRouterParam.mockReturnValue('s1')
    mockReadBody.mockResolvedValue({ exerciseId: 'ex1' })
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockImplementation(async (args: { include?: unknown }) => (args.include ? detailRow : sessionState))
    tx.exercise.findMany.mockResolvedValue([{ id: 'ex1', isCore: false }])
    tx.standaloneWorkoutGroup.count.mockResolvedValue(2)
  })

  test('appends a STANDARD group at the end with one blank set by default, and responds 201 with the session detail', async () => {
    const event = makeEvent()
    await expect(call(event)).resolves.toEqual({
      session: { id: 's1', userId: 'u1', completedSets: [] },
      workout: detailRow.standaloneWorkout,
    })
    expect(event.node.res.statusCode).toBe(201)

    // Locked under the caller's id before anything is read or written.
    expect(tx.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['s1', 'u1'])
    expect(tx.exercise.findMany).toHaveBeenCalledWith({ where: { id: { in: ['ex1'] } }, select: { id: true, isCore: true } })
    expect(tx.standaloneWorkoutGroup.count).toHaveBeenCalledWith({ where: { standaloneWorkoutId: 'draft1' } })
    expect(tx.standaloneWorkoutGroup.create).toHaveBeenCalledWith({
      data: {
        standaloneWorkoutId: 'draft1',
        order: 3,
        type: 'STANDARD',
        exercises: { create: { order: 1, exerciseId: 'ex1', sets: { create: [{ setNumber: 1 }] } } },
      },
    })
  })

  test('creates setCount blank sets, numbered from 1', async () => {
    mockReadBody.mockResolvedValueOnce({ exerciseId: ' ex1 ', setCount: 3 })
    await call(makeEvent())

    const created = tx.standaloneWorkoutGroup.create.mock.calls[0]![0].data.exercises.create
    expect(created.exerciseId).toBe('ex1')
    expect(created.sets.create).toEqual([{ setNumber: 1 }, { setNumber: 2 }, { setNumber: 3 }])
  })

  test.each([
    [{}, 'exerciseId'],
    [null, 'exerciseId'],
    [{ exerciseId: '  ' }, 'exerciseId'],
    [{ exerciseId: 'ex1', setCount: 0 }, 'setCount'],
    [{ exerciseId: 'ex1', setCount: 21 }, 'setCount'],
    [{ exerciseId: 'ex1', setCount: 1.5 }, 'setCount'],
    [{ exerciseId: 'ex1', setCount: '2' }, 'setCount'],
  ])('400 for body %j, before taking the lock', async (body, field) => {
    mockReadBody.mockResolvedValueOnce(body)
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { field } })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('400 for a missing session id', async () => {
    mockGetRouterParam.mockReturnValueOnce('  ')
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
  })

  test('another user\'s session is 404 and nothing is added', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    sessionState = { userId: 'u2', status: 'IN_PROGRESS' }

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.standaloneWorkoutGroup.create).not.toHaveBeenCalled()
  })

  test('a session on a curated or kept workout (not a draft) is 409', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Only a freestyle session can be changed this way' })
    expect(tx.standaloneWorkoutGroup.create).not.toHaveBeenCalled()
  })

  test('a completed freestyle session is 409', async () => {
    sessionState = { userId: 'u1', status: 'COMPLETED' }

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already completed' })
    expect(tx.standaloneWorkoutGroup.create).not.toHaveBeenCalled()
  })

  test('an unknown or core exercise is 400', async () => {
    tx.exercise.findMany.mockResolvedValueOnce([{ id: 'ex1', isCore: true }])
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { invalid: ['ex1'] } })
    expect(tx.standaloneWorkoutGroup.create).not.toHaveBeenCalled()
  })

  test('409 once the workout has 20 exercises', async () => {
    tx.standaloneWorkoutGroup.count.mockResolvedValueOnce(CUSTOM_WORKOUT_LIMITS.groupsMax)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'A workout can have at most 20 exercises' })
    expect(tx.standaloneWorkoutGroup.create).not.toHaveBeenCalled()
  })

  test('500 and a log line on an unexpected error', async () => {
    const dbError = new Error('connection reset')
    tx.standaloneWorkoutGroup.create.mockRejectedValueOnce(dbError)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to add exercise' })
    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'POST /api/standalone-workout-sessions/:id/exercises' },
      '[POST /api/standalone-workout-sessions/:id/exercises] Failed to add exercise',
    )
  })
})
