defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Rate a completed standalone workout session',
    description: 'Sets the caller\'s private rating on one of their COMPLETED standalone sessions (on-demand catalog, custom or freestyle): `{ value: "LIKED" | "DISLIKED", comment?: string | null }`. Re-rating replaces the earlier rating. The comment is trimmed, at most 500 characters, and a blank one is stored as null. Owner-only: another user\'s session is 404. Ratings never appear in posts, feeds or profiles. Contract: docs/API_CONTRACT_WORKOUT_RATINGS.md.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
    ],
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['value'],
            properties: {
              value: { type: 'string', enum: ['LIKED', 'DISLIKED'] },
              comment: { type: ['string', 'null'], description: 'At most 500 characters after trimming; blank or null is stored as null' },
            },
          },
        },
      },
    },
    responses: {
      200: { description: '`{ rating: { value, comment, updatedAt } }`' },
      400: { description: 'Missing session ID, or invalid value or comment (`data.field` names it)' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session not found, or another user\'s' },
      409: { description: 'The session is not COMPLETED' },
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
    const input = parseWorkoutRatingInput(await readBody(event))
    return { rating: await rateSession('STANDALONE', id, userId, input) }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: 'PUT /api/standalone-workout-sessions/:id/rating' }, '[PUT /api/standalone-workout-sessions/:id/rating] Failed to rate workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to rate workout' })
  }
})
