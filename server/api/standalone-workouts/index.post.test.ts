import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './index.post'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockExercises = prisma.exercise.findMany as ReturnType<typeof vi.fn>
const mockCount = prisma.standaloneWorkout.count as ReturnType<typeof vi.fn>
const mockCreate = prisma.standaloneWorkout.create as ReturnType<typeof vi.fn>

type Event = { path: string, context: { userId: string }, node: { res: { statusCode: number } } }
const call = (event: Event) => (handler as unknown as (e: Event) => Promise<unknown>)(event)
const makeEvent = (): Event => ({ path: '/api/standalone-workouts', context: { userId: 'u1' }, node: { res: { statusCode: 200 } } })

const body = {
  name: 'Push Day',
  groups: [
    { exercises: [{ exerciseId: 'ex1', sets: [{ reps: 10, weight: 40 }, { reps: 8, weight: 45 }] }] },
    { type: 'SUPERSET', restSeconds: 90, exercises: [{ exerciseId: 'ex2', sets: [{ reps: 12 }] }, { exerciseId: 'ex3', sets: [{ effortTarget: 'AMRAP' }] }] },
  ],
}
const created = { id: 'w1', origin: 'USER', name: 'Push Day', groups: [] }

describe('POST /api/standalone-workouts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockReadBody.mockResolvedValue(body)
    mockExercises.mockResolvedValue([{ id: 'ex1', isCore: false }, { id: 'ex2', isCore: false }, { id: 'ex3', isCore: false }])
    mockCount.mockResolvedValue(0)
    mockCreate.mockResolvedValue(created)
  })

  test('creates the whole workout in one nested write, owned by the caller, and responds 201', async () => {
    const event = makeEvent()
    await expect(call(event)).resolves.toEqual(created)
    expect(event.node.res.statusCode).toBe(201)

    expect(mockCount).toHaveBeenCalledWith({ where: { ownerId: 'u1', archivedAt: null, isDraft: false } })
    const { data, include } = mockCreate.mock.calls[0]![0]
    expect(include).toBe(standaloneWorkoutDetailInclude)
    expect(data).toMatchObject({ ownerId: 'u1', origin: 'USER', name: 'Push Day', description: null })
    expect(data.collectionId).toBeUndefined()
    expect(data.groups.create).toHaveLength(2)
    expect(data.groups.create[1]).toMatchObject({ order: 2, type: 'SUPERSET', restSeconds: 90 })
    expect(data.groups.create[1].exercises.create.map((e: { order: number, exerciseId: string }) => [e.order, e.exerciseId]))
      .toEqual([[1, 'ex2'], [2, 'ex3']])
    expect(data.groups.create[0].exercises.create[0].sets.create.map((s: { setNumber: number }) => s.setNumber)).toEqual([1, 2])
  })

  test('400 naming the field for an invalid body, before touching the database', async () => {
    mockReadBody.mockResolvedValueOnce({ ...body, name: '' })

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { field: 'name' } })
    expect(mockExercises).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  test('400 listing unknown exercise ids', async () => {
    mockExercises.mockResolvedValueOnce([{ id: 'ex1', isCore: false }, { id: 'ex2', isCore: false }])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Unknown exercise', data: { invalid: ['ex3'] } })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  test('400 for a core exercise, which the exercise picker excludes', async () => {
    mockExercises.mockResolvedValueOnce([{ id: 'ex1', isCore: false }, { id: 'ex2', isCore: true }, { id: 'ex3', isCore: false }])

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { invalid: ['ex2'] } })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  test('409 once the caller has the maximum number of unarchived workouts', async () => {
    mockCount.mockResolvedValueOnce(CUSTOM_WORKOUT_LIMITS.activeWorkoutsMax)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(mockCreate).not.toHaveBeenCalled()
  })

  test('500 with a structured log when the write fails', async () => {
    const failure = new Error('db down')
    mockCreate.mockRejectedValueOnce(failure)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to create workout' })
    expect(logger.error).toHaveBeenCalledWith({ err: failure, route: 'POST /api/standalone-workouts' }, expect.any(String))
  })
})
