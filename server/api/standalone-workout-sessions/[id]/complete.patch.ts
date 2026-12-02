import type { Prisma } from '@prisma/client'

defineRouteMeta({
  openAPI: {
    tags: ['Standalone Workout Sessions'],
    summary: 'Complete a standalone workout session',
    description: 'Marks a standalone workout session as completed. This never touches any program position — standalone sessions are fully isolated from program progress. Accepts an optional completedAt for backdating. A freestyle session (its workout is a draft) also takes `keep` (required) and an optional `name`: keep=true adds the workout to My Workouts, with each logged set\'s reps and weight as its prescription; keep=false archives it. Either way the session and its history stay. Finishing a freestyle session with no logged sets is 400 (delete the session to abandon it). `keep` and `name` are ignored for other sessions. Contract: docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'StandaloneWorkoutSession CUID' },
    ],
    requestBody: {
      required: false,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              completedAt: { type: 'string', format: 'date-time', description: 'Backdate; not in the future' },
              keep: { type: 'boolean', description: 'Freestyle only, and required there: keep the workout in My Workouts' },
              name: { type: 'string', description: 'Freestyle only: rename the workout, at most 100 characters; blank keeps its name' },
            },
          },
        },
      },
    },
    responses: {
      200: { description: 'Session marked completed' },
      400: { description: 'Missing session ID, invalid completedAt, keep or name, keep missing for a freestyle session, or a freestyle session with no logged sets' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session not found' },
      409: { description: 'Session already completed; or keep=true when the caller already has 100 workouts' },
      500: { description: 'Internal server error' },
    },
  },
})

const ROUTE = 'PATCH /api/standalone-workout-sessions/:id/complete'

/**
 * Finishes a freestyle session and settles its draft: kept (into My
 * Workouts, logged values as the prescription) or archived. Under the draft
 * lock, so no exercise or set is added or removed meanwhile.
 */
async function finishFreestyle(
  tx: Prisma.TransactionClient,
  id: string,
  userId: string,
  { keep, name, completedAt }: { keep: boolean, name: string | null, completedAt: Date },
) {
  const workoutId = await lockFreestyleDraft(tx, id, userId)
  // Waits for any set being logged (sets.post holds KEY SHARE on the session)
  // and makes later ones wait for this commit and then see COMPLETED, so every
  // accepted log is in the snapshot below.
  await tx.$queryRaw`SELECT 1 FROM "StandaloneWorkoutSession" WHERE "id" = ${id} FOR UPDATE`

  const logged = await tx.standaloneCompletedSet.findMany({
    where: { standaloneWorkoutSessionId: id },
    select: { standaloneWorkoutSetId: true, reps: true, weight: true },
  })
  if (logged.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Log at least one set before finishing, or delete the session to abandon it' })
  }

  const rename = name ? { name } : {}
  if (keep) {
    const { activeWorkoutsMax } = CUSTOM_WORKOUT_LIMITS
    const owned = await tx.standaloneWorkout.count({ where: { ownerId: userId, archivedAt: null, isDraft: false } })
    if (owned >= activeWorkoutsMax) {
      throw createError({ statusCode: 409, statusMessage: `You can have at most ${activeWorkoutsMax} workouts; finish with keep: false or delete one first` })
    }
    // Freestyle template sets start blank, so what was logged becomes the plan.
    for (const set of logged) {
      if (!set.standaloneWorkoutSetId) continue
      await tx.standaloneWorkoutSet.update({ where: { id: set.standaloneWorkoutSetId }, data: prescriptionFromLogged(set) })
    }
    await tx.standaloneWorkout.update({ where: { id: workoutId }, data: { isDraft: false, ...rename } })
  } else {
    await tx.standaloneWorkout.update({ where: { id: workoutId }, data: { archivedAt: new Date(), ...rename } })
  }

  return tx.standaloneWorkoutSession.update({ where: { id }, data: { status: 'COMPLETED', completedAt } })
}

export default defineEventHandler(async (event) => {
  const userId = event.context.userId as string
  const id = getRouterParam(event, 'id')

  if (!id?.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'Missing session ID' })
  }

  try {
    const body = await readBody(event)
    // `in` requires an object operand — guard against primitive JSON bodies so
    // malformed input is a 400, not a thrown TypeError surfaced as 500.
    const isObject = typeof body === 'object' && body !== null
    const hasExplicitDate = isObject && 'completedAt' in body
    let completedAtDate: Date

    if (!hasExplicitDate) {
      completedAtDate = new Date()
    } else if (body.completedAt === null) {
      // A COMPLETED session must have a completedAt, or history.get.ts (which
      // filters `completedAt: { not: null }`) would never surface it.
      throw createError({ statusCode: 400, statusMessage: 'completedAt cannot be null when completing a session' })
    } else {
      completedAtDate = new Date(body.completedAt)
      if (isNaN(completedAtDate.getTime())) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid completedAt date' })
      }
      if (completedAtDate.getTime() > Date.now()) {
        throw createError({ statusCode: 400, statusMessage: 'completedAt cannot be in the future' })
      }
    }

    // A workout only ever stops being a draft, so a session that is not a
    // freestyle one now never becomes one: the plain path below stays safe.
    const freestyle = await prisma.standaloneWorkoutSession.findFirst({
      where: { id, userId, standaloneWorkout: { isDraft: true } },
      select: { id: true },
    })

    let updatedSession
    if (freestyle) {
      // keep and name are freestyle-only; other sessions ignore them entirely.
      const keep: unknown = isObject ? body.keep : undefined
      if (keep === undefined) {
        throw createError({ statusCode: 400, statusMessage: 'keep is required to finish a freestyle session', data: { field: 'keep' } })
      }
      if (typeof keep !== 'boolean') {
        throw createError({ statusCode: 400, statusMessage: 'keep must be a boolean', data: { field: 'keep' } })
      }
      const name = parseFreestyleName(isObject ? body.name : undefined)
      updatedSession = await prisma.$transaction((tx) => finishFreestyle(tx, id, userId, { keep, name, completedAt: completedAtDate }))
    } else {
      // Complete the session with a single conditional update. The
      // `status: { not: 'COMPLETED' }` + `userId` filter revalidates the row at
      // write time, so there is no read-then-write gap: a concurrent completion
      // or deletion matches zero rows instead of causing a lost update (an
      // overwritten completedAt), two racing completions both succeeding, or a
      // P2025-driven 500. (`{ not: 'COMPLETED' }` — rather than only
      // 'IN_PROGRESS' — keeps an EDITING session completable, as before.)
      const { count } = await prisma.standaloneWorkoutSession.updateMany({
        where: { id, userId, status: { not: 'COMPLETED' } },
        data: { status: 'COMPLETED', completedAt: completedAtDate },
      })

      if (count === 0) {
        // Nothing matched — re-read to map the reason. Since the filter excludes
        // only COMPLETED rows, an owned row that failed to match is already
        // completed (409); a missing row (e.g. concurrently deleted) or one owned
        // by another user is a 404.
        const current = await prisma.standaloneWorkoutSession.findUnique({
          where: { id },
          select: { userId: true },
        })
        // A missing row and one owned by another user return the SAME 404 so a
        // caller cannot distinguish "does not exist" from "not yours".
        if (!current || current.userId !== userId) {
          throw createError({ statusCode: 404, statusMessage: 'Session not found' })
        }
        throw createError({ statusCode: 409, statusMessage: 'Session already completed' })
      }
    }

    // A finished workout no longer needs the "finish your workout" nudge.
    // Best-effort: the completion has committed, and the sweep dismisses any
    // reminder this misses.
    await dismissUnfinishedReminder(userId, id).catch((err: unknown) => {
      ;(event.context.logger ?? logger).warn({ err, route: ROUTE }, `[${ROUTE}] Failed to dismiss unfinished-workout reminder`)
    })

    // updateMany returns only a count; read the completed row for the response.
    updatedSession ??= await prisma.standaloneWorkoutSession.findUnique({
      where: { id },
    })

    return { session: updatedSession }
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    ;(event.context.logger ?? logger).error({ err: error, route: ROUTE }, `[${ROUTE}] Failed to complete session`)
    throw createError({ statusCode: 500, statusMessage: 'Failed to complete standalone workout session' })
  }
})
