defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Start a freestyle session',
    description: 'Starts an empty workout that the caller builds while training. Creates a draft custom workout (origin USER, isDraft true) named `name`, or "Freestyle · <date>" in the caller\'s timezone, and an IN_PROGRESS session on it, in one transaction. Add exercises with POST …/:id/exercises, log sets with the usual POST …/:id/sets, and finish with PATCH …/:id/complete `{ keep }`. A draft is invisible outside its session. One freestyle session at a time: a second start is 409 with `data.sessionId`. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    requestBody: {
      required: false,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: { name: { type: 'string', description: 'Optional, at most 100 characters; blank uses the dated default' } },
          },
        },
      },
    },
    responses: {
      201: { description: '{ session, workout }, in the GET /api/standalone-workout-sessions/:id shape; workout.groups is empty' },
      400: { description: 'name is not a string, or is over 100 characters' },
      401: { description: 'Unauthorized' },
      409: { description: 'A freestyle session is already in progress; data.sessionId is its id' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'POST /api/standalone-workout-sessions/freestyle'

/**
 * The caller's unfinished freestyle session, if any: the session on their
 * open draft. Same predicate as the one-open-draft unique index, so this
 * check and that backstop agree.
 */
function findOpenFreestyle(db: Pick<typeof prisma, 'standaloneWorkoutSession'>, userId: string) {
  return db.standaloneWorkoutSession.findFirst({
    where: { userId, standaloneWorkout: { ownerId: userId, isDraft: true, archivedAt: null } },
    select: { id: true },
  })
}

function alreadyInProgress(sessionId: string | undefined): never {
  throw createError({
    statusCode: 409,
    statusMessage: 'A freestyle session is already in progress',
    data: { sessionId: sessionId ?? null },
  })
}

/** Starts a freestyle session on a new, empty draft workout. */
export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string

  try {
    const body = await readBody(event)
    const requestedName = parseFreestyleName(typeof body === 'object' && body !== null ? body.name : undefined)

    const detail = await prisma.$transaction(async (tx) => {
      const open = await findOpenFreestyle(tx, userId)
      if (open) alreadyInProgress(open.id)

      let name = requestedName
      if (!name) {
        const user = await tx.user.findUnique({ where: { id: userId }, select: { timezone: true } })
        name = freestyleDefaultName(user?.timezone)
      }

      // A concurrent start that passes the check above too is stopped by the
      // one-open-draft-per-user unique index (P2002, below).
      const workout = await tx.standaloneWorkout.create({
        data: {
          ownerId: userId,
          origin: 'USER',
          name,
          isDraft: true,
          sessions: { create: { userId, status: 'IN_PROGRESS' } },
        },
        select: { sessions: { select: { id: true } } },
      })
      return loadStandaloneSessionDetail(tx, workout.sessions[0]!.id)
    })

    event.node.res.statusCode = 201
    return detail
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    if ((error as { code?: string }).code === 'P2002') {
      const open = await findOpenFreestyle(prisma, userId).catch(() => null)
      alreadyInProgress(open?.id)
    }
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to start freestyle session`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to start freestyle session' })
  }
})
