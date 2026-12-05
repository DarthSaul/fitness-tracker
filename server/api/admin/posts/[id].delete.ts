defineRouteMeta({
  openAPI: {
    tags: ['Admin'],
    summary: 'Remove a reported post (moderators only)',
    description:
      'Deletes one post in answer to a report, leaving the author\'s account alone: '
      + '`?reportId=<id>&note=<optional, up to 500>`. The report must be about this post. In one transaction, '
      + 'every open report of the post is resolved (`resolution` is "Removed post", plus ": <note>") and the post '
      + 'is deleted with its reactions, photo rows and notifications; the photo files are then removed from '
      + 'Storage. Logged as `moderation.removal` with the report it resolves. Callers must be listed in '
      + '`NUXT_ADMIN_USER_IDS`. Runbook: docs/social/MODERATION.md.',
    responses: {
      200: { description: 'Removed — `{ removed: "post", postId, authorId, reportId, closedReportIds }`' },
      400: { description: 'Missing post id or reportId, a note over 500 characters, or the report is not about this post' },
      403: { description: 'Not an admin' },
      404: { description: 'Report or post not found' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'DELETE /api/admin/posts/:id'

export default defineEventHandler(async (event) => {
  const adminId = requireAdmin(event)
  const log = event.context.logger ?? logger

  const postId = getRouterParam(event, 'id')?.trim()
  if (!postId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing post id' })
  }
  const { reportId, note } = parseModerationQuery(event)
  const postNotFound = () => createError({ statusCode: 404, statusMessage: 'Post not found' })

  try {
    const report = await prisma.report.findUnique({
      where: { id: reportId },
      select: { id: true, isPostReport: true, postId: true, reason: true },
    })
    if (!report) {
      throw createError({ statusCode: 404, statusMessage: 'Report not found' })
    }
    // Photos are fixed once posted, so this list can't change before the delete.
    const post = await prisma.post.findUnique({
      where: { id: postId },
      select: { authorId: true, photos: { select: { storagePath: true } } },
    })
    if (!post) throw postNotFound()
    if (!report.isPostReport || report.postId !== postId) {
      throw createError({ statusCode: 400, statusMessage: 'Report is not about this post' })
    }

    // Resolve first: deleting the post nulls each report's postId, after which
    // they can no longer be found by post. One transaction, so a post that
    // vanishes meanwhile (count 0) leaves its reports untouched.
    const resolution = note ? `Removed post: ${note}` : 'Removed post'
    const closedReportIds = await prisma.$transaction(async (tx) => {
      const open = await tx.report.findMany({
        where: { postId, resolvedAt: null },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      })
      const ids = open.map(r => r.id)
      await tx.report.updateMany({
        where: { id: { in: ids }, resolvedAt: null },
        data: { resolvedAt: new Date(), resolution },
      })
      const { count } = await tx.post.deleteMany({ where: { id: postId } })
      if (count === 0) throw postNotFound()
      return ids
    })

    // PostPhoto rows cascaded; their Storage objects don't. Best-effort.
    await removePostPhotoObjects(post.photos.map(p => p.storagePath), log, ROUTE)

    recordModerationRemoval(log, {
      action: 'remove_post',
      adminId,
      targetUserId: post.authorId,
      postId,
      reportId,
      reportReason: report.reason,
      closedReportIds,
      note,
    })

    return { removed: 'post' as const, postId, authorId: post.authorId, reportId, closedReportIds }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    log.error({ err: error, route: ROUTE, postId, reportId }, `[${ROUTE}] Failed to remove post`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to remove post' })
  }
})
