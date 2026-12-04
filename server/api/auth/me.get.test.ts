import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './me.get'
import { TERMS_VERSION } from '../../../shared/utils/terms'

const mockFindUniqueUser = (prisma as typeof prisma).user.findUnique as ReturnType<typeof vi.fn>
const mockCreateError = createError as ReturnType<typeof vi.fn>

function makeEvent() {
  return {
    path: '/api/auth/me',
    context: { userId: 'user001' },
  }
}

const mockUser = {
  id: 'user001',
  email: 'jane@example.com',
  name: 'Jane Appleseed',
  avatarUrl: null,
  ptRoutineInWorkout: false,
  profileVisibility: 'PRIVATE',
  username: 'jane_doe',
  bio: 'Lifting since 2010',
  // Distinct values, so the result proves each setting is passed through as stored.
  showActiveProgram: false,
  showWorkoutCount: true,
  weeklyWorkoutGoalEnabled: true,
  weeklyWorkoutGoal: 4,
  weekStartDay: 'MONDAY',
  termsVersion: null as string | null,
  termsAcceptedAt: null as Date | null,
}

describe('GET /api/auth/me', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCreateError.mockImplementation((opts: { statusCode: number; statusMessage: string }) => {
      const err = new Error(opts.statusMessage) as Error & { statusCode: number; statusMessage: string }
      err.statusCode = opts.statusCode
      err.statusMessage = opts.statusMessage
      return err
    })
  })

  test('returns the authenticated user profile', async () => {
    mockFindUniqueUser.mockResolvedValueOnce(mockUser)

    const event = makeEvent()
    const result = await (handler as unknown as (e: typeof event) => Promise<Record<string, unknown>>)(event)

    const { termsVersion: _v, termsAcceptedAt: _a, ...profile } = mockUser
    expect(result).toEqual({ ...profile, terms: { currentVersion: TERMS_VERSION, acceptedVersion: null, acceptedAt: null, accepted: false } })
    expect(result).toMatchObject({ showActiveProgram: false, showWorkoutCount: true })
    expect(result).toMatchObject({ weeklyWorkoutGoalEnabled: true, weeklyWorkoutGoal: 4, weekStartDay: 'MONDAY' })
    expect(mockFindUniqueUser).toHaveBeenCalledWith({
      where: { id: 'user001' },
      select: { id: true, email: true, name: true, avatarUrl: true, ptRoutineInWorkout: true, profileVisibility: true, username: true, bio: true, showActiveProgram: true, showWorkoutCount: true, weeklyWorkoutGoalEnabled: true, weeklyWorkoutGoal: true, weekStartDay: true, termsVersion: true, termsAcceptedAt: true },
    })
  })

  test('throws 404 when user record is missing', async () => {
    mockFindUniqueUser.mockResolvedValueOnce(null)

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 404, statusMessage: 'User not found' })
  })

  test('throws 500 on unexpected database error', async () => {
    const dbError = new Error('connection reset')
    mockFindUniqueUser.mockRejectedValueOnce(dbError)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const event = makeEvent()
    await expect(
      (handler as unknown as (e: typeof event) => Promise<unknown>)(event),
    ).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch current user' })

    expect(logger.error).toHaveBeenCalledWith({ err: dbError, route: 'GET /api/auth/me' }, '[GET /api/auth/me] Failed to fetch current user')
    consoleSpy.mockRestore()
  })

  test('re-throws H3 errors without wrapping as 500', async () => {
    const h3Error = new Error('User not found') as Error & { statusCode: number; statusMessage: string }
    h3Error.statusCode = 404
    h3Error.statusMessage = 'User not found'
    mockFindUniqueUser.mockRejectedValueOnce(h3Error)

    const event = makeEvent()
    const thrown = await (handler as unknown as (e: typeof event) => Promise<unknown>)(event).catch((e: unknown) => e) as { statusCode: number }

    expect(thrown.statusCode).toBe(404)
  })

  describe('terms: the Terms of Use acceptance state', () => {
    const acceptedAt = new Date('2026-12-03T09:00:00.000Z')
    const termsOf = async (termsVersion: string | null, termsAcceptedAt: Date | null) => {
      mockFindUniqueUser.mockResolvedValueOnce({ ...mockUser, termsVersion, termsAcceptedAt })
      const event = makeEvent()
      const result = await (handler as unknown as (e: typeof event) => Promise<Record<string, unknown>>)(event)
      // The stored columns are reshaped, never returned raw.
      expect(result).not.toHaveProperty('termsVersion')
      expect(result).not.toHaveProperty('termsAcceptedAt')
      return result.terms
    }

    test('never accepted → accepted false, nothing recorded, the current version to show', async () => {
      expect(await termsOf(null, null)).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: null, acceptedAt: null, accepted: false })
    })

    test('accepted the current version → accepted true, with when', async () => {
      expect(await termsOf(TERMS_VERSION, acceptedAt)).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: TERMS_VERSION, acceptedAt, accepted: true })
    })

    test('accepted an outdated version → accepted false, keeping what was accepted', async () => {
      expect(await termsOf('2020-01-01', acceptedAt)).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: '2020-01-01', acceptedAt, accepted: false })
    })
  })
})
