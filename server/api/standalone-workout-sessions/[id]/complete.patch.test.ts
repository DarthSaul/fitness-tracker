/**
 * Tests for server/api/standalone-workout-sessions/[id]/complete.patch.ts
 *
 * Coverage strategy:
 *  - Happy path: no body -> completedAt defaults to now
 *  - Happy path: explicit past completedAt is honored
 *  - Validation: explicit completedAt: null is rejected with 400
 *  - Validation: a primitive JSON body is treated as "no completedAt" (now)
 *  - Validation: 400 missing id, 400 invalid completedAt, 400 future
 *    completedAt
 *  - Not found: 404 when the conditional update matches nothing and the row
 *    is gone
 *  - Ownership: 404 when session belongs to a different user
 *  - Conflict: 409 when session already completed
 *  - Concurrency (regression): a concurrent deletion maps to 404, not 500
 *  - Concurrency (regression): two racing completions -> exactly one wins, the
 *    loser gets 409 and completedAt is written only once (no lost update)
 *  - Error propagation: 500 on unexpected error, logs via logger.error
 *  - H3 error pass-through: re-throws an H3 error without wrapping it as 500
 *
 * The completion is a single conditional `updateMany`
 * (`where: { id, userId, status: { not: 'COMPLETED' } }`) that revalidates the
 * row at write time, followed by a `findUnique` — either to build the response
 * (on count 1) or to map the failure reason (on count 0).
 */
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import handler from './complete.patch'

const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockFindUnique = (prisma as typeof prisma).standaloneWorkoutSession.findUnique as ReturnType<typeof vi.fn>
const mockUpdateMany = (prisma as typeof prisma).standaloneWorkoutSession.updateMany as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

function makeEvent(id = 'sws001') {
  mockGetRouterParam.mockReturnValue(id)
  return { path: `/api/standalone-workout-sessions/${id}/complete`, context: { userId: 'user001' } }
}

const mockSession = { id: 'sws001', userId: 'user001', status: 'IN_PROGRESS' }
const mockUpdatedSession = { ...mockSession, status: 'COMPLETED', completedAt: new Date() }

describe('PATCH /api/standalone-workout-sessions/:id/complete', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockReadBody.mockResolvedValue(undefined)
    mockCreateError.mockImplementation((opts: { statusCode: number; statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number; statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  test('defaults completedAt to now when no body is provided', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'))
    mockUpdateMany.mockResolvedValueOnce({ count: 1 })
    mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<{ session: unknown }>)(event)

    expect(result).toEqual({ session: mockUpdatedSession })
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'sws001', userId: 'user001', status: { not: 'COMPLETED' } },
      data: { status: 'COMPLETED', completedAt: new Date('2026-07-20T12:00:00Z') },
    })
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { id: 'sws001' } })
  })

  test('honors an explicit past completedAt', async () => {
    const completedAt = '2026-07-01T09:00:00Z'
    mockReadBody.mockResolvedValueOnce({ completedAt })
    mockUpdateMany.mockResolvedValueOnce({ count: 1 })
    mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'sws001', userId: 'user001', status: { not: 'COMPLETED' } },
      data: { status: 'COMPLETED', completedAt: new Date(completedAt) },
    })
  })

  test('rejects completing with an explicit null completedAt (400)', async () => {
    mockReadBody.mockResolvedValueOnce({ completedAt: null })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: 'completedAt cannot be null when completing a session',
    })

    expect(mockUpdateMany).not.toHaveBeenCalled()
    expect(mockFindUnique).not.toHaveBeenCalled()
  })

  test('treats a primitive JSON body as no completedAt (defaults to now)', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'))
    mockReadBody.mockResolvedValueOnce('just a string')
    mockUpdateMany.mockResolvedValueOnce({ count: 1 })
    mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

    const event = makeEvent()
    await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'sws001', userId: 'user001', status: { not: 'COMPLETED' } },
      data: { status: 'COMPLETED', completedAt: new Date('2026-07-20T12:00:00Z') },
    })
  })

  test('throws 400 when id param is missing', async () => {
    const event = makeEvent(undefined as unknown as string)
    mockGetRouterParam.mockReturnValue(undefined)

    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
  })

  test('throws 400 when id param is whitespace only', async () => {
    mockGetRouterParam.mockReturnValue('   ')
    const event = makeEvent('   ')

    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
  })

  test('throws 400 when completedAt is not a valid date', async () => {
    mockReadBody.mockResolvedValueOnce({ completedAt: 'not-a-date' })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Invalid completedAt date' })
  })

  test('throws 400 when completedAt is in the future', async () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    mockReadBody.mockResolvedValueOnce({ completedAt: future })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 400, statusMessage: 'completedAt cannot be in the future' })
  })

  test('throws 404 when session does not exist', async () => {
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUnique.mockResolvedValueOnce(null)

    const event = makeEvent('sws999')
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
  })

  test('throws the same 404 when session belongs to a different user', async () => {
    // Identical message to the missing-session case so callers cannot
    // distinguish "does not exist" from "not yours".
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUnique.mockResolvedValueOnce({ userId: 'other-user' })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
  })

  test('throws 409 when session is already completed', async () => {
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUnique.mockResolvedValueOnce({ userId: 'user001' })

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already completed' })
  })

  test('maps a concurrent deletion to 404, not 500 (regression)', async () => {
    // The row is deleted after validation: the conditional update matches
    // nothing (count 0) and the re-read finds it gone. This must surface as a
    // clean 404 — never a P2025-driven 500 — and must not log a server error.
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUnique.mockResolvedValueOnce(null)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })

    expect(logger.error).not.toHaveBeenCalled()
  })

  test('two racing completions: one wins, the other 409s without overwriting completedAt (regression)', async () => {
    // A single shared row mutated by whichever conditional update matches
    // first, emulating the DB. The second completion must not overwrite
    // completedAt: it matches zero rows and maps to 409.
    const row = { id: 'sws001', userId: 'user001', status: 'IN_PROGRESS', completedAt: null as Date | null }

    mockUpdateMany.mockImplementation(
      async (args: { data: { completedAt: Date } }) => {
        if (row.status !== 'COMPLETED') {
          row.status = 'COMPLETED'
          row.completedAt = args.data.completedAt
          return { count: 1 }
        }
        return { count: 0 }
      },
    )
    mockFindUnique.mockImplementation(async () => ({ ...row }))

    const event = makeEvent()
    const run = () => (handler as unknown as (e: typeof event) => Promise<{ session: unknown }>)(event)
    const results = await Promise.allSettled([run(), run()])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')

    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
      statusMessage: 'Session already completed',
    })
    // completedAt was set exactly once — the loser never overwrote it.
    expect(mockUpdateMany).toHaveBeenCalledTimes(2)
    expect(row.completedAt).not.toBeNull()
  })

  test('throws 500 and logs on unexpected error', async () => {
    const dbError = new Error('connection reset')
    mockUpdateMany.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to complete standalone workout session' })

    expect(logger.error).toHaveBeenCalledWith(
      { err: dbError, route: 'PATCH /api/standalone-workout-sessions/:id/complete' },
      '[PATCH /api/standalone-workout-sessions/:id/complete] Failed to complete session',
    )
    consoleSpy.mockRestore()
  })

  test('re-throws an H3 error without wrapping it as 500', async () => {
    const h3Error = new Error('Session not found') as Error & { statusCode: number; statusMessage: string }
    h3Error.statusCode = 404
    h3Error.statusMessage = 'Session not found'
    mockUpdateMany.mockRejectedValueOnce(h3Error)

    const event = makeEvent()
    const thrown = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(404)
    expect(mockCreateError).not.toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 500 }),
    )
  })

  describe('unfinished-workout reminder', () => {
    const mockDismiss = dismissUnfinishedReminder as ReturnType<typeof vi.fn>

    test('dismissed for the caller once the session completes', async () => {
      mockUpdateMany.mockResolvedValueOnce({ count: 1 })
      mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

      const event = makeEvent()
      await (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

      expect(mockDismiss).toHaveBeenCalledWith('user001', 'sws001')
    })

    test('not touched when nothing was completed', async () => {
      mockUpdateMany.mockResolvedValueOnce({ count: 0 })
      mockFindUnique.mockResolvedValueOnce(null)

      const event = makeEvent()
      await expect((handler as unknown as (e: typeof event) => Promise<unknown>)(event)).rejects.toMatchObject({ statusCode: 404 })
      expect(mockDismiss).not.toHaveBeenCalled()
    })

    test('best-effort: a failed dismiss is logged and the completion still succeeds (the sweep catches it)', async () => {
      mockUpdateMany.mockResolvedValueOnce({ count: 1 })
      mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)
      const err = new Error('db blip')
      mockDismiss.mockReturnValueOnce(Promise.reject(err))

      const event = makeEvent()
      await expect((handler as unknown as (e: typeof event) => Promise<unknown>)(event)).resolves.toEqual({ session: mockUpdatedSession })
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ err, route: 'PATCH /api/standalone-workout-sessions/:id/complete' }),
        expect.any(String),
      )
    })
  })
})

describe('PATCH /api/standalone-workout-sessions/:id/complete: freestyle sessions', () => {
  const mockFindFreestyle = (prisma as typeof prisma).standaloneWorkoutSession.findFirst as ReturnType<typeof vi.fn>
  const mockTransaction = (prisma as typeof prisma).$transaction as ReturnType<typeof vi.fn>
  const tx = {
    $queryRaw: vi.fn(),
    standaloneWorkoutSession: { findUnique: vi.fn(), update: vi.fn() },
    standaloneCompletedSet: { findMany: vi.fn() },
    standaloneWorkout: { count: vi.fn(), update: vi.fn() },
    standaloneWorkoutSet: { update: vi.fn() },
  }
  const completed = { id: 'sws001', userId: 'user001', standaloneWorkoutId: 'draft1', status: 'COMPLETED' }
  const call = (event: ReturnType<typeof makeEvent>) => (handler as unknown as (e: typeof event) => Promise<{ session: unknown }>)(event)
  let sessionState: { userId: string, status: string } | null

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
    sessionState = { userId: 'user001', status: 'IN_PROGRESS' }
    mockReadBody.mockResolvedValue({ keep: true })
    mockFindFreestyle.mockResolvedValue({ id: 'sws001' })
    mockTransaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx))
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockImplementation(async () => sessionState)
    tx.standaloneWorkoutSession.update.mockResolvedValue(completed)
    tx.standaloneCompletedSet.findMany.mockResolvedValue([
      { standaloneWorkoutSetId: 't1', reps: 8, weight: 60 },
      { standaloneWorkoutSetId: 't2', reps: 0, weight: 2500 },
      { standaloneWorkoutSetId: null, reps: 10, weight: null },
    ])
    tx.standaloneWorkout.count.mockResolvedValue(3)
  })

  afterEach(() => {
    mockFindFreestyle.mockReset()
    mockTransaction.mockReset()
  })

  test('keep=true clears isDraft, copies each logged set onto its template set, and completes the session', async () => {
    mockReadBody.mockResolvedValueOnce({ keep: true, name: '  Hotel gym  ' })

    await expect(call(makeEvent())).resolves.toEqual({ session: completed })

    expect(mockFindFreestyle).toHaveBeenCalledWith({
      where: { id: 'sws001', userId: 'user001', standaloneWorkout: { isDraft: true } },
      select: { id: true },
    })
    // Locked under the caller's id, inside the transaction.
    expect(tx.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['sws001', 'user001'])
    // Only kept workouts count toward the cap, never drafts.
    expect(tx.standaloneWorkout.count).toHaveBeenCalledWith({ where: { ownerId: 'user001', archivedAt: null, isDraft: false } })
    // Logged values become the prescription; out-of-range ones are dropped and ad-hoc sets skipped.
    expect(tx.standaloneWorkoutSet.update.mock.calls).toEqual([
      [{ where: { id: 't1' }, data: { reps: 8, weight: 60 } }],
      [{ where: { id: 't2' }, data: { reps: null, weight: null } }],
    ])
    expect(tx.standaloneWorkout.update).toHaveBeenCalledWith({ where: { id: 'draft1' }, data: { isDraft: false, name: 'Hotel gym' } })
    expect(tx.standaloneWorkoutSession.update).toHaveBeenCalledWith({
      where: { id: 'sws001' },
      data: { status: 'COMPLETED', completedAt: new Date('2026-12-01T12:00:00Z') },
    })
    // Never the plain path.
    expect(mockUpdateMany).not.toHaveBeenCalled()
    expect(dismissUnfinishedReminder).toHaveBeenCalledWith('user001', 'sws001')
  })

  test('keep=false archives the draft, leaves its template alone, and still completes the session', async () => {
    mockReadBody.mockResolvedValueOnce({ keep: false, completedAt: '2026-12-01T11:00:00Z' })

    await expect(call(makeEvent())).resolves.toEqual({ session: completed })

    expect(tx.standaloneWorkout.update).toHaveBeenCalledWith({ where: { id: 'draft1' }, data: { archivedAt: new Date('2026-12-01T12:00:00Z') } })
    expect(tx.standaloneWorkoutSet.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.count).not.toHaveBeenCalled()
    expect(tx.standaloneWorkoutSession.update).toHaveBeenCalledWith({
      where: { id: 'sws001' },
      data: { status: 'COMPLETED', completedAt: new Date('2026-12-01T11:00:00Z') },
    })
  })

  test('a name given with keep=false still renames, so history shows it', async () => {
    mockReadBody.mockResolvedValueOnce({ keep: false, name: 'Hotel gym' })
    await call(makeEvent())
    expect(tx.standaloneWorkout.update.mock.calls[0]![0].data).toEqual({ archivedAt: expect.any(Date), name: 'Hotel gym' })
  })

  test('keep is required for a freestyle session', async () => {
    mockReadBody.mockResolvedValueOnce({})
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'keep is required to finish a freestyle session' })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('400 for a non-boolean keep or an invalid name on a freestyle session', async () => {
    mockReadBody.mockResolvedValueOnce({ keep: 'yes' })
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400, statusMessage: 'keep must be a boolean' })

    mockReadBody.mockResolvedValueOnce({ keep: true, name: 7 })
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 400 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('invalid keep and name are ignored on a session that is not freestyle (regression)', async () => {
    mockFindFreestyle.mockResolvedValueOnce(null)
    mockReadBody.mockResolvedValueOnce({ keep: 'yes', name: 7 })
    mockUpdateMany.mockResolvedValueOnce({ count: 1 })
    mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

    await expect(call(makeEvent())).resolves.toEqual({ session: mockUpdatedSession })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('locks the session FOR UPDATE before reading the logs, so a set being logged is waited for (regression)', async () => {
    const logRead = tx.standaloneCompletedSet.findMany
    await call(makeEvent())

    const [strings, ...values] = tx.$queryRaw.mock.calls[1]!
    expect((strings as string[]).join('?').replace(/\s+/g, ' ')).toBe('SELECT 1 FROM "StandaloneWorkoutSession" WHERE "id" = ? FOR UPDATE')
    expect(values).toEqual(['sws001'])
    expect(tx.$queryRaw.mock.invocationCallOrder[1]!).toBeLessThan(logRead.mock.invocationCallOrder[0]!)
  })

  test('400 with no logged sets, and nothing changes', async () => {
    tx.standaloneCompletedSet.findMany.mockResolvedValueOnce([])

    await expect(call(makeEvent())).rejects.toMatchObject({
      statusCode: 400, statusMessage: 'Log at least one set before finishing, or delete the session to abandon it',
    })
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkoutSession.update).not.toHaveBeenCalled()
  })

  test('keep=true at the 100-workout cap is 409, and nothing changes', async () => {
    tx.standaloneWorkout.count.mockResolvedValueOnce(CUSTOM_WORKOUT_LIMITS.activeWorkoutsMax)

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409 })
    expect(tx.standaloneWorkoutSet.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkout.update).not.toHaveBeenCalled()
    expect(tx.standaloneWorkoutSession.update).not.toHaveBeenCalled()
  })

  test('a draft finished concurrently (kept or discarded) is 409 under the lock', async () => {
    sessionState = { userId: 'user001', status: 'COMPLETED' }
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already completed' })
    expect(tx.standaloneWorkoutSession.update).not.toHaveBeenCalled()
  })

  test('a draft abandoned concurrently is 404', async () => {
    tx.$queryRaw.mockResolvedValueOnce([])
    sessionState = null
    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
  })

  test('another user\'s freestyle session takes the plain path and is 404', async () => {
    // The draft lookup is scoped to the caller, so it finds nothing.
    mockFindFreestyle.mockResolvedValueOnce(null)
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUnique.mockResolvedValueOnce({ userId: 'someone-else' })

    await expect(call(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  test('keep and name are ignored for a session that is not freestyle', async () => {
    mockFindFreestyle.mockResolvedValueOnce(null)
    mockReadBody.mockResolvedValueOnce({ keep: true, name: 'Ignored' })
    mockUpdateMany.mockResolvedValueOnce({ count: 1 })
    mockFindUnique.mockResolvedValueOnce(mockUpdatedSession)

    await expect(call(makeEvent())).resolves.toEqual({ session: mockUpdatedSession })
    expect(mockTransaction).not.toHaveBeenCalled()
  })
})
