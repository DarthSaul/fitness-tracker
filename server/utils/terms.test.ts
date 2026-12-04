import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'

import { assertTermsAccepted, termsEnforced, termsState, TERMS_NOT_ACCEPTED } from './terms'
import { TERMS_VERSION } from '../../shared/utils/terms'

const mockFindUser = prisma.user.findUnique as ReturnType<typeof vi.fn>

describe('TERMS_VERSION', () => {
  test('is an ISO date, which the Terms page renders as its "Last updated" line', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(`${TERMS_VERSION}T00:00:00Z`))).toBe(false)
  })
})

describe('termsState', () => {
  test('accepted only when the stored version is the current one', () => {
    const at = new Date('2026-12-03T09:00:00.000Z')

    expect(termsState({ termsVersion: TERMS_VERSION, termsAcceptedAt: at })).toEqual({ currentVersion: TERMS_VERSION, acceptedVersion: TERMS_VERSION, acceptedAt: at, accepted: true })
    expect(termsState({ termsVersion: '2020-01-01', termsAcceptedAt: at }).accepted).toBe(false)
    expect(termsState({ termsVersion: null, termsAcceptedAt: null }).accepted).toBe(false)
  })
})

describe('termsEnforced', () => {
  afterEach(() => vi.unstubAllEnvs())

  test.each([
    ['unset', undefined, false],
    ['empty', '', false],
    ['"false"', 'false', false],
    ['"1" (only "true" turns it on)', '1', false],
    ['"true"', 'true', true],
  ])('NUXT_TERMS_ENFORCED %s → %s', (_label, value, expected) => {
    if (value === undefined) delete process.env.NUXT_TERMS_ENFORCED
    else vi.stubEnv('NUXT_TERMS_ENFORCED', value)

    expect(termsEnforced()).toBe(expected)
  })
})

describe('assertTermsAccepted, enforcement off (the default)', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllEnvs())

  test('passes for anyone, without reading the database', async () => {
    vi.stubEnv('NUXT_TERMS_ENFORCED', '')

    await expect(assertTermsAccepted('u1')).resolves.toBeUndefined()
    expect(mockFindUser).not.toHaveBeenCalled()
  })
})

describe('assertTermsAccepted, enforcement on', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('NUXT_TERMS_ENFORCED', 'true')
  })
  afterEach(() => vi.unstubAllEnvs())

  test('passes for the current version', async () => {
    mockFindUser.mockResolvedValueOnce({ termsVersion: TERMS_VERSION })

    await expect(assertTermsAccepted('u1')).resolves.toBeUndefined()
    expect(mockFindUser).toHaveBeenCalledWith({ where: { id: 'u1' }, select: { termsVersion: true } })
  })

  test.each([
    ['never accepted', { termsVersion: null }],
    ['an outdated version', { termsVersion: '2020-01-01' }],
    ['a missing user', null],
  ])('403 terms_not_accepted for %s, naming the version to accept', async (_label, row) => {
    mockFindUser.mockResolvedValueOnce(row)

    await expect(assertTermsAccepted('u1')).rejects.toMatchObject({
      statusCode: 403,
      data: { code: TERMS_NOT_ACCEPTED, currentVersion: TERMS_VERSION },
    })
    expect(TERMS_NOT_ACCEPTED).toBe('terms_not_accepted')
  })
})
