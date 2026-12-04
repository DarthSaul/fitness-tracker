/**
 * POST /api/terms/accept — records the caller's acceptance of the current
 * Terms of Use (docs/social/MODERATION.md § Terms of Use).
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'

import handler from './accept.post'
import { TERMS_VERSION } from '../../../shared/utils/terms'

const mockReadBody = readBody as ReturnType<typeof vi.fn>
const mockUpdateMany = prisma.user.updateMany as ReturnType<typeof vi.fn>
const mockFindUser = prisma.user.findUnique as ReturnType<typeof vi.fn>

type Event = { path: string; context: { userId: string } }
const call = (body: unknown) => {
  mockReadBody.mockResolvedValueOnce(body)
  return (handler as unknown as (e: Event) => Promise<unknown>)({ path: '/api/terms/accept', context: { userId: 'u1' } })
}

const acceptedAt = new Date('2026-12-03T09:00:00.000Z')

describe('POST /api/terms/accept', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUpdateMany.mockResolvedValue({ count: 1 })
    mockFindUser.mockResolvedValue({ termsVersion: TERMS_VERSION, termsAcceptedAt: acceptedAt })
  })

  test('records the current version for the caller, and returns the acceptance state', async () => {
    const result = await call({ version: TERMS_VERSION })

    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: { id: 'u1', OR: [{ termsVersion: null }, { termsVersion: { not: TERMS_VERSION } }] },
      data: { termsVersion: TERMS_VERSION, termsAcceptedAt: expect.any(Date) },
    })
    expect(mockFindUser).toHaveBeenCalledWith({ where: { id: 'u1' }, select: { termsVersion: true, termsAcceptedAt: true } })
    expect(result).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: TERMS_VERSION, acceptedAt, accepted: true })
  })

  test('accepting again is idempotent: the write matches nothing and the first acceptedAt is returned', async () => {
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })

    expect(await call({ version: ` ${TERMS_VERSION} ` })).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: TERMS_VERSION, acceptedAt, accepted: true })
  })

  test('409 terms_version_outdated for a version that is not current: nothing recorded', async () => {
    const thrown = await call({ version: '2020-01-01' }).catch((e: unknown) => e)

    expect(thrown).toMatchObject({ statusCode: 409, data: { code: 'terms_version_outdated', currentVersion: TERMS_VERSION } })
    expect(mockUpdateMany).not.toHaveBeenCalled()
  })

  test.each([
    ['no body', null],
    ['no version', {}],
    ['a blank version', { version: '  ' }],
    ['a non-string version', { version: 20261203 }],
  ])('400 for %s', async (_label, body) => {
    await expect(call(body)).rejects.toMatchObject({ statusCode: 400 })
    expect(mockUpdateMany).not.toHaveBeenCalled()
  })

  test('404 when the user no longer exists', async () => {
    mockUpdateMany.mockResolvedValueOnce({ count: 0 })
    mockFindUser.mockResolvedValueOnce(null)

    await expect(call({ version: TERMS_VERSION })).rejects.toMatchObject({ statusCode: 404 })
  })

  test('500 with a generic message on a database error, logged', async () => {
    const dbError = new Error('connection reset')
    mockUpdateMany.mockRejectedValueOnce(dbError)

    await expect(call({ version: TERMS_VERSION })).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to accept terms' })
    expect(logger.error).toHaveBeenCalledWith({ err: dbError, route: 'POST /api/terms/accept' }, '[POST /api/terms/accept] Failed to accept terms')
  })
})
