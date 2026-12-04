import type { Prisma, StandaloneWorkoutOrigin, WorkoutRatingValue } from '@prisma/client'

/**
 * Private workout ratings: a like or dislike, with an optional comment, on one
 * COMPLETED session of either kind. Owner-only like all workout data (ADR 001):
 * no social payload selects a rating. Client contract:
 * docs/API_CONTRACT_WORKOUT_RATINGS.md.
 *
 * A rating hangs off the session, never the workout id: owned standalone
 * workouts are archived and re-created on edit, and the session already points
 * at the exact template it was logged against.
 */

/** Matches the WorkoutRating_comment_length_check CHECK, and the notes limit elsewhere. */
export const WORKOUT_RATING_COMMENT_MAX = 500

export const WORKOUT_RATING_VALUES: readonly WorkoutRatingValue[] = ['LIKED', 'DISLIKED']

/** Which session table a rating route addresses. */
export type RatedSessionKind = 'PROGRAM' | 'STANDALONE'

/** The `rating` every session read embeds: `{ value, comment, updatedAt } | null`. */
export const workoutRatingSelect = {
  value: true,
  comment: true,
  updatedAt: true,
} satisfies Prisma.WorkoutRatingSelect

export type WorkoutRatingPayload = Prisma.WorkoutRatingGetPayload<{ select: typeof workoutRatingSelect }>

export interface WorkoutRatingInput {
  value: WorkoutRatingValue
  /** Trimmed; null when absent, null or blank. */
  comment: string | null
}

function invalid(field: string, message: string): never {
  throw createError({ statusCode: 400, statusMessage: message, data: { field } })
}

/**
 * A PUT body: `{ value: 'LIKED' | 'DISLIKED', comment?: string | null }`.
 * The comment is trimmed, a blank one becomes null, and its length is counted
 * in code points, as the database's char_length counts it.
 * @throws {H3Error} 400 with `data.field`
 */
export function parseWorkoutRatingInput(body: unknown): WorkoutRatingInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    invalid('body', 'Request body must be an object')
  }
  const raw = body as { value?: unknown, comment?: unknown }

  if (typeof raw.value !== 'string' || !WORKOUT_RATING_VALUES.includes(raw.value as WorkoutRatingValue)) {
    invalid('value', `value must be one of ${WORKOUT_RATING_VALUES.join(', ')}`)
  }

  let comment: string | null = null
  if (raw.comment !== undefined && raw.comment !== null) {
    if (typeof raw.comment !== 'string') invalid('comment', 'comment must be a string')
    const text = raw.comment.trim()
    if ([...text].length > WORKOUT_RATING_COMMENT_MAX) {
      invalid('comment', `comment must be ${WORKOUT_RATING_COMMENT_MAX} characters or less`)
    }
    comment = text === '' ? null : text
  }

  return { value: raw.value as WorkoutRatingValue, comment }
}

/** The session's status, or a 404 when it is missing or another user's. */
async function ownedSessionStatus(kind: RatedSessionKind, sessionId: string, userId: string) {
  const query = { where: { id: sessionId }, select: { userId: true, status: true } }
  const session = kind === 'PROGRAM'
    ? await prisma.workoutSession.findUnique(query)
    : await prisma.standaloneWorkoutSession.findUnique(query)
  if (!session || session.userId !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }
  return session.status
}

/** The unique key of a session's rating. */
function ratingKey(kind: RatedSessionKind, sessionId: string) {
  return kind === 'PROGRAM' ? { workoutSessionId: sessionId } : { standaloneSessionId: sessionId }
}

/**
 * Sets the caller's rating on one of their COMPLETED sessions, replacing any
 * earlier one. One statement (INSERT … ON CONFLICT), so two concurrent PUTs
 * both succeed and the later one wins.
 * @throws {H3Error} 404 missing or another user's session, 409 not COMPLETED
 */
export async function rateSession(
  kind: RatedSessionKind,
  sessionId: string,
  userId: string,
  input: WorkoutRatingInput,
): Promise<WorkoutRatingPayload> {
  const status = await ownedSessionStatus(kind, sessionId, userId)
  if (status !== 'COMPLETED') {
    throw createError({ statusCode: 409, statusMessage: 'Only a completed workout can be rated' })
  }

  const key = ratingKey(kind, sessionId)
  try {
    return await prisma.workoutRating.upsert({
      where: key,
      create: { userId, ...key, value: input.value, comment: input.comment },
      update: { value: input.value, comment: input.comment },
      select: workoutRatingSelect,
    })
  } catch (error) {
    // The session was deleted between the lookup and the write.
    if ((error as { code?: string }).code === 'P2003') {
      throw createError({ statusCode: 404, statusMessage: 'Session not found' })
    }
    throw error
  }
}

/**
 * Removes the caller's rating from one of their sessions, whatever its status.
 * Idempotent: clearing a session with no rating succeeds.
 * @throws {H3Error} 404 missing or another user's session
 */
export async function clearSessionRating(kind: RatedSessionKind, sessionId: string, userId: string): Promise<void> {
  await ownedSessionStatus(kind, sessionId, userId)
  await prisma.workoutRating.deleteMany({ where: ratingKey(kind, sessionId) })
}

// ── Reads for the future workout generator (no route) ───────────────────────

/** Most rated sessions listRatedSessionsForUser returns in one call. */
export const RATED_SESSIONS_MAX = 100

const exerciseSummarySelect = { id: true, name: true, slug: true } satisfies Prisma.ExerciseSelect

export type RatedExercise = Prisma.ExerciseGetPayload<{ select: typeof exerciseSummarySelect }>

export interface RatedSession {
  kind: RatedSessionKind
  sessionId: string
  completedAt: Date | null
  value: WorkoutRatingValue
  /**
   * The user's own words, stored as typed. UNTRUSTED: delimit and escape it
   * as data before it goes anywhere near a model prompt.
   */
  comment: string | null
  /** When the rating was last set. */
  ratedAt: Date
  /** The program's name for PROGRAM, the workout's name for STANDALONE. */
  workoutName: string | null
  /** 'PROGRAM' for a program day; the standalone workout's origin otherwise. */
  origin: 'PROGRAM' | StandaloneWorkoutOrigin
  /** The program day the session logged; null for STANDALONE. */
  programPosition: { weekNumber: number, dayNumber: number } | null
  /** The exact template the session logged against; null for PROGRAM. */
  standaloneWorkoutId: string | null
  /**
   * The distinct catalog exercises the user logged a set of, in the order
   * first logged. A program session's swaps are applied; ad-hoc sets, which
   * name no catalog exercise, are left out.
   */
  exercises: RatedExercise[]
}

const ratedSessionSelect = {
  value: true,
  comment: true,
  updatedAt: true,
  workoutSession: {
    select: {
      id: true,
      completedAt: true,
      weekNumber: true,
      dayNumber: true,
      userProgram: { select: { program: { select: { name: true } } } },
      workoutExerciseSwaps: {
        select: { programExerciseId: true, replacementExercise: { select: exerciseSummarySelect } },
      },
      completedSets: {
        orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
        select: {
          programExercise: { select: { id: true, exercise: { select: exerciseSummarySelect } } },
          exerciseSet: {
            select: { programExercise: { select: { id: true, exercise: { select: exerciseSummarySelect } } } },
          },
        },
      },
    },
  },
  standaloneSession: {
    select: {
      id: true,
      completedAt: true,
      standaloneWorkout: { select: { id: true, name: true, origin: true } },
      completedSets: {
        orderBy: [{ completedAt: 'asc' }, { id: 'asc' }],
        select: {
          set: { select: { standaloneWorkoutExercise: { select: { exercise: { select: exerciseSummarySelect } } } } },
        },
      },
    },
  },
} satisfies Prisma.WorkoutRatingSelect

type RatedRow = Prisma.WorkoutRatingGetPayload<{ select: typeof ratedSessionSelect }>

/** Drops repeats and gaps, keeping first-seen order. */
function distinctExercises(exercises: (RatedExercise | null | undefined)[]): RatedExercise[] {
  const seen = new Map<string, RatedExercise>()
  for (const exercise of exercises) {
    if (exercise && !seen.has(exercise.id)) seen.set(exercise.id, exercise)
  }
  return [...seen.values()]
}

function toRatedSession(row: RatedRow): RatedSession | null {
  const rating = { value: row.value, comment: row.comment, ratedAt: row.updatedAt }

  const program = row.workoutSession
  if (program) {
    const swaps = new Map(program.workoutExerciseSwaps.map(s => [s.programExerciseId, s.replacementExercise]))
    const logged = program.completedSets.map((set) => {
      const slot = set.programExercise ?? set.exerciseSet?.programExercise
      return slot ? (swaps.get(slot.id) ?? slot.exercise) : null
    })
    return {
      kind: 'PROGRAM',
      sessionId: program.id,
      completedAt: program.completedAt,
      ...rating,
      workoutName: program.userProgram.program.name,
      origin: 'PROGRAM',
      programPosition: { weekNumber: program.weekNumber, dayNumber: program.dayNumber },
      standaloneWorkoutId: null,
      exercises: distinctExercises(logged),
    }
  }

  const standalone = row.standaloneSession
  if (standalone) {
    return {
      kind: 'STANDALONE',
      sessionId: standalone.id,
      completedAt: standalone.completedAt,
      ...rating,
      workoutName: standalone.standaloneWorkout.name,
      origin: standalone.standaloneWorkout.origin,
      programPosition: null,
      standaloneWorkoutId: standalone.standaloneWorkout.id,
      exercises: distinctExercises(standalone.completedSets.map(s => s.set?.standaloneWorkoutExercise.exercise)),
    }
  }

  // Unreachable while WorkoutRating_one_session_check holds.
  return null
}

/**
 * A user's most recently rated sessions, newest rating first, for the future
 * AI workout generator. Each carries the verdict, the comment (untrusted user
 * text), the workout's name and origin, and the distinct catalog exercises
 * logged. Owner-scoped: pass only the user the result is for.
 * @param limit 1..RATED_SESSIONS_MAX; larger values are clamped.
 */
export async function listRatedSessionsForUser(userId: string, limit = 20): Promise<RatedSession[]> {
  if (!userId) throw new Error('listRatedSessionsForUser requires a userId')
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer')

  const rows = await prisma.workoutRating.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: Math.min(limit, RATED_SESSIONS_MAX),
    select: ratedSessionSelect,
  })
  return rows.map(toRatedSession).filter((s): s is RatedSession => s !== null)
}
