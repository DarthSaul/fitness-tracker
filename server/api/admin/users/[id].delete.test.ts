/**
 * Tests for server/api/admin/users/[id].delete.ts — a moderator removes
 * another user's account in answer to a report.
 *
 * The cleanup itself is deleteUserAccount, shared with DELETE /api/auth/me and
 * tested there in depth; here it runs for real against the prisma/supabase
 * mocks to prove the admin path takes the same Auth → Storage → row order.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'
import * as Sentry from '@sentry/nuxt'

import handler from './[id].delete'

const mockRuntimeConfig = useRuntimeConfig as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockGetQuery = getQuery as ReturnType<typeof vi.fn>
const mockReportFindUnique = prisma.report.findUnique as ReturnType<typeof vi.fn>
const mockReportFindMany = prisma.report.findMany as ReturnType<typeof vi.fn>
const mockUserFindUnique = prisma.user.findUnique as ReturnType<typeof vi.fn>
const mockUserDelete = prisma.user.delete as ReturnType<typeof vi.fn>
const mockAdminDeleteUser = supabase.auth.admin.deleteUser as ReturnType<typeof vi.fn>
const mockRemovePostPhotoObjects = removePostPhotoObjects as ReturnType<typeof vi.fn>
const mockClearUserSession = clearUserSession as ReturnType<typeof vi.fn>
const mockCapture = Sentry.captureMessage as ReturnType<typeof vi.fn>

const ROUTE = 'DELETE /api/admin/users/:id'

const makeEvent = (userId = 'admin1') => ({ path: '/api/admin/users/target1', context: { userId } })
type Handler = (e: ReturnType<typeof makeEvent>) => Promise<unknown>
const run = (event = makeEvent()) => (handler as unknown as Handler)(event)

describe(ROUTE, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRuntimeConfig.mockReturnValue({ adminUserIds: 'admin1' })
    // requireAdmin confirms the admin's own account still exists. Reset first:
    // clearAllMocks keeps queued Once values, and a test that throws before
    // requireAdmin's read would leak this one into the next test.
    ;(prisma.user.findUnique as ReturnType<typeof vi.fn>).mockReset().mockResolvedValueOnce({ id: 'admin1' })
    mockGetRouterParam.mockReturnValue('target1')
    mockGetQuery.mockReturnValue({ reportId: 'r1' })
    mockReportFindUnique.mockResolvedValue({ id: 'r1', reportedUserId: 'target1', reason: 'HARASSMENT' })
    mockReportFindMany.mockResolvedValue([{ id: 'r1' }, { id: 'r2' }])
    mockUserFindUnique.mockResolvedValue({
      id: 'target1',
      identities: [{ provider: 'email', providerId: 'gotrue-1' }],
      feedback: [],
      postPhotos: [{ storagePath: 'target1/a.jpg' }],
    })
    mockUserDelete.mockResolvedValue({ id: 'target1' })
    mockAdminDeleteUser.mockResolvedValue({ data: {}, error: null })
  })

  test('removes the account through the self-delete cleanup and reports what it closed', async () => {
    const result = await run()

    expect(result).toEqual({ removed: 'account', userId: 'target1', reportId: 'r1', closedReportIds: ['r1', 'r2'] })
    expect(mockAdminDeleteUser).toHaveBeenCalledWith('gotrue-1')
    expect(mockRemovePostPhotoObjects).toHaveBeenCalledWith(['target1/a.jpg'], expect.anything(), ROUTE)
    expect(mockUserDelete).toHaveBeenCalledWith({ where: { id: 'target1' } })
    expect(mockAdminDeleteUser.mock.invocationCallOrder[0]!).toBeLessThan(mockUserDelete.mock.invocationCallOrder[0]!)
  })

  test("never touches the moderator's own session", async () => {
    await run()
    expect(mockClearUserSession).not.toHaveBeenCalled()
  })

  test('lists the open reports about the user, and those they filed, before they cascade away', async () => {
    await run()

    expect(mockReportFindMany).toHaveBeenCalledWith({
      where: { resolvedAt: null, OR: [{ reportedUserId: 'target1' }, { reporterId: 'target1' }] },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })
    expect(mockReportFindMany.mock.invocationCallOrder[0]!).toBeLessThan(mockUserDelete.mock.invocationCallOrder[0]!)
  })

  test('logs the removal with the report it resolves, after the delete', async () => {
    mockGetQuery.mockReturnValue({ reportId: 'r1', note: 'threats in DMs' })

    await run()

    expect(logger.info).toHaveBeenCalledWith({
      event: 'moderation.removal',
      action: 'remove_account',
      adminId: 'admin1',
      targetUserId: 'target1',
      postId: null,
      reportId: 'r1',
      reportReason: 'HARASSMENT',
      closedReportIds: ['r1', 'r2'],
      note: 'threats in DMs',
    }, 'moderation.removal')
    expect(mockCapture).toHaveBeenCalledWith('moderation.removal', expect.objectContaining({
      tags: expect.objectContaining({ 'moderation.action': 'remove_account', 'report.id': 'r1' }),
    }))
    expect(mockUserDelete.mock.invocationCallOrder[0]!).toBeLessThan(mockCapture.mock.invocationCallOrder[0]!)
  })

  test('403 for a signed-in user who is not an admin, before reading anything', async () => {
    await expect(run(makeEvent('user9'))).rejects.toMatchObject({ statusCode: 403 })
    expect(mockReportFindUnique).not.toHaveBeenCalled()
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('403 when no admins are configured', async () => {
    mockRuntimeConfig.mockReturnValue({ adminUserIds: '' })
    await expect(run()).rejects.toMatchObject({ statusCode: 403 })
  })

  test('400 without a user id', async () => {
    mockGetRouterParam.mockReturnValue('  ')
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
  })

  test('400 for the admin themselves: that is DELETE /api/auth/me', async () => {
    mockGetRouterParam.mockReturnValue('admin1')
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('400 without a reportId', async () => {
    mockGetQuery.mockReturnValue({})
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('404 for an unknown report', async () => {
    mockReportFindUnique.mockResolvedValue(null)
    await expect(run()).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Report not found' })
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('400 when the report is about someone else', async () => {
    mockReportFindUnique.mockResolvedValue({ id: 'r1', reportedUserId: 'other', reason: 'SPAM' })
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('accepts a post report: it names the post author as the reported user', async () => {
    mockReportFindUnique.mockResolvedValue({ id: 'r1', reportedUserId: 'target1', reason: 'SPAM' })
    await expect(run()).resolves.toMatchObject({ removed: 'account' })
  })

  test('404 when the account is already gone, and nothing is logged as removed', async () => {
    mockUserFindUnique.mockResolvedValue(null)
    await expect(run()).rejects.toMatchObject({ statusCode: 404 })
    expect(mockCapture).not.toHaveBeenCalled()
  })

  test('500 and nothing deleted when the Supabase Auth deletion fails (retryable)', async () => {
    mockAdminDeleteUser.mockResolvedValue({ data: null, error: { status: 500, message: 'down' } })
    await expect(run()).rejects.toMatchObject({ statusCode: 500 })
    expect(mockUserDelete).not.toHaveBeenCalled()
    expect(mockCapture).not.toHaveBeenCalled()
  })

  test('500 on an unexpected error, logged with the route', async () => {
    const dbError = new Error('connection reset')
    mockUserDelete.mockRejectedValue(dbError)

    await expect(run()).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to remove account' })
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ err: dbError, route: ROUTE }), expect.any(String))
  })
})
