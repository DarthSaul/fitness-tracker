import type { CorePlan } from '../../../utils/core-workouts'

defineRouteMeta({
  openAPI: {
    tags: ['Workouts'],
    summary: 'Create or replace the core workout for a session',
    description: 'Saves the timed core circuit plan for a workout session: global work/rest seconds and an ordered list of core exercise IDs (each entry is one interval; array index drives the order). Alternatively send only `standaloneWorkoutId`, a curated interval workout (Core Strength): its timing and intervals are copied into the plan and it is recorded as `sourceStandaloneWorkout`; a hand-built plan clears that. Replaces any previously saved plan; on an in-progress session it also clears the plan\'s completion state, while on an editing or completed session completion is left untouched. The interval timer runs client-side. Works on a session in any status (in progress, editing or completed), so a finished workout can be corrected without an active program.',
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string' }, description: 'WorkoutSession CUID' },
    ],
    responses: {
      200: { description: 'Saved core workout with ordered exercises' },
      400: { description: 'Missing or invalid fields, both body forms at once, a non-core exercise, or a workout that is not an interval workout' },
      401: { description: 'Unauthorized' },
      404: { description: 'Session, exercise or workout not found' },
      409: { description: 'Concurrent save' },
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
    const body = await readBody(event)
    const { timeSeconds, restSeconds, exerciseIds, standaloneWorkoutId } = body || {}
    const fromWorkout = standaloneWorkoutId !== undefined

    if (fromWorkout) {
      if (timeSeconds !== undefined || restSeconds !== undefined || exerciseIds !== undefined) {
        throw createError({ statusCode: 400, statusMessage: 'Send either standaloneWorkoutId or timeSeconds, restSeconds and exerciseIds, not both' })
      }
      if (typeof standaloneWorkoutId !== 'string' || !standaloneWorkoutId.trim()) {
        throw createError({ statusCode: 400, statusMessage: 'standaloneWorkoutId must be a workout ID string' })
      }
    } else if (!Number.isInteger(timeSeconds) || timeSeconds < 1 || timeSeconds > 3600) {
      throw createError({ statusCode: 400, statusMessage: 'timeSeconds must be an integer between 1 and 3600' })
    }
    if (!fromWorkout) {
      if (!Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 3600) {
        throw createError({ statusCode: 400, statusMessage: 'restSeconds must be an integer between 0 and 3600' })
      }
      if (!Array.isArray(exerciseIds) || exerciseIds.length === 0) {
        throw createError({ statusCode: 400, statusMessage: 'exerciseIds must be a non-empty array' })
      }
      if (exerciseIds.length > 50) {
        throw createError({ statusCode: 400, statusMessage: 'exerciseIds must contain 50 or fewer entries' })
      }
      if (exerciseIds.some((exerciseId: unknown) => typeof exerciseId !== 'string' || !exerciseId.trim())) {
        throw createError({ statusCode: 400, statusMessage: 'exerciseIds must contain exercise ID strings' })
      }
    }

    // Wrap in transaction so the plan replacement (upsert + delete + recreate
    // of ordered entries) is atomic and cannot interleave with a concurrent save
    const coreWorkout = await prisma.$transaction(async (tx) => {
      const session = await tx.workoutSession.findUnique({ where: { id } })

      if (!session) {
        throw createError({ statusCode: 404, statusMessage: 'Session not found' })
      }

      if (session.userId !== userId) {
        throw createError({ statusCode: 404, statusMessage: 'Not Found' })
      }

      // A curated interval workout is copied, never linked: the plan stays as
      // it was saved, whatever happens to the source.
      const plan: CorePlan = fromWorkout
        ? await intervalWorkoutPlan(tx, standaloneWorkoutId, userId)
        : { timeSeconds, restSeconds, exerciseIds }
      const sourceStandaloneWorkoutId = fromWorkout ? standaloneWorkoutId as string : null

      // Duplicates in the circuit are allowed; validate each distinct exercise once
      const uniqueIds = [...new Set(plan.exerciseIds)]
      const exercises = await tx.exercise.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true, isCore: true },
      })

      if (exercises.length !== uniqueIds.length) {
        throw createError({ statusCode: 404, statusMessage: 'Exercise not found' })
      }

      if (exercises.some((exercise: { isCore: boolean }) => !exercise.isCore)) {
        throw createError({ statusCode: 400, statusMessage: 'All exercises must be core exercises' })
      }

      const saved = await tx.coreWorkout.upsert({
        where: { workoutSessionId: id },
        // Re-planning restarts the circuit mid-workout, but must not un-complete
        // it when a finished session is being edited.
        update: session.status === 'IN_PROGRESS'
          ? { timeSeconds: plan.timeSeconds, restSeconds: plan.restSeconds, sourceStandaloneWorkoutId, completedAt: null }
          : { timeSeconds: plan.timeSeconds, restSeconds: plan.restSeconds, sourceStandaloneWorkoutId },
        create: { workoutSessionId: id, timeSeconds: plan.timeSeconds, restSeconds: plan.restSeconds, sourceStandaloneWorkoutId },
      })

      await tx.coreWorkoutExercise.deleteMany({ where: { coreWorkoutId: saved.id } })

      await tx.coreWorkoutExercise.createMany({
        data: plan.exerciseIds.map((exerciseId, index) => ({
          coreWorkoutId: saved.id,
          exerciseId,
          order: index + 1,
        })),
      })

      return tx.coreWorkout.findUnique({ where: { id: saved.id }, include: coreWorkoutInclude })
    })

    return coreWorkout
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    if ((error as { code?: string }).code === 'P2002') {
      throw createError({ statusCode: 409, statusMessage: 'Core workout was saved concurrently — retry' })
    }
    ;(event.context.logger ?? logger).error({ err: error, route: 'PUT /api/workouts/:id/core-workout' }, '[PUT /api/workouts/:id/core-workout] Failed to save core workout')
    throw createError({ statusCode: 500, statusMessage: 'Failed to save core workout' })
  }
})
