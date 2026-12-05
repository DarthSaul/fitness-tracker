defineRouteMeta({
  openAPI: {
    tags: ['Auth'],
    summary: 'Delete account',
    description:
      'Permanently deletes the authenticated user and all associated data: identities, refresh tokens, '
      + 'device tokens, saved programs, workout history, PT routines, notes and feedback (database rows '
      + 'cascade from the User record). For email/password identities the Supabase Auth user is deleted '
      + 'first, and feedback screenshots and post photos are removed from storage. Required for App Store account-deletion '
      + 'compliance (Guideline 5.1.1(v)). Web clients get their session cookie cleared; native clients '
      + 'should discard their JWT pair — the refresh tokens are already gone.',
    responses: {
      200: { description: 'Account deleted', content: { 'application/json': { schema: { $ref: '#/components/schemas/SuccessResponse' } } } },
      401: { description: 'Unauthorized' },
      404: { description: 'User not found' },
      500: { description: 'Deletion failed — always safe to retry. Deletion may have partly completed (external auth cleanup is not rolled back); a retry resumes and finishes it. The account row and session remain until the final database delete succeeds.' },
    },
  },
})

export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string

  try {
    // Shared with the moderator's DELETE /api/admin/users/:id: Supabase Auth
    // user first, then Storage, then the User row and its cascade.
    await deleteUserAccount(userId, event.context.logger ?? logger, 'DELETE /api/auth/me')

    // Clears the cookie for web clients; a no-op for JWT clients, whose access
    // token expires within 15 minutes and whose refresh tokens just cascaded.
    await clearUserSession(event)

    return { success: true }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'DELETE /api/auth/me' }, '[DELETE /api/auth/me] Failed to delete account')
    throw createError({ statusCode: 500, statusMessage: 'Failed to delete account. Please try again.' })
  }
})
