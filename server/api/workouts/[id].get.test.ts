import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './[id].get'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockFindUniqueSession = (prisma as typeof prisma).workoutSession.findUnique as ReturnType<typeof vi.fn>
const mockFindFirstDay = (prisma as typeof prisma).programDay.findFirst as ReturnType<typeof vi.fn>
const mockFindManyExercise = (prisma as typeof prisma).exercise.findMany as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

function makeEvent(id = 'ws001') {
  mockGetRouterParam.mockReturnValue(id)
  return {
    path: `/api/workouts/${id}`,
    context: { userId: 'user001' },
  }
}

const mockUserProgram = {
  id: 'up001',
  programId: 'prog001',
}

const mockSession = {
  id: 'ws001',
  userId: 'user001',
  userProgramId: 'up001',
  weekNumber: 1,
  dayNumber: 2,
  status: 'IN_PROGRESS',
  completedSets: [],
  workoutExerciseSwaps: [],
  workoutExerciseSkips: [],
  coreWorkout: null,
  userProgram: mockUserProgram,
}

const mockDay = {
  id: 'day001',
  dayNumber: 2,
  exerciseGroups: [],
}

describe('GET /api/workouts/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCreateError.mockImplementation((opts: { statusCode: number; statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number; statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
  })

  test('returns session and day template on success', async () => {
    mockFindUniqueSession.mockResolvedValueOnce(mockSession)
    mockFindFirstDay.mockResolvedValueOnce(mockDay)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: unknown; day: unknown }>)(event)

    expect(result.session).toEqual(mockSession)
    expect(result.day).toEqual(mockDay)
  })

  test('queries session with completedSets and userProgram includes', async () => {
    mockFindUniqueSession.mockResolvedValueOnce(mockSession)
    mockFindFirstDay.mockResolvedValueOnce(mockDay)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockFindUniqueSession).toHaveBeenCalledWith({
      where: { id: 'ws001' },
      include: {
        completedSets: true,
        rating: { select: { value: true, comment: true, updatedAt: true } },
        workoutExerciseSwaps: true,
        workoutExerciseSkips: true,
        userProgram: true,
        coreWorkout: {
          include: {
            sourceStandaloneWorkout: { select: { id: true, slug: true, name: true } },
            exercises: {
              orderBy: { order: 'asc' },
              include: { exercise: { select: { id: true, name: true } } },
            },
          },
        },
      },
    })
  })

  test('queries program day using session position and program ID', async () => {
    mockFindUniqueSession.mockResolvedValueOnce(mockSession)
    mockFindFirstDay.mockResolvedValueOnce(mockDay)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockFindFirstDay).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          programWeek: {
            programId: 'prog001',
            weekNumber: 1,
          },
          dayNumber: 2,
        },
      }),
    )
  })

  test('throws 400 when session ID is missing', async () => {
    const event = makeEvent(undefined as unknown as string)
    mockGetRouterParam.mockReturnValue(undefined)

    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
  })

  test('throws 400 when session ID is whitespace only', async () => {
    const event = makeEvent('   ')
    mockGetRouterParam.mockReturnValue('   ')

    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
  })

  test('throws 404 when session does not exist', async () => {
    mockFindUniqueSession.mockResolvedValueOnce(null)

    const event = makeEvent('ws999')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
  })

  test('throws 404 when session belongs to a different user', async () => {
    mockFindUniqueSession.mockResolvedValueOnce({ ...mockSession, userId: 'other-user' })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Not Found' })
  })

  test('throws 500 when program day is not found for session position', async () => {
    mockFindUniqueSession.mockResolvedValueOnce(mockSession)
    mockFindFirstDay.mockResolvedValueOnce(null)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Program day not found for session position' })
  })

  test('throws 500 on unexpected database error and logs it', async () => {
    const dbError = new Error('connection reset')
    mockFindUniqueSession.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch workout session' })

    expect(logger.error).toHaveBeenCalledWith({ err: dbError, route: 'GET /api/workouts/:id' }, '[GET /api/workouts/:id] Failed to fetch workout session')
    consoleSpy.mockRestore()
  })

  test('re-throws H3 errors without wrapping as 500', async () => {
    const h3Error = new Error('Session not found') as Error & { statusCode: number; statusMessage: string }
    h3Error.statusCode = 404
    h3Error.statusMessage = 'Session not found'
    mockFindUniqueSession.mockRejectedValueOnce(h3Error)

    const event = makeEvent()
    const thrown = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(404)
    expect(mockCreateError).not.toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500 }),
    )
  })

  test('works for completed sessions as well as in-progress ones', async () => {
    const completedSession = { ...mockSession, status: 'COMPLETED', completedAt: new Date() }
    mockFindUniqueSession.mockResolvedValueOnce(completedSession)
    mockFindFirstDay.mockResolvedValueOnce(mockDay)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: unknown; day: unknown }>)(event)

    expect(result.session).toEqual(completedSession)
    expect(result.day).toEqual(mockDay)
  })

  test('embeds loadType on day exercises and on swap replacements, so bodyweight sets hide weight', async () => {
    const sessionWithSwap = {
      ...mockSession,
      workoutExerciseSwaps: [
        { id: 'wes001', workoutSessionId: 'ws001', programExerciseId: 'pe001', replacementExerciseId: 'ex-pushups' },
      ],
    }
    mockFindUniqueSession.mockResolvedValueOnce(sessionWithSwap)
    mockFindFirstDay.mockResolvedValueOnce(mockDay)
    mockFindManyExercise.mockResolvedValueOnce([])

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    const dayArgs = mockFindFirstDay.mock.calls[0]![0]
    expect(dayArgs.include.exerciseGroups.include.exercises.include.exercise)
      .toEqual({ select: { id: true, name: true, description: true, loadType: true } })
    expect(mockFindManyExercise).toHaveBeenCalledWith(expect.objectContaining({
      select: { id: true, name: true, description: true, loadType: true },
    }))
  })

  test('rewrites exercise data when a workout exercise swap exists for a program exercise', async () => {
    const mockReplacementExercise = { id: 'ex-replacement', name: 'Incline Dumbbell Press', description: 'Targets upper chest' }

    const sessionWithSwap = {
      ...mockSession,
      workoutExerciseSwaps: [
        { id: 'wes001', workoutSessionId: 'ws001', programExerciseId: 'pe001', replacementExerciseId: 'ex-replacement' },
      ],
    }

    const dayWithExercise = {
      id: 'day001',
      dayNumber: 2,
      exerciseGroups: [
        {
          id: 'eg001',
          programDayId: 'day001',
          order: 1,
          exercises: [
            {
              id: 'pe001',
              exerciseGroupId: 'eg001',
              order: 1,
              exercise: { id: 'ex001', name: 'Bench Press', description: null },
              sets: [],
            },
          ],
        },
      ],
    }

    mockFindUniqueSession.mockResolvedValueOnce(sessionWithSwap)
    mockFindFirstDay.mockResolvedValueOnce(dayWithExercise)
    mockFindManyExercise.mockResolvedValueOnce([mockReplacementExercise])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: unknown; day: typeof dayWithExercise }>)(event)

    const returnedExercise = result.day.exerciseGroups[0]!.exercises[0]!.exercise
    expect(returnedExercise).toEqual(mockReplacementExercise)
    expect(returnedExercise.name).toBe('Incline Dumbbell Press')
    expect(returnedExercise.id).toBe('ex-replacement')
  })

  test('filters a skipped exercise out of the day and returns the skips list', async () => {
    const skip = { id: 'skip001', workoutSessionId: 'ws001', programExerciseId: 'pe001', createdAt: new Date() }
    const sessionWithSkip = { ...mockSession, workoutExerciseSkips: [skip] }
    const dayWithExercise = {
      id: 'day001',
      dayNumber: 2,
      exerciseGroups: [
        {
          id: 'eg001',
          programDayId: 'day001',
          order: 1,
          type: 'STANDARD',
          restSeconds: 90,
          exercises: [
            { id: 'pe001', exerciseGroupId: 'eg001', order: 1, exercise: { id: 'ex001', name: 'Bench Press', description: null }, sets: [] },
          ],
        },
      ],
    }

    mockFindUniqueSession.mockResolvedValueOnce(sessionWithSkip)
    mockFindFirstDay.mockResolvedValueOnce(dayWithExercise)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: typeof sessionWithSkip; day: typeof dayWithExercise }>)(event)

    expect(result.day.exerciseGroups).toHaveLength(1)
    expect(result.day.exerciseGroups[0]!.exercises).toHaveLength(0)
    expect(result.session.workoutExerciseSkips).toEqual([skip])
  })

  test('skipping one exercise of a SUPERSET group leaves the partner exercise in place', async () => {
    const skip = { id: 'skip001', workoutSessionId: 'ws001', programExerciseId: 'pe001', createdAt: new Date() }
    const sessionWithSkip = { ...mockSession, workoutExerciseSkips: [skip] }
    const supersetDay = {
      id: 'day001',
      dayNumber: 2,
      exerciseGroups: [
        {
          id: 'eg001',
          programDayId: 'day001',
          order: 1,
          type: 'SUPERSET',
          restSeconds: 60,
          exercises: [
            { id: 'pe001', exerciseGroupId: 'eg001', order: 1, exercise: { id: 'ex001', name: 'Bench Press', description: null }, sets: [] },
            { id: 'pe002', exerciseGroupId: 'eg001', order: 2, exercise: { id: 'ex002', name: 'Bent-Over Row', description: null }, sets: [] },
          ],
        },
      ],
    }

    mockFindUniqueSession.mockResolvedValueOnce(sessionWithSkip)
    mockFindFirstDay.mockResolvedValueOnce(supersetDay)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: unknown; day: typeof supersetDay }>)(event)

    const group = result.day.exerciseGroups[0]!
    expect(group.type).toBe('SUPERSET')
    expect(group.exercises).toHaveLength(1)
    expect(group.exercises[0]!.id).toBe('pe002')
  })

  test('returns the owner\'s rating as session.rating, or null', async () => {
    const rating = { value: 'LIKED', comment: 'Great pump', updatedAt: new Date('2026-07-21T13:00:00Z') }
    mockFindUniqueSession.mockResolvedValueOnce({ ...mockSession, rating })
    mockFindFirstDay.mockResolvedValueOnce(mockDay)

    const event = makeEvent()
    const rated = await (handler as unknown as (e: typeof event) => Promise<{ session: { rating: unknown } }>)(event)
    expect(rated.session.rating).toEqual(rating)

    mockFindUniqueSession.mockResolvedValueOnce({ ...mockSession, rating: null })
    mockFindFirstDay.mockResolvedValueOnce(mockDay)
    const unrated = await (handler as unknown as (e: typeof event) => Promise<{ session: { rating: unknown } }>)(event)
    expect(unrated.session.rating).toBeNull()
  })
})
