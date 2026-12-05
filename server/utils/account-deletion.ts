/** The logger methods this needs; a pino logger or the request's child. */
interface Log { error: (obj: object, msg: string) => void }

/**
 * Permanently deletes a user and everything they own. Shared by the user's own
 * `DELETE /api/auth/me` and a moderator's `DELETE /api/admin/users/:id`
 * (docs/social/MODERATION.md), so an account removed for a report is cleaned
 * up exactly as thoroughly as one its owner deleted.
 *
 * Order matters, and makes the whole operation safe to retry:
 *  1. the Supabase Auth (GoTrue) user behind each email identity — if this
 *     fails nothing has been removed yet;
 *  2. feedback screenshots and post photos in Storage — best-effort, logged
 *     with their paths for manual cleanup;
 *  3. the `User` row, whose cascade takes identities, refresh and device
 *     tokens, programs, sessions, posts, photos, reactions, follows, blocks,
 *     notifications, feedback and every report made by or about the user.
 *
 * @param route Route label for log lines, e.g. `'DELETE /api/auth/me'`.
 * @throws {H3Error} 404 when the user doesn't exist; 500 when the Supabase
 *   Auth deletion fails (nothing has been deleted yet, so it is retryable).
 */
export async function deleteUserAccount(userId: string, log: Log, route: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      identities: { select: { provider: true, providerId: true } },
      feedback: { select: { screenshotPath: true } },
      postPhotos: { select: { storagePath: true } },
    },
  })
  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  // Delete the Supabase Auth user behind each email identity FIRST. The
  // reverse order would strand a live GoTrue user — personal data we could no
  // longer find, and an email that can never re-register. A 404 means the auth
  // user is already gone (a retry after a partial failure) and counts as success.
  for (const identity of user.identities) {
    if (identity.provider !== 'email') continue
    const { error } = await supabase.auth.admin.deleteUser(identity.providerId)
    if (error && error.status !== 404) {
      log.error({ err: error, route }, `[${route}] Supabase Auth user deletion failed`)
      throw createError({ statusCode: 500, statusMessage: 'Failed to delete account. Please try again.' })
    }
  }

  // Feedback screenshots live in Supabase Storage, outside the cascade.
  // Best-effort: a failure is logged loudly but must not strand the account
  // half-deleted — the paths are keyed by userId and recoverable from the log.
  const screenshotPaths = user.feedback
    .map(f => f.screenshotPath)
    .filter((path): path is string => Boolean(path))
  if (screenshotPaths.length > 0) {
    const { error } = await supabase.storage.from('feedback-screenshots').remove(screenshotPaths)
    if (error) {
      log.error({ err: error, route, screenshotPaths }, `[${route}] Feedback screenshot removal failed — clean up manually`)
    }
  }

  // Post photos (attached or not) likewise live in Storage. Best-effort; logs
  // the paths as `post_photos.orphaned` on failure.
  await removePostPhotoObjects(user.postPhotos.map(p => p.storagePath), log, route)

  // Every user-owned model carries onDelete: Cascade back to User.
  await prisma.user.delete({ where: { id: userId } })
}
