/**
 * PUT /api/standalone-workout-sessions/:id/rating — rate a completed standalone session.
 *
 * Runs the real parseWorkoutRatingInput and rateSession (vitest.setup.ts)
 * against the prisma mock.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './rating.put'

const ROUTE = '/api/standalone-workout-sessions'
const mockFindSession = (prisma as typeof prisma).standaloneWorkoutSession.findUnique as ReturnType<typeof vi.fn>
const KEY = { standaloneSessionId: 'ses001' }

const mockUpsert = (prisma as typeof prisma).workoutRating.upsert as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockLoggerError = (logger as unknown as { error: ReturnType<typeof vi.fn> }).error

const updatedAt = new Date('2026-12-03T10:00:00Z')

function makeEvent(id: string | undefined = 'ses001') {
  mockGetRouterParam.mockReturnValue(id)
  return { path: `${ROUTE}/${id}/rating`, context: { userId: 'user001' } }
}

type Result = { rating: { value: string, comment: string | null, updatedAt: Date } }
const run = (event: ReturnType<typeof makeEvent>) =>
  (handler as unknown as (e: typeof event) => Promise<Result>)(event)

const completed = { userId: 'user001', status: 'COMPLETED' }

describe(`PUT ${ROUTE}/:id/rating`, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUpsert.mockImplementation(async (args: { create: { value: string, comment: string | null } }) => ({
      value: args.create.value,
      comment: args.create.comment,
      updatedAt,
    }))
  })

  test('creates the rating and returns { rating: { value, comment, updatedAt } }', async () => {
    mockFindSession.mockResolvedValueOnce(completed)
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED', comment: '  Loved the finisher  ' })

    const result = await run(makeEvent())

    expect(result).toEqual({ rating: { value: 'LIKED', comment: 'Loved the finisher', updatedAt } })
    expect(mockFindSession).toHaveBeenCalledWith({ where: { id: 'ses001' }, select: { userId: true, status: true } })
    expect(mockUpsert).toHaveBeenCalledWith({
      where: KEY,
      create: { userId: 'user001', ...KEY, value: 'LIKED', comment: 'Loved the finisher' },
      update: { value: 'LIKED', comment: 'Loved the finisher' },
      select: { value: true, comment: true, updatedAt: true },
    })
  })

  test('re-rating replaces value and comment through the same upsert', async () => {
    mockFindSession.mockResolvedValueOnce(completed)
    mockReadBody.mockResolvedValueOnce({ value: 'DISLIKED' })
    mockUpsert.mockResolvedValueOnce({ value: 'DISLIKED', comment: null, updatedAt })

    const result = await run(makeEvent())

    expect(result.rating).toEqual({ value: 'DISLIKED', comment: null, updatedAt })
    // An omitted comment clears the earlier one rather than keeping it.
    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: KEY,
      update: { value: 'DISLIKED', comment: null },
    }))
  })

  test.each([
    ['blank', '   '],
    ['empty', ''],
    ['null', null],
  ])('stores a %s comment as null', async (_label, comment) => {
    mockFindSession.mockResolvedValueOnce(completed)
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED', comment })

    await run(makeEvent())

    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ comment: null }),
      update: { value: 'LIKED', comment: null },
    }))
  })

  test('accepts a comment of exactly 500 characters, counting emoji as one', async () => {
    mockFindSession.mockResolvedValueOnce(completed)
    const comment = '💪'.repeat(500) // 1000 UTF-16 units, 500 characters
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED', comment })

    await run(makeEvent())

    expect(mockUpsert).toHaveBeenCalledWith(expect.objectContaining({ update: { value: 'LIKED', comment } }))
  })

  test('404 when the session belongs to another user, without writing', async () => {
    mockFindSession.mockResolvedValueOnce({ userId: 'someone-else', status: 'COMPLETED' })
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED' })

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  test('404 when the session does not exist', async () => {
    mockFindSession.mockResolvedValueOnce(null)
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED' })

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  test.each(['IN_PROGRESS', 'EDITING'])('409 when the session is %s', async (status) => {
    mockFindSession.mockResolvedValueOnce({ userId: 'user001', status })
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED' })

    await expect(run(makeEvent())).rejects.toMatchObject({
      statusCode: 409,
      statusMessage: 'Only a completed workout can be rated',
    })
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  test('404 when the session is deleted between the lookup and the write (P2003)', async () => {
    mockFindSession.mockResolvedValueOnce(completed)
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED' })
    mockUpsert.mockRejectedValueOnce(Object.assign(new Error('FK'), { code: 'P2003' }))

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 404 })
  })

  test.each([
    ['a missing body', undefined, 'body'],
    ['an array body', [], 'body'],
    ['a missing value', { comment: 'hi' }, 'value'],
    ['an unknown value', { value: 'MEH' }, 'value'],
    ['a lowercase value', { value: 'liked' }, 'value'],
    ['a non-string comment', { value: 'LIKED', comment: 5 }, 'comment'],
    ['a 501-character comment', { value: 'LIKED', comment: 'x'.repeat(501) }, 'comment'],
  ])('400 for %s, before any lookup', async (_label, body, field) => {
    mockReadBody.mockResolvedValueOnce(body)

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 400, data: { field } })
    expect(mockFindSession).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  test('400 when the session id is missing', async () => {
    await expect(run(makeEvent(' '))).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Missing session ID' })
    expect(mockReadBody).not.toHaveBeenCalled()
  })

  test('500 with a generic message when the write fails, logging the error', async () => {
    mockFindSession.mockResolvedValueOnce(completed)
    mockReadBody.mockResolvedValueOnce({ value: 'LIKED' })
    const dbError = new Error('connection reset')
    mockUpsert.mockRejectedValueOnce(dbError)

    await expect(run(makeEvent())).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to rate workout' })
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({ err: dbError, route: `PUT ${ROUTE}/:id/rating` }),
      expect.any(String),
    )
  })
})
