/**
 * DELETE /api/standalone-workout-sessions/:id/rating — clear a standalone session's rating.
 *
 * Runs the real clearSessionRating (vitest.setup.ts) against the prisma mock.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './rating.delete'

const ROUTE = '/api/standalone-workout-sessions'
const mockFindSession = (prisma as typeof prisma).standaloneWorkoutSession.findUnique as ReturnType<typeof vi.fn>
const KEY = { standaloneSessionId: 'ses001' }

const mockDeleteMany = (prisma as typeof prisma).workoutRating.deleteMany as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockLoggerError = (logger as unknown as { error: ReturnType<typeof vi.fn> }).error

function makeEvent(id: string | undefined = 'ses001') {
  mockGetRouterParam.mockReturnValue(id)
  return { path: `${ROUTE}/${id}/rating`, context: { userId: 'user001' } }
}

const run = (event: ReturnType<typeof makeEvent>) =>
  (handler as unknown as (e: typeof event) => Promise<unknown>)(event)

describe(`DELETE ${ROUTE}/:id/rating`, () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test('deletes the session\'s rating and returns { rating: null }', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'user001', status: 'COMPLETED' })
    mockDeleteMany.mockResolvedValueOnce({ count: 1 })

    await expect(run(makeEvent())).resolves.toEqual({ rating: null })
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: KEY })
  })

  test('is idempotent: no rating to clear still succeeds', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'user001', status: 'COMPLETED' })
    mockDeleteMany.mockResolvedValueOnce({ count: 0 })

    await expect(run(makeEvent())).resolves.toEqual({ rating: null })
  })

  test('clears a session that is no longer COMPLETED (no status gate)', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'user001', status: 'EDITING' })
    mockDeleteMany.mockResolvedValueOnce({ count: 1 })

    await expect(run(makeEvent())).resolves.toEqual({ rating: null })
  })

  test('404 when the session belongs to another user, without deleting', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'someone-else', status: 'COMPLETED' })

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
    expect(mockDeleteMany).not.toHaveBeenCalled()
  })

  test('404 when the session does not exist', async () => {
    mockFindSession.mockResolvedValueOnce(null)

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(mockDeleteMany).not.toHaveBeenCalled()
  })

  test('400 when the session id is missing', async () => {
    await expect(run(makeEvent(' '))).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
    expect(mockFindSession).not.toHaveBeenCalled()
  })

  test('500 with a generic message when the delete fails, logging the error', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'user001', status: 'COMPLETED' })
    const dbError = new Error('connection reset')
    mockDeleteMany.mockRejectedValueOnce(dbError)

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to clear rating' })
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({ err: dbError, route: `DELETE ${ROUTE}/:id/rating` }),
      expect.any(String),
    )
  })
})
