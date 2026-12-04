import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import type { User } from '@prisma/client'

import handler from './signin.post'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockFindOrLinkUser = findOrLinkUser as ReturnType<typeof vi.fn>
const mockBackfillName = backfillNameFromMetadata as ReturnType<typeof vi.fn>
const mockSetUserSession = setUserSession as ReturnType<typeof vi.fn>
const mockSupabaseSignIn = createSessionClient().auth.signInWithPassword as ReturnType<typeof vi.fn>

const mockDbUser = {
  id: 'cluser001',
  email: 'test@example.com',
  name: null,
  avatarUrl: null,
  ptRoutineInWorkout: false,
  profileVisibility: 'PRIVATE' as const,
  username: 'user_000001',
  bio: null,
  showActiveProgram: true,
  showWorkoutCount: true,
  timezone: null,
  workoutReminderMinute: 480,
  workoutReminderDay: 'SAME_DAY' as const,
  weeklyWorkoutGoalEnabled: false,
  weeklyWorkoutGoal: 3,
  weekStartDay: 'SUNDAY' as const,
  termsVersion: null,
  termsAcceptedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
} satisfies User

function makeEvent() {
  return { path: '/api/auth/email/signin', context: {} } as any
}

describe('POST /api/auth/email/signin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSetUserSession.mockResolvedValue(undefined)
  })

  test('throws 400 when email is missing', async () => {
    mockReadBody.mockResolvedValueOnce({ password: 'testpass123' })

    await expect(handler(makeEvent())).rejects.toThrow('Email and password are required.')
  })

  test('throws 400 when password is missing', async () => {
    mockReadBody.mockResolvedValueOnce({ email: 'test@example.com' })

    await expect(handler(makeEvent())).rejects.toThrow('Email and password are required.')
  })

  // Registration is open, so this endpoint is internet-facing and is the
  // natural target for credential stuffing.
  describe('rate limiting', () => {
    test('rate limits by IP before reading the body', async () => {
      const mockRateLimit = rateLimitByIp as ReturnType<typeof vi.fn>
      mockRateLimit.mockRejectedValueOnce(createError({ statusCode: 429, statusMessage: 'Too many requests' }))

      await expect(handler(makeEvent())).rejects.toMatchObject({ statusCode: 429 })

      expect(mockReadBody).not.toHaveBeenCalled()
      expect(mockSupabaseSignIn).not.toHaveBeenCalled()
    })
  })

  // Regression (DR-DUMBBELL-NUXT-7): signing in on the shared service-role
  // client left the user's session on it, so later Storage calls on the same
  // warm instance ran as that user and were refused.
  test('signs in on a fresh per-request client, not the shared service-role client', async () => {
    mockReadBody.mockResolvedValueOnce({ email: 'test@example.com', password: 'testpass123' })
    mockSupabaseSignIn.mockResolvedValueOnce({
      data: { user: { id: 'supabase-uid-001', email: 'test@example.com', user_metadata: {} } },
      error: null,
    })
    mockFindOrLinkUser.mockResolvedValueOnce(mockDbUser)

    await handler(makeEvent())

    expect(createSessionClient).toHaveBeenCalledTimes(1)
    expect(mockSupabaseSignIn).toHaveBeenCalledTimes(1)
  })

  test('throws 401 when Supabase returns invalid credentials', async () => {
    mockReadBody.mockResolvedValueOnce({ email: 'test@example.com', password: 'wrong' })
    mockSupabaseSignIn.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Invalid login credentials' },
    })

    await expect(handler(makeEvent())).rejects.toThrow('Invalid email or password.')
  })

  describe('happy path', () => {
    beforeEach(() => {
      mockReadBody.mockResolvedValueOnce({ email: 'test@example.com', password: 'testpass123' })
      mockSupabaseSignIn.mockResolvedValueOnce({
        data: {
          user: {
            id: 'supabase-uid-001',
            email: 'test@example.com',
            user_metadata: { name: 'John Doe' },
          },
          session: { access_token: 'token' },
        },
        error: null,
      })
      mockFindOrLinkUser.mockResolvedValueOnce(mockDbUser)
    })

    // First sign-in after a confirmation-required signup: the row was created
    // nameless, and the name typed on the signup form lives only in Supabase
    // metadata. The session must carry the backfilled row, not the stale one.
    test('backfills the signup name from metadata into the session', async () => {
      mockBackfillName.mockResolvedValueOnce({ ...mockDbUser, name: 'John Doe' })
      const event = makeEvent()
      await handler(event)

      expect(mockBackfillName).toHaveBeenCalledWith(mockDbUser, { name: 'John Doe' })
      expect(mockSetUserSession).toHaveBeenCalledWith(event, {
        user: expect.objectContaining({ name: 'John Doe' }),
      })
    })

    test('calls findOrLinkUser with the email provider profile', async () => {
      await handler(makeEvent())

      expect(mockFindOrLinkUser).toHaveBeenCalledWith({
        provider: 'email',
        providerId: 'supabase-uid-001',
        email: 'test@example.com',
      })
    })

    test('sets user session', async () => {
      const event = makeEvent()
      await handler(event)

      expect(mockSetUserSession).toHaveBeenCalledWith(event, {
        user: {
          id: 'cluser001',
          email: 'test@example.com',
          name: null,
          avatarUrl: null,
        },
      })
    })

    test('returns success true', async () => {
      const result = await handler(makeEvent())
      expect(result).toEqual({ success: true })
    })
  })

  describe('upsert failure', () => {
    let consoleSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    afterEach(() => {
      consoleSpy.mockRestore()
    })

    test('throws 500 when findOrLinkUser fails', async () => {
      mockReadBody.mockResolvedValueOnce({ email: 'test@example.com', password: 'testpass123' })
      mockSupabaseSignIn.mockResolvedValueOnce({
        data: {
          user: { id: 'supabase-uid-001', email: 'test@example.com' },
          session: { access_token: 'token' },
        },
        error: null,
      })
      mockFindOrLinkUser.mockRejectedValueOnce(new Error('DB error'))

      await expect(handler(makeEvent())).rejects.toThrow('Sign-in failed. Please try again.')
    })
  })
})
