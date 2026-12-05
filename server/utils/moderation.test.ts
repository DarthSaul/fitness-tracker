import { describe, test, expect, vi, beforeEach } from 'vitest'
import * as Sentry from '@sentry/nuxt'

import { adminUserIds, requireAdmin, parseModerationQuery, recordModerationRemoval, MODERATION_NOTE_MAX } from './moderation'

const mockRuntimeConfig = useRuntimeConfig as ReturnType<typeof vi.fn>
const mockGetQuery = getQuery as ReturnType<typeof vi.fn>
const mockCapture = Sentry.captureMessage as ReturnType<typeof vi.fn>

const withAdmins = (adminUserIds: unknown) => mockRuntimeConfig.mockReturnValue({ adminUserIds })
const eventFor = (userId?: string) => ({ context: { userId } }) as never

describe('adminUserIds', () => {
  beforeEach(() => vi.clearAllMocks())

  test('a comma-separated list, trimmed, blanks dropped', () => {
    withAdmins(' admin1, admin2 ,,')
    expect([...adminUserIds()]).toEqual(['admin1', 'admin2'])
  })

  test('an array (Nitro runs env values through destr, so JSON arrays arrive parsed)', () => {
    withAdmins(['admin1', ' admin2 ', 7])
    expect([...adminUserIds()]).toEqual(['admin1', 'admin2'])
  })

  test.each([[''], [undefined], [null], [42]])('nobody is an admin when it is %p', (value) => {
    withAdmins(value)
    expect(adminUserIds().size).toBe(0)
  })
})

describe('requireAdmin', () => {
  beforeEach(() => vi.clearAllMocks())

  test('returns the caller when they are on the list', () => {
    withAdmins('admin1,admin2')
    expect(requireAdmin(eventFor('admin2'))).toBe('admin2')
  })

  test('403 for anyone else', () => {
    withAdmins('admin1')
    expect(() => requireAdmin(eventFor('user1'))).toThrow(expect.objectContaining({ statusCode: 403 }))
  })

  test('fails closed: 403 for everyone when no admins are configured', () => {
    withAdmins('')
    expect(() => requireAdmin(eventFor(''))).toThrow(expect.objectContaining({ statusCode: 403 }))
    expect(() => requireAdmin(eventFor(undefined))).toThrow(expect.objectContaining({ statusCode: 403 }))
  })
})

describe('parseModerationQuery', () => {
  beforeEach(() => vi.clearAllMocks())

  test('reportId trimmed; note trimmed', () => {
    mockGetQuery.mockReturnValueOnce({ reportId: ' r1 ', note: '  spam account ' })
    expect(parseModerationQuery({} as never)).toEqual({ reportId: 'r1', note: 'spam account' })
  })

  test('no note, or a blank one, is null', () => {
    mockGetQuery.mockReturnValueOnce({ reportId: 'r1' })
    expect(parseModerationQuery({} as never).note).toBeNull()
    mockGetQuery.mockReturnValueOnce({ reportId: 'r1', note: '  ' })
    expect(parseModerationQuery({} as never).note).toBeNull()
  })

  test('a note at the limit is accepted', () => {
    mockGetQuery.mockReturnValueOnce({ reportId: 'r1', note: 'x'.repeat(MODERATION_NOTE_MAX) })
    expect(parseModerationQuery({} as never).note).toHaveLength(MODERATION_NOTE_MAX)
  })

  test.each([
    ['no reportId', {}],
    ['a blank reportId', { reportId: '  ' }],
    ['a repeated reportId', { reportId: ['r1', 'r2'] }],
    ['a note over the limit', { reportId: 'r1', note: 'x'.repeat(MODERATION_NOTE_MAX + 1) }],
    ['a repeated note', { reportId: 'r1', note: ['a', 'b'] }],
  ])('400 for %s', (_label, query) => {
    mockGetQuery.mockReturnValueOnce(query)
    expect(() => parseModerationQuery({} as never)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })
})

describe('recordModerationRemoval', () => {
  const log = { info: vi.fn(), error: vi.fn() }
  const removal = {
    action: 'remove_account' as const,
    adminId: 'admin1',
    targetUserId: 'user1',
    postId: null,
    reportId: 'r1',
    reportReason: 'HARASSMENT' as const,
    closedReportIds: ['r1', 'r2'],
    note: 'repeat offender',
  }

  beforeEach(() => vi.clearAllMocks())

  test('logs a moderation.removal line with the report it resolves', () => {
    recordModerationRemoval(log, removal)
    expect(log.info).toHaveBeenCalledWith({ event: 'moderation.removal', ...removal }, 'moderation.removal')
  })

  test('records it in Sentry too, grouped into one issue, ids and reason as tags', () => {
    recordModerationRemoval(log, removal)
    expect(mockCapture).toHaveBeenCalledWith('moderation.removal', {
      level: 'info',
      fingerprint: ['moderation.removal'],
      tags: { 'moderation.action': 'remove_account', 'report.id': 'r1', 'report.reason': 'HARASSMENT' },
      extra: { adminId: 'admin1', targetUserId: 'user1', postId: null, closedReportIds: ['r1', 'r2'], note: 'repeat offender' },
    })
  })

  test('never throws: the removal is done, so a Sentry failure is only logged', () => {
    mockCapture.mockImplementationOnce(() => { throw new Error('sentry down') })
    expect(() => recordModerationRemoval(log, removal)).not.toThrow()
    expect(log.info).toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ reportId: 'r1' }), expect.stringContaining('Sentry'))
  })
})
