defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Clear a standalone workout session\'s rating',
    description: 'Removes the caller\'s private rating from one of their standalone sessions, whatever its status. Idempotent: clearing a session with no rating also returns `{ rating: null }`. Owner-only: another user\'s session is 404. Contract: docs/API_CONTRACT_WORKOUT_RATINGS.md.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
    ],
    responses: {
      200: { description: '`{ rating: null }`' },
      400: { description: 'Missing session ID' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session not found, or another user\'s' },
      500: { description: 'Internal server error' },
    },
  },
})

export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')

  if (!id?.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session ID' })
  }

  try {
    await clearSessionRating('STANDALONE', id, userId)
    return { rating: null }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'DELETE /api/standalone-workout-sessions/:id/rating' }, '[DELETE /api/standalone-workout-sessions/:id/rating] Failed to clear rating')
    throw createError({ statusCode: 500, statusMessage: 'Failed to clear rating' })
  }
})
