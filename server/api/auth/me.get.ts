defineRouteMeta({
  openAPI: {
    tags: ['Auth'],
    summary: 'Current user profile',
    description:
      'Returns the authenticated user\'s own profile and settings (`meSelect`, server/utils/profile.ts): `id`, `email`, '
      + '`name`, `avatarUrl`, `ptRoutineInWorkout`, `profileVisibility` (`PUBLIC` | `PRIVATE`), `username`, `bio` '
      + '(string or null), `showActiveProgram`, `showWorkoutCount`, and the weekly goal settings `weeklyWorkoutGoalEnabled` '
      + '(boolean, default false), `weeklyWorkoutGoal` (1–7, default 3) and `weekStartDay` (SUNDAY…SATURDAY, default SUNDAY). '
      + 'Also `terms`, the Terms of Use acceptance state: `{ currentVersion, acceptedVersion, acceptedAt, accepted }` '
      + '(`acceptedVersion`/`acceptedAt` null until the user first accepts; `accepted` is true only for the current version). '
      + 'When `accepted` is false, show the terms and call POST /api/terms/accept before posting, uploading a post photo or setting a bio. '
      + 'The client is the gate today: the server enforces it only when NUXT_TERMS_ENFORCED=true. '
      + 'The email, the two `show…` settings and the weekly goal settings appear only in the caller\'s own /api/auth/me '
      + 'responses (this and PATCH), never in any response about another user.',
    responses: {
      200: { description: 'Current user profile' },
      401: { description: 'Unauthorized' },
      404: { description: 'User not found' },
      500: { description: 'Internal server error' },
    },
  },
})

export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: meSelect,
    })

    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'User not found' })
    }

    return toMePayload(user)
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/auth/me' }, '[GET /api/auth/me] Failed to fetch current user')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch current user' })
  }
})
