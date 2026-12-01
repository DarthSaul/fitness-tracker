import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import handler from './[id].put'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockExercises = prisma.exercise.findMany as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>

const tx = {
  $queryRaw: vi.fn(),
  standaloneWorkoutSession: { findMany: vi.fn() },
  standaloneWorkoutGroup: { deleteMany: vi.fn() },
  standaloneWorkout: { update: vi.fn(), create: vi.fn() },
  user: { findUnique: vi.fn() },
  scheduledWorkout: { updateMany: vi.fn() },
}

type Event = { path: string, context: { userId: string } }
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)
const makeEvent = (): Event => ({ path: '/api/standalone-workouts/w1', context: { userId: 'u1' } })

const body = { name: 'Push Day v2', description: 'Heavier', groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ reps: 5, weight: 60 }] }] }] }

describe('PUT /api/standalone-workouts/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'))
    mockGetRouterParam.mockReturnValue('w1')
    mockReadBody.mockResolvedValue(body)
    mockExercises.mockResolvedValue([{ id: 'ex1', isCore: false }])
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: null }])
    tx.standaloneWorkoutSession.findMany.mockResolvedValue([])
    tx.user.findUnique.mockResolvedValue({ timezone: 'America/New_York' })
  })

  afterEach(() => vi.useRealTimers())

  test('with no sessions, replaces the template in place and keeps the id', async () => {
    const updated = { id: 'w1', name: 'Push Day v2' }
    tx.standaloneWorkout.update.mockResolvedValueOnce(updated)

    await expect(call(makeEvent())).resolves.toEqual(updated)

    expect(tx.standaloneWorkoutGroup.deleteMany).toHaveBeenCalledWith({ where: { standaloneWorkoutId: 'w1' } })
    const args = tx.standaloneWorkout.update.mock.calls[0]![0]
    expect(args.where).toEqual({ id: 'w1' })
    expect(args.data).toMatchObject({ name: 'Push Day v2', description: 'Heavier' })
    expect(args.data.groups.create[0].exercises.create[0]).toMatchObject({ exerciseId: 'ex1', order: 1 })
    expect(args.include).toBe(standaloneWorkoutDetailInclude)
    expect(tx.standaloneWorkout.create).not.toHaveBeenCalled()
    expect(tx.scheduledWorkout.updateMany).not.toHaveBeenCalled()
  })

  test('with history, archives the old version untouched, creates a new one and moves future dates to it', async () => {
    tx.standaloneWorkoutSession.findMany.mockResolvedValueOnce([{ status: 'COMPLETED' }])
    tx.$queryRaw.mockResolvedValueOnce([{ origin: 'AI', archivedAt: null }])
    const replacement = { id: 'w2', name: 'Push Day v2' }
    tx.standaloneWorkout.create.mockResolvedValueOnce(replacement)

    await expect(call(makeEvent())).resolves.toEqual(replacement)

    // The old template, and so every completed set logged against it, is left alone.
    expect(tx.standaloneWorkoutGroup.deleteMany).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.update).toHaveBeenCalledTimes(1)
    expect(tx.standaloneWorkout.update).toHaveBeenCalledWith({ where: { id: 'w1' }, data: { archivedAt: new Date('2026-12-01T03:00:00Z') } })

    const created = tx.standaloneWorkout.create.mock.calls[0]![0]
    expect(created.data).toMatchObject({ ownerId: 'u1', origin: 'AI', name: 'Push Day v2', description: 'Heavier' })
    expect(created.include).toBe(standaloneWorkoutDetailInclude)

    // 03:00Z on Dec 1 is still Nov 30 in New York: that day and later move.
    expect(tx.user.findUnique).toHaveBeenCalledWith({ where: { id: 'u1' }, select: { timezone: true } })
    expect(tx.scheduledWorkout.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', standaloneWorkoutId: 'w1', scheduledDate: { gte: new Date('2026-11-30T00:00:00Z') } },
      data: { standaloneWorkoutId: 'w2' },
    })
  })

  test('404, not 403, for another user\'s or a curated workout, changing nothing', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['w1', 'u1'])
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkoutGroup.deleteMany).not.toHaveBeenCalled()
  })

  test('409 while a session is in progress, changing nothing', async () => {
    tx.standaloneWorkoutSession.findMany.mockResolvedValueOnce([{ status: 'IN_PROGRESS' }])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.create).not.toHaveBeenCalled()
  })

  test('400 without an id, or with an invalid body, before any database call', async () => {
    mockGetRouterParam.mockReturnValueOnce('  ')
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing workout ID' })

    mockReadBody.mockResolvedValueOnce({ ...body, groups: [] })
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { field: 'groups' } })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('400 for an unknown exercise, before locking anything', async () => {
    mockExercises.mockResolvedValueOnce([])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { invalid: ['ex1'] } })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('500 with a structured log when the transaction fails', async () => {
    const failure = new Error('db down')
    mockTransaction.mockRejectedValueOnce(failure)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to update workout' })
    expect(logger.error).toHaveBeenCalledWith({ err: failure, route: 'PUT /api/standalone-workouts/:id' }, expect.any(String))
  })
})
