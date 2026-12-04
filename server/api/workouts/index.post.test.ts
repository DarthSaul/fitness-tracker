import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './index.post'

const mockTransaction = (prisma as typeof prisma).$transaction as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

// Transaction-scoped mocks (used inside the interactive transaction callback)
const txMocks = {
  findFirstUserProgram: vi.fn(),
  queryRawUnsafe: vi.fn(),
  findFirstSession: vi.fn(),
  findFirstDay: vi.fn(),
  createSession: vi.fn(),
}

function makeEvent() {
  return {
    path: '/api/workouts',
    context: { userId: 'user001' },
    node: { res: { statusCode: 200 } },
  }
}

const mockActiveProgram = {
  id: 'up001',
  userId: 'user001',
  programId: 'prog001',
  isActive: true,
  currentWeek: 1,
  currentDay: 2,
}

const mockLockedProgram = {
  id: 'up001',
  userId: 'user001',
  programId: 'prog001',
  isActive: true,
  currentWeek: 2,
  currentDay: 3,
}

const mockDay = {
  id: 'd1',
  dayNumber: 2,
  name: 'Day 2',
  warmUp: null,
  exerciseGroups: [
    {
      id: 'eg1',
      order: 1,
      type: 'STANDARD',
      exercises: [
        {
          id: 'pe1',
          order: 1,
          exercise: { id: 'ex1', name: 'Bench Press' },
          sets: [{ id: 'es1', setNumber: 1, reps: 8, weight: 60, rpe: null, notes: null }],
        },
      ],
    },
  ],
}

const mockSession = {
  id: 'ws001',
  userId: 'user001',
  userProgramId: 'up001',
  weekNumber: 1,
  dayNumber: 2,
  status: 'IN_PROGRESS',
  startedAt: new Date(),
  completedAt: null,
}

describe('POST /api/workouts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue(null)
    mockCreateError.mockImplementation((opts: { statusCode: number; statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number; statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
    // Interactive transaction: execute the callback with a tx object containing our mocks
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        userProgram: { findFirst: txMocks.findFirstUserProgram },
        workoutSession: { findFirst: txMocks.findFirstSession, create: txMocks.createSession },
        programDay: { findFirst: txMocks.findFirstDay },
        $queryRawUnsafe: txMocks.queryRawUnsafe,
      }
      return fn(tx)
    })
    // Default: $queryRawUnsafe returns the locked program matching mockActiveProgram
    txMocks.queryRawUnsafe.mockResolvedValue([mockActiveProgram])
  })

  test('starts a workout session and returns 201 with session and day', async () => {
    // Pre-lock returns stale position (week 1, day 2); post-lock returns fresh (week 2, day 3)
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.queryRawUnsafe.mockResolvedValueOnce([mockLockedProgram])
    txMocks.findFirstSession.mockResolvedValueOnce(null)

    const lockedDay = { ...mockDay, dayNumber: 3 }
    const lockedSession = { ...mockSession, weekNumber: 2, dayNumber: 3 }
    txMocks.findFirstDay.mockResolvedValueOnce(lockedDay)
    txMocks.createSession.mockResolvedValueOnce(lockedSession)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event) as { session: unknown; day: unknown }

    expect(result.session).toEqual({ ...lockedSession, workoutExerciseSkips: [] })
    expect(result.day).toEqual(lockedDay)
    expect(event.node.res.statusCode).toBe(201)
    expect(txMocks.findFirstSession).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userProgramId: 'up001', status: 'IN_PROGRESS' } }),
    )
    // Assert handler uses locked (fresh) values, not stale pre-lock values
    expect(txMocks.findFirstDay).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          programWeek: { programId: 'prog001', weekNumber: 2 },
          dayNumber: 3,
        },
      }),
    )
    expect(txMocks.createSession).toHaveBeenCalledWith({
      data: {
        userId: 'user001',
        userProgramId: 'up001',
        weekNumber: 2,
        dayNumber: 3,
        status: 'IN_PROGRESS',
      },
    })
  })

  test('embeds each day exercise with its loadType, so bodyweight sets hide weight', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.queryRawUnsafe.mockResolvedValueOnce([mockLockedProgram])
    txMocks.findFirstSession.mockResolvedValueOnce(null)
    txMocks.findFirstDay.mockResolvedValueOnce(mockDay)
    txMocks.createSession.mockResolvedValueOnce(mockSession)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(JSON.stringify(txMocks.findFirstDay.mock.calls[0]![0]))
      .toContain('"exercise":{"select":{"id":true,"name":true,"loadType":true}}')
  })

  test('live session (no body params) is created with status IN_PROGRESS', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.queryRawUnsafe.mockResolvedValueOnce([mockLockedProgram])
    txMocks.findFirstSession.mockResolvedValueOnce(null)
    txMocks.findFirstDay.mockResolvedValueOnce({ ...mockDay, dayNumber: 3 })
    const liveSession = { ...mockSession, weekNumber: 2, dayNumber: 3, status: 'IN_PROGRESS' }
    txMocks.createSession.mockResolvedValueOnce(liveSession)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: { status: string } }>)(event)

    expect(result.session.status).toBe('IN_PROGRESS')
    expect(txMocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'IN_PROGRESS' }) }),
    )
  })

  test('retroactive session (body with weekNumber + dayNumber) is created with status EDITING', async () => {
    ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 1, dayNumber: 1 })
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.queryRawUnsafe.mockResolvedValueOnce([mockLockedProgram])
    // No duplicate at that position
    txMocks.findFirstSession.mockResolvedValueOnce(null)
    const retroDay = { ...mockDay, dayNumber: 1 }
    txMocks.findFirstDay.mockResolvedValueOnce(retroDay)
    const retroSession = { ...mockSession, weekNumber: 1, dayNumber: 1, status: 'EDITING' }
    txMocks.createSession.mockResolvedValueOnce(retroSession)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: { status: string } }>)(event)

    expect(result.session.status).toBe('EDITING')
    expect(txMocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'EDITING' }) }),
    )
  })

  test('throws 400 when no active program', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(null)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'No active program' })
  })

  test('throws 409 when session already in progress', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.findFirstSession.mockResolvedValueOnce(mockSession)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already in progress' })
  })

  test('throws 409 when the current day already has a completed session in this run', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.findFirstSession
      .mockResolvedValueOnce(null) // no IN_PROGRESS session
      .mockResolvedValueOnce({ ...mockSession, status: 'COMPLETED' })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 409, statusMessage: 'This day is already completed' })

    expect(txMocks.findFirstSession).toHaveBeenLastCalledWith({
      where: { userProgramId: 'up001', weekNumber: 1, dayNumber: 2, status: 'COMPLETED' },
    })
    expect(txMocks.createSession).not.toHaveBeenCalled()
  })

  test('throws 500 when program day not found', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.findFirstSession.mockResolvedValueOnce(null)
    txMocks.findFirstDay.mockResolvedValueOnce(null)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: expect.stringContaining('Program day not found') })
  })

  test('throws 409 on concurrent duplicate session (P2002)', async () => {
    const p2002Error = new Error('Unique constraint failed') as Error & { code: string }
    p2002Error.code = 'P2002'
    mockTransaction.mockRejectedValueOnce(p2002Error)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already in progress' })
  })

  test('throws 500 on unexpected error', async () => {
    const dbError = new Error('connection reset')
    txMocks.findFirstUserProgram.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to start workout session' })

    expect(logger.error).toHaveBeenCalledWith({ err: dbError, route: 'POST /api/workouts' }, '[POST /api/workouts] Failed to start workout session')
    consoleSpy.mockRestore()
  })

  test('re-throws H3 errors without wrapping as 500', async () => {
    const h3Error = new Error('No active program') as Error & { statusCode: number; statusMessage: string }
    h3Error.statusCode = 400
    h3Error.statusMessage = 'No active program'
    txMocks.findFirstUserProgram.mockRejectedValueOnce(h3Error)

    const event = makeEvent()
    const thrown = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(400)
    expect(mockCreateError).not.toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500 }),
    )
  })

  test('uses interactive $transaction for atomic check-and-create', async () => {
    txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
    txMocks.findFirstSession.mockResolvedValueOnce(null)
    txMocks.findFirstDay.mockResolvedValueOnce(mockDay)
    txMocks.createSession.mockResolvedValueOnce(mockSession)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockTransaction).toHaveBeenCalledOnce()
    expect(mockTransaction).toHaveBeenCalledWith(expect.any(Function))
  })

  describe('request validation', () => {
    const run = (): Promise<unknown> => (handler as unknown as (e: ReturnType<typeof makeEvent>) => Promise<unknown>)(makeEvent())

    test.each([
      ['only weekNumber', { weekNumber: 1 }],
      ['only dayNumber', { dayNumber: 1 }],
      ['weekNumber with a null dayNumber', { weekNumber: 1, dayNumber: null }],
    ])('throws 400 when %s is provided', async (_label, body) => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue(body)

      await expect(run()).rejects.toMatchObject({
        statusCode: 400,
        statusMessage: 'Both weekNumber and dayNumber must be provided together',
      })
      expect(mockTransaction).not.toHaveBeenCalled()
    })

    test.each([
      ['zero', 0],
      ['negative', -1],
      ['fractional', 1.5],
      ['a string', '1'],
    ])('throws 400 when weekNumber is %s', async (_label, weekNumber) => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber, dayNumber: 1 })

      await expect(run()).rejects.toMatchObject({ statusCode: 400, statusMessage: 'weekNumber must be a positive integer' })
      expect(mockTransaction).not.toHaveBeenCalled()
    })

    test.each([
      ['zero', 0],
      ['negative', -2],
      ['fractional', 2.5],
      ['a string', '1'],
    ])('throws 400 when dayNumber is %s', async (_label, dayNumber) => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 1, dayNumber })

      await expect(run()).rejects.toMatchObject({ statusCode: 400, statusMessage: 'dayNumber must be a positive integer' })
      expect(mockTransaction).not.toHaveBeenCalled()
    })
  })

  describe('program state under the row lock', () => {
    const run = (): Promise<unknown> => (handler as unknown as (e: ReturnType<typeof makeEvent>) => Promise<unknown>)(makeEvent())

    test('throws 400 when the locked program row is gone', async () => {
      txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
      txMocks.queryRawUnsafe.mockResolvedValueOnce([])

      await expect(run()).rejects.toMatchObject({ statusCode: 400, statusMessage: 'No active program' })
      expect(txMocks.createSession).not.toHaveBeenCalled()
    })

    test('throws 400 when the program was deactivated before the lock was taken', async () => {
      txMocks.findFirstUserProgram.mockResolvedValueOnce(mockActiveProgram)
      txMocks.queryRawUnsafe.mockResolvedValueOnce([{ ...mockLockedProgram, isActive: false }])

      await expect(run()).rejects.toMatchObject({ statusCode: 400, statusMessage: 'No active program' })
      expect(txMocks.createSession).not.toHaveBeenCalled()
    })
  })

  describe('retroactive sessions', () => {
    const run = (): Promise<unknown> => (handler as unknown as (e: ReturnType<typeof makeEvent>) => Promise<unknown>)(makeEvent())

    beforeEach(() => {
      txMocks.findFirstUserProgram.mockResolvedValue(mockActiveProgram)
      txMocks.queryRawUnsafe.mockResolvedValue([mockLockedProgram]) // week 2, day 3
    })

    test('throws 400 for a week after the current position', async () => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 3, dayNumber: 1 })

      await expect(run()).rejects.toMatchObject({
        statusCode: 400,
        statusMessage: 'Cannot create a session ahead of current program position',
      })
      expect(txMocks.createSession).not.toHaveBeenCalled()
    })

    test('throws 400 for a later day in the current week', async () => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 2, dayNumber: 4 })

      await expect(run()).rejects.toMatchObject({
        statusCode: 400,
        statusMessage: 'Cannot create a session ahead of current program position',
      })
      expect(txMocks.createSession).not.toHaveBeenCalled()
    })

    test('allows the current position itself', async () => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 2, dayNumber: 3 })
      txMocks.findFirstSession.mockResolvedValueOnce(null)
      txMocks.findFirstDay.mockResolvedValueOnce(mockDay)
      txMocks.createSession.mockResolvedValueOnce({ ...mockSession, weekNumber: 2, dayNumber: 3, status: 'EDITING' })

      const result = await run() as { session: { status: string } }

      expect(result.session.status).toBe('EDITING')
    })

    test('allows an earlier week even when its day number is higher than the current day', async () => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 1, dayNumber: 5 })
      txMocks.findFirstSession.mockResolvedValueOnce(null)
      txMocks.findFirstDay.mockResolvedValueOnce(mockDay)
      txMocks.createSession.mockResolvedValueOnce({ ...mockSession, weekNumber: 1, dayNumber: 5, status: 'EDITING' })

      await run()

      expect(txMocks.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ weekNumber: 1, dayNumber: 5 }) }),
      )
    })

    test('throws 409 when a session already exists at the requested position', async () => {
      ;(readBody as ReturnType<typeof vi.fn>).mockResolvedValue({ weekNumber: 1, dayNumber: 1 })
      txMocks.findFirstSession.mockResolvedValueOnce(mockSession)

      await expect(run()).rejects.toMatchObject({
        statusCode: 409,
        statusMessage: 'A session already exists for this week and day',
      })
      expect(txMocks.findFirstSession).toHaveBeenCalledWith({
        where: { userProgramId: 'up001', weekNumber: 1, dayNumber: 1 },
      })
      expect(txMocks.createSession).not.toHaveBeenCalled()
    })
  })
})
