/**
 * Tests for server/api/admin/posts/[id].delete.ts — a moderator removes one
 * reported post without touching the author's account.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest'
import * as Sentry from '@sentry/nuxt'

import handler from './[id].delete'

const mockRuntimeConfig = useRuntimeConfig as ReturnType<typeof vi.fn>
const mockGetRouterParam = getRouterParam as ReturnType<typeof vi.fn>
const mockGetQuery = getQuery as ReturnType<typeof vi.fn>
const mockTransaction = prisma.$transaction as ReturnType<typeof vi.fn>
const mockReportFindUnique = prisma.report.findUnique as ReturnType<typeof vi.fn>
const mockReportFindMany = prisma.report.findMany as ReturnType<typeof vi.fn>
const mockReportUpdateMany = prisma.report.updateMany as ReturnType<typeof vi.fn>
const mockPostFindUnique = prisma.post.findUnique as ReturnType<typeof vi.fn>
const mockPostDelete = prisma.post.delete as ReturnType<typeof vi.fn>
const mockQueryRaw = prisma.$queryRaw as ReturnType<typeof vi.fn>
const mockUserDelete = prisma.user.delete as ReturnType<typeof vi.fn>
const mockRemovePostPhotoObjects = removePostPhotoObjects as ReturnType<typeof vi.fn>
const mockCapture = Sentry.captureMessage as ReturnType<typeof vi.fn>

const ROUTE = 'DELETE /api/admin/posts/:id'

const makeEvent = (userId = 'admin1') => ({ path: '/api/admin/posts/p1', context: { userId } })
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
    mockGetRouterParam.mockReturnValue('p1')
    mockGetQuery.mockReturnValue({ reportId: 'r1' })
    mockReportFindUnique.mockResolvedValue({ id: 'r1', isPostReport: true, postId: 'p1', reason: 'SPAM' })
    mockPostFindUnique.mockResolvedValue({ authorId: 'author1', photos: [{ storagePath: 'author1/a.jpg' }] })
    mockReportFindMany.mockResolvedValue([{ id: 'r1' }, { id: 'r3' }])
    mockReportUpdateMany.mockResolvedValue({ count: 2 })
    mockQueryRaw.mockResolvedValue([{ id: 'p1' }])
    mockPostDelete.mockResolvedValue({ id: 'p1' })
    mockTransaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma))
  })

  test('deletes the post, then its photo files, and reports what it closed', async () => {
    const result = await run()

    expect(result).toEqual({ removed: 'post', postId: 'p1', authorId: 'author1', reportId: 'r1', closedReportIds: ['r1', 'r3'] })
    expect(mockPostDelete).toHaveBeenCalledWith({ where: { id: 'p1' } })
    expect(mockRemovePostPhotoObjects).toHaveBeenCalledWith(['author1/a.jpg'], expect.anything(), ROUTE)
    expect(mockPostDelete.mock.invocationCallOrder[0]!).toBeLessThan(mockRemovePostPhotoObjects.mock.invocationCallOrder[0]!)
  })

  test("leaves the author's account alone", async () => {
    await run()
    expect(mockUserDelete).not.toHaveBeenCalled()
  })

  test('resolves every open report of the post in the same transaction as the delete', async () => {
    mockGetQuery.mockReturnValue({ reportId: 'r1', note: 'nudity' })

    await run()

    expect(mockReportFindMany).toHaveBeenCalledWith({
      where: { postId: 'p1', resolvedAt: null },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })
    expect(mockReportUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['r1', 'r3'] }, resolvedAt: null },
      data: { resolvedAt: expect.any(Date), resolution: 'Removed post: nudity' },
    })
    // Resolved before the delete nulls their postId.
    expect(mockReportUpdateMany.mock.invocationCallOrder[0]!).toBeLessThan(mockPostDelete.mock.invocationCallOrder[0]!)
    expect(mockTransaction).toHaveBeenCalledTimes(1)
  })

  test('locks the post FOR UPDATE before reading its open reports, so a report filed meanwhile waits', async () => {
    await run()

    const [strings, ...values] = mockQueryRaw.mock.calls[0]!
    expect((strings as string[]).join('?')).toMatch(/FROM "Post"[\s\S]*FOR UPDATE/)
    expect(values).toEqual(['p1'])
    expect(mockQueryRaw.mock.invocationCallOrder[0]!).toBeLessThan(mockReportFindMany.mock.invocationCallOrder[0]!)
  })

  test('the resolution without a note', async () => {
    await run()
    expect(mockReportUpdateMany.mock.calls[0]![0].data.resolution).toBe('Removed post')
  })

  test('logs the removal with the report it resolves', async () => {
    await run()

    expect(logger.info).toHaveBeenCalledWith({
      event: 'moderation.removal',
      action: 'remove_post',
      adminId: 'admin1',
      targetUserId: 'author1',
      postId: 'p1',
      reportId: 'r1',
      reportReason: 'SPAM',
      closedReportIds: ['r1', 'r3'],
      note: null,
    }, 'moderation.removal')
    expect(mockCapture).toHaveBeenCalledWith('moderation.removal', expect.objectContaining({
      tags: expect.objectContaining({ 'moderation.action': 'remove_post', 'report.id': 'r1' }),
    }))
  })

  test('403 for a non-admin, before reading anything', async () => {
    await expect(run(makeEvent('user9'))).rejects.toMatchObject({ statusCode: 403 })
    expect(mockReportFindUnique).not.toHaveBeenCalled()
    expect(mockPostDelete).not.toHaveBeenCalled()
  })

  test('400 without a post id', async () => {
    mockGetRouterParam.mockReturnValue(undefined)
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
  })

  test('400 without a reportId', async () => {
    mockGetQuery.mockReturnValue({})
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
  })

  test('404 for an unknown report', async () => {
    mockReportFindUnique.mockResolvedValue(null)
    await expect(run()).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Report not found' })
    expect(mockPostDelete).not.toHaveBeenCalled()
  })

  test('404 when the post is already gone', async () => {
    mockPostFindUnique.mockResolvedValue(null)
    await expect(run()).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Post not found' })
    expect(mockPostDelete).not.toHaveBeenCalled()
  })

  test.each([
    ['a user report', { id: 'r1', isPostReport: false, postId: null, reason: 'SPAM' }],
    ['a report of another post', { id: 'r1', isPostReport: true, postId: 'p2', reason: 'SPAM' }],
  ])('400 for %s', async (_label, report) => {
    mockReportFindUnique.mockResolvedValue(report)
    await expect(run()).rejects.toMatchObject({ statusCode: 400 })
    expect(mockPostDelete).not.toHaveBeenCalled()
  })

  test('404, nothing resolved and no files removed, when the post vanishes before the lock', async () => {
    mockQueryRaw.mockResolvedValue([])

    await expect(run()).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Post not found' })
    expect(mockReportUpdateMany).not.toHaveBeenCalled()
    expect(mockPostDelete).not.toHaveBeenCalled()
    expect(mockRemovePostPhotoObjects).not.toHaveBeenCalled()
    expect(mockCapture).not.toHaveBeenCalled()
  })

  test('500 on an unexpected error, logged with the route', async () => {
    const dbError = new Error('connection reset')
    mockTransaction.mockRejectedValue(dbError)

    await expect(run()).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to remove post' })
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ err: dbError, route: ROUTE }), expect.any(String))
    expect(mockRemovePostPhotoObjects).not.toHaveBeenCalled()
  })
})
