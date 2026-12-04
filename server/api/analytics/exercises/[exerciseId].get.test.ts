import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './[exerciseId].get'

// prisma.exercise exists in the global stub (vitest.setup.ts). Cast through
// unknown so TypeScript resolves the mock type without needing to import Prisma.
const mockFindUniqueExercise = (prisma as unknown as { exercise: { findUnique: ReturnType<typeof vi.fn> } }).exercise.findUnique as ReturnType<typeof vi.fn>
const mockFindManyCompletedSets = (prisma as typeof prisma).completedSet.findMany as ReturnType<typeof vi.fn>
const mockFindManyStandaloneSets = (prisma as typeof prisma).standaloneCompletedSet.findMany as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

function makeEvent(exerciseId = 'ex001') {
  mockGetRouterParam.mockReturnValue(exerciseId)
  return {
    path: `/api/analytics/exercises/${exerciseId}`,
    context: { userId: 'user001' },
  }
}

const mockExercise = { id: 'ex001', name: 'Bench Press' }

function makeCompletedSet(overrides: {
  id?: string
  reps?: number | null
  weight?: number | null
  workoutSessionId?: string
  completedAt?: Date | null
  weekNumber?: number
  dayNumber?: number
} = {}) {
  const {
    id = 'cs001',
    reps = 10,
    weight = 135,
    workoutSessionId = 'ws001',
    completedAt = new Date('2026-03-20T12:00:00.000Z'),
    weekNumber = 1,
    dayNumber = 1,
  } = overrides
  return {
    id,
    reps,
    weight,
    workoutSession: { id: workoutSessionId, completedAt, weekNumber, dayNumber },
  }
}

function makeStandaloneSet(overrides: {
  id?: string
  reps?: number | null
  weight?: number | null
  sessionId?: string
  completedAt?: Date | null
  workoutName?: string | null
  category?: string
} = {}): {
  id: string
  reps: number | null
  weight: number | null
  session: {
    id: string
    completedAt: Date | null
    standaloneWorkout: { name: string | null; category: string }
  }
} {
  const {
    id = 'scs001',
    reps = 12,
    weight = 25,
    sessionId = 'sws001',
    completedAt = new Date('2026-08-05T12:00:00.000Z'),
    workoutName = 'Arms Blast',
    category = 'ARMS',
  } = overrides
  return {
    id,
    reps,
    weight,
    session: { id: sessionId, completedAt, standaloneWorkout: { name: workoutName, category } },
  }
}

describe('GET /api/analytics/exercises/:exerciseId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // Default: no standalone history. Tests exercising the standalone path
    // override with mockResolvedValueOnce, which takes precedence.
    mockFindManyStandaloneSets.mockResolvedValue([])
    mockCreateError.mockImplementation((opts: { statusCode: number; statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number; statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
  })

  test('returns 400 when exerciseId param is missing', async () => {
    // Set the mock AFTER makeEvent so we override what makeEvent sets
    const event = { path: '/api/analytics/exercises/', context: { userId: 'user001' } }
    mockGetRouterParam.mockReturnValue(undefined)

    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'exerciseId is required' })
  })

  test('returns 404 when exercise does not exist', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(null)

    const event = makeEvent('ex-missing')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Exercise not found' })
  })

  test('returns exercise and empty history when no completed sessions exist for that exercise', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      exercise: typeof mockExercise
      history: unknown[]
    }>)(event)

    expect(result.exercise).toEqual(mockExercise)
    expect(result.history).toEqual([])
  })

  test('returns correct history shape for a single session with one set', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: 10, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      exercise: { id: string; name: string }
      history: {
        sessionId: string
        completedAt: string
        type: 'PROGRAM' | 'STANDALONE'
        weekNumber: number | null
        dayNumber: number | null
        workoutLabel: string | null
        sets: { reps: number | null; weight: number | null; e1rm: number | null }[]
        bestE1rm: number | null
        totalVolume: number | null
      }[]
    }>)(event)

    expect(result.history).toHaveLength(1)
    const entry = result.history[0]!
    expect(entry.sessionId).toBe('ws001')
    expect(entry.type).toBe('PROGRAM')
    expect(entry.weekNumber).toBe(1)
    expect(entry.dayNumber).toBe(1)
    expect(entry.workoutLabel).toBeNull()
    expect(entry.sets).toHaveLength(1)
    expect(entry.sets[0]).toMatchObject({ reps: 10, weight: 135 })
  })

  test('history is ordered oldest to newest (ascending completedAt)', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    // Prisma returns them ordered asc already; the route preserves insertion order.
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ workoutSessionId: 'ws001', completedAt: new Date('2026-03-10T12:00:00.000Z') }),
      makeCompletedSet({ workoutSessionId: 'ws002', completedAt: new Date('2026-03-20T12:00:00.000Z') }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sessionId: string; completedAt: string }[]
    }>)(event)

    expect(result.history[0]!.sessionId).toBe('ws001')
    expect(result.history[1]!.sessionId).toBe('ws002')
    expect(result.history[0]!.completedAt < result.history[1]!.completedAt).toBe(true)
  })

  test('completedSets query matches both prescribed and extra sets for the exercise in COMPLETED sessions', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])

    const event = makeEvent('ex001')
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    // The OR is the regression guard: extra sets carry programExerciseId with no
    // exerciseSet, and used to be silently dropped from the trend.
    expect(mockFindManyCompletedSets).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          workoutSession: { userId: 'user001', status: 'COMPLETED' },
          OR: [
            { exerciseSet: { programExercise: { exerciseId: 'ex001' } } },
            { programExercise: { exerciseId: 'ex001' } },
          ],
        },
      }),
    )
  })

  test('standaloneCompletedSets query filters by exerciseId and COMPLETED sessions', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])

    const event = makeEvent('ex001')
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockFindManyStandaloneSets).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          session: { userId: 'user001', status: 'COMPLETED' },
          set: { standaloneWorkoutExercise: { exerciseId: 'ex001' } },
        },
      }),
    )
  })

  test('includes standalone sessions with type STANDALONE, null week/day, and workoutLabel', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ reps: 12, weight: 25, workoutName: 'Arms Blast' }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: {
        sessionId: string
        type: string
        weekNumber: number | null
        dayNumber: number | null
        workoutLabel: string | null
        sets: { reps: number | null; weight: number | null; e1rm: number | null }[]
      }[]
    }>)(event)

    expect(result.history).toHaveLength(1)
    const entry = result.history[0]!
    expect(entry.sessionId).toBe('sws001')
    expect(entry.type).toBe('STANDALONE')
    expect(entry.weekNumber).toBeNull()
    expect(entry.dayNumber).toBeNull()
    expect(entry.workoutLabel).toBe('Arms Blast')
    expect(entry.sets[0]).toMatchObject({ reps: 12, weight: 25 })
  })

  test('workoutLabel falls back to category when the standalone workout has no name', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ workoutName: null, category: 'ARMS' }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { workoutLabel: string | null }[]
    }>)(event)

    expect(result.history[0]!.workoutLabel).toBe('ARMS')
  })

  test('merges program and standalone history ordered by completedAt ascending', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ workoutSessionId: 'ws001', completedAt: new Date('2026-03-10T12:00:00.000Z') }),
      makeCompletedSet({ workoutSessionId: 'ws002', completedAt: new Date('2026-08-10T12:00:00.000Z') }),
    ])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ sessionId: 'sws001', completedAt: new Date('2026-08-05T12:00:00.000Z') }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sessionId: string; type: string }[]
    }>)(event)

    expect(result.history.map((h) => h.sessionId)).toEqual(['ws001', 'sws001', 'ws002'])
    expect(result.history.map((h) => h.type)).toEqual(['PROGRAM', 'STANDALONE', 'PROGRAM'])
  })

  test('e1RM and volume are computed for standalone sets like program sets', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ id: 'scs001', reps: 10, weight: 30 }),
      makeStandaloneSet({ id: 'scs002', reps: 8, weight: 35 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestE1rm: number | null; totalVolume: number | null; sets: unknown[] }[]
    }>)(event)

    expect(result.history).toHaveLength(1)
    expect(result.history[0]!.sets).toHaveLength(2)
    // best e1rm: max(30*(1+10/30)=40, 35*(1+8/30)≈44.33)
    expect(result.history[0]!.bestE1rm).toBeCloseTo(35 * (1 + 8 / 30))
    expect(result.history[0]!.totalVolume).toBe(10 * 30 + 8 * 35)
  })

  test('skips standalone sets whose session completedAt is null', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ id: 'scs001', sessionId: 'sws001', completedAt: null }),
      makeStandaloneSet({ id: 'scs002', sessionId: 'sws002' }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sessionId: string }[]
    }>)(event)

    expect(result.history).toHaveLength(1)
    expect(result.history[0]!.sessionId).toBe('sws002')
  })

  test('throws 500 and logs error when standaloneCompletedSet.findMany fails', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    const dbError = new Error('query timeout')
    mockFindManyStandaloneSets.mockRejectedValueOnce(dbError)

    const event = makeEvent('ex001')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch exercise history' })

    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'GET /api/analytics/exercises/:exerciseId', exerciseId: 'ex001' },
      'Failed to fetch exercise history',
    )
  })

  test('e1RM is computed correctly using Epley formula: weight * (1 + reps / 30)', async () => {
    // 135 * (1 + 10 / 30) = 135 * 1.3333... = 180
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: 10, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sets: { e1rm: number | null }[] }[]
    }>)(event)

    const e1rm = result.history[0]!.sets[0]!.e1rm!
    expect(e1rm).toBeCloseTo(135 * (1 + 10 / 30))
  })

  test('e1RM is null when reps is null', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: null, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sets: { e1rm: number | null }[] }[]
    }>)(event)

    expect(result.history[0]!.sets[0]!.e1rm).toBeNull()
  })

  test('e1RM is null when weight is null', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: 10, weight: null }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sets: { e1rm: number | null }[] }[]
    }>)(event)

    expect(result.history[0]!.sets[0]!.e1rm).toBeNull()
  })

  test('e1RM is null when reps is zero', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: 0, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sets: { e1rm: number | null }[] }[]
    }>)(event)

    expect(result.history[0]!.sets[0]!.e1rm).toBeNull()
  })

  test('bestE1rm is the max e1RM across all sets in a session', async () => {
    // Set 1: 5 × 135 → e1rm = 135 * (1 + 5/30) = 157.5
    // Set 2: 10 × 135 → e1rm = 135 * (1 + 10/30) = 180
    // bestE1rm should be 180
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', reps: 5, weight: 135 }),
      makeCompletedSet({ id: 'cs002', reps: 10, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestE1rm: number | null }[]
    }>)(event)

    expect(result.history[0]!.bestE1rm).toBeCloseTo(135 * (1 + 10 / 30))
  })

  test('bestE1rm is null when all sets have null reps or weight', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: null, weight: null }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestE1rm: number | null }[]
    }>)(event)

    expect(result.history[0]!.bestE1rm).toBeNull()
  })

  test('returns the exercise loadType so the client can pick the trend metric', async () => {
    const bodyweight = { id: 'ex001', name: 'Pushups', loadType: 'BODYWEIGHT' }
    mockFindUniqueExercise.mockResolvedValueOnce(bodyweight)
    mockFindManyCompletedSets.mockResolvedValueOnce([])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      exercise: { id: string; name: string; loadType: string }
    }>)(event)

    expect(mockFindUniqueExercise).toHaveBeenCalledWith(expect.objectContaining({
      select: { id: true, name: true, loadType: true },
    }))
    expect(result.exercise).toEqual(bodyweight)
  })

  test('bestReps is the most reps in a single set, weight or not', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', reps: 12, weight: null }),
      makeCompletedSet({ id: 'cs002', reps: 15, weight: null }),
      makeCompletedSet({ id: 'cs003', reps: null, weight: null }),
      makeCompletedSet({ id: 'cs004', reps: 9, weight: null }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestReps: number | null; bestE1rm: number | null }[]
    }>)(event)

    expect(result.history[0]!.bestReps).toBe(15)
    expect(result.history[0]!.bestE1rm).toBeNull()
  })

  test('bestReps covers standalone sets too', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([])
    mockFindManyStandaloneSets.mockResolvedValueOnce([
      makeStandaloneSet({ id: 'scs001', reps: 20, weight: null }),
      makeStandaloneSet({ id: 'scs002', reps: 22, weight: null }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestReps: number | null }[]
    }>)(event)

    expect(result.history[0]!.bestReps).toBe(22)
  })

  test('bestReps is null when no set in the session has reps', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: null, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { bestReps: number | null }[]
    }>)(event)

    expect(result.history[0]!.bestReps).toBeNull()
  })

  test('totalVolume sums reps × weight per session', async () => {
    // 10 × 135 = 1350, 8 × 155 = 1240 → 2590
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', reps: 10, weight: 135 }),
      makeCompletedSet({ id: 'cs002', reps: 8, weight: 155 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { totalVolume: number | null }[]
    }>)(event)

    expect(result.history[0]!.totalVolume).toBe(2590)
  })

  test('totalVolume is null when all sets have null reps and weight', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ reps: null, weight: null }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { totalVolume: number | null }[]
    }>)(event)

    expect(result.history[0]!.totalVolume).toBeNull()
  })

  test('totalVolume skips individual sets where reps or weight is null', async () => {
    // Set 1: null reps — skipped
    // Set 2: 10 × 100 = 1000
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', reps: null, weight: 135 }),
      makeCompletedSet({ id: 'cs002', reps: 10, weight: 100 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { totalVolume: number | null }[]
    }>)(event)

    expect(result.history[0]!.totalVolume).toBe(1000)
  })

  test('groups sets into separate history entries per session', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', workoutSessionId: 'ws001', completedAt: new Date('2026-03-20T12:00:00.000Z') }),
      makeCompletedSet({ id: 'cs002', workoutSessionId: 'ws001', completedAt: new Date('2026-03-20T12:00:00.000Z') }),
      makeCompletedSet({ id: 'cs003', workoutSessionId: 'ws002', completedAt: new Date('2026-03-24T12:00:00.000Z') }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sessionId: string; sets: unknown[] }[]
    }>)(event)

    expect(result.history).toHaveLength(2)
    const ws001 = result.history.find((h) => h.sessionId === 'ws001')
    const ws002 = result.history.find((h) => h.sessionId === 'ws002')
    expect(ws001?.sets).toHaveLength(2)
    expect(ws002?.sets).toHaveLength(1)
  })

  test('throws 500 and logs error when exercise.findUnique fails', async () => {
    const dbError = new Error('connection reset')
    mockFindUniqueExercise.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent('ex001')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch exercise history' })

    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'GET /api/analytics/exercises/:exerciseId', exerciseId: 'ex001' },
      'Failed to fetch exercise history',
    )
    consoleSpy.mockRestore()
  })

  test('throws 500 and logs error when completedSet.findMany fails', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    const dbError = new Error('query timeout')
    mockFindManyCompletedSets.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent('ex001')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch exercise history' })

    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'GET /api/analytics/exercises/:exerciseId', exerciseId: 'ex001' },
      'Failed to fetch exercise history',
    )
    consoleSpy.mockRestore()
  })

  test('skips completed sets where workoutSession.completedAt is null (no crash, row not counted)', async () => {
    mockFindUniqueExercise.mockResolvedValueOnce(mockExercise)
    mockFindManyCompletedSets.mockResolvedValueOnce([
      makeCompletedSet({ id: 'cs001', completedAt: null }),
      makeCompletedSet({ id: 'cs002', reps: 10, weight: 135 }),
    ])

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{
      history: { sessionId: string; sets: unknown[] }[]
    }>)(event)

    // Only the set with a valid completedAt is included
    expect(result.history).toHaveLength(1)
    expect(result.history[0]!.sets).toHaveLength(1)
  })

  test('re-throws H3 errors without wrapping as 500', async () => {
    const h3Error = new Error('Exercise not found') as Error & { statusCode: number; statusMessage: string }
    h3Error.statusCode = 404
    h3Error.statusMessage = 'Exercise not found'
    mockFindUniqueExercise.mockRejectedValueOnce(h3Error)

    const event = makeEvent()
    const thrown = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(404)
    expect(mockCreateError).not.toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500 }),
    )
  })
})
