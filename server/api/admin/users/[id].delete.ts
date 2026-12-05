defineRouteMeta({
  openAPI: {
    tags: ['Admin'],
    summary: "Remove a user's account (moderators only)",
    description:
      'Permanently deletes another user\'s account in answer to a report: `?reportId=<id>&note=<optional, up to 500>`. '
      + 'The report must be about this user (a report of one of their posts counts). Runs the same cleanup as '
      + '`DELETE /api/auth/me`: the Supabase Auth user, feedback screenshots and post photos in Storage, then the '
      + 'User row, whose cascade takes their posts, reactions, follows, blocks, device and refresh tokens, '
      + 'notifications and every report made by or about them. Each removal is logged as `moderation.removal` with '
      + 'the report it resolves. Callers must be listed in `NUXT_ADMIN_USER_IDS`. Runbook: docs/social/MODERATION.md.',
    responses: {
      200: { description: 'Removed — `{ removed: "account", userId, reportId, closedReportIds }`' },
      400: { description: 'Missing user id or reportId, a note over 500 characters, the report is about someone else, or the caller themselves' },
      403: { description: 'Not an admin' },
      404: { description: 'Report or user not found' },
      500: { description: 'Removal failed — safe to retry; see DELETE /api/auth/me' },
    },
  },
})

const ROUTE = 'DELETE /api/admin/users/:id'

export default defineEventHandler(async (event) => {
  const adminId = await requireAdmin(event)
  const log = event.context.logger ?? logger

  const userId = getRouterParam(event, 'id')?.trim()
  if (!userId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing user id' })
  }
  if (userId === adminId) {
    throw createError({ statusCode: 400, statusMessage: 'Use DELETE /api/auth/me to delete your own account' })
  }
  const { reportId, note } = parseModerationQuery(event)

  try {
    const report = await prisma.report.findUnique({
      where: { id: reportId },
      select: { id: true, reportedUserId: true, reason: true },
    })
    if (!report) {
      throw createError({ statusCode: 404, statusMessage: 'Report not found' })
    }
    if (report.reportedUserId !== userId) {
      throw createError({ statusCode: 400, statusMessage: 'Report is not about this user' })
    }

    // Reports about the user, and reports they filed, cascade with the
    // account, so list the open ones now: the audit record is the only place
    // they will still be named.
    const open = await prisma.report.findMany({
      where: { resolvedAt: null, OR: [{ reportedUserId: userId }, { reporterId: userId }] },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    })

    await deleteUserAccount(userId, log, ROUTE)

    const closedReportIds = open.map(r => r.id)
    recordModerationRemoval(log, {
      action: 'remove_account',
      adminId,
      targetUserId: userId,
      postId: null,
      reportId,
      reportReason: report.reason,
      closedReportIds,
      note,
    })

    return { removed: 'account' as const, userId, reportId, closedReportIds }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    log.error({ err: error, route: ROUTE, userId, reportId }, `[${ROUTE}] Failed to remove account`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to remove account' })
  }
})
