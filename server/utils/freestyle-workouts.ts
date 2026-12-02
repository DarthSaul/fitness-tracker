import type { Prisma } from '@prisma/client'
import { CUSTOM_WORKOUT_LIMITS } from './standalone-workouts'

/**
 * Freestyle sessions: an ordinary StandaloneWorkoutSession on a user-owned
 * workout that is still a draft (`isDraft`), built up exercise by exercise
 * while the user trains. Client contract:
 * docs/API_CONTRACT_CUSTOM_WORKOUTS.md § Freestyle.
 */

/** Sets an added exercise starts with when the client sends no setCount. */
export const FREESTYLE_DEFAULT_SET_COUNT = 1

/** "Freestyle · Dec 1, 2026", dated in `timeZone` (UTC when unset or invalid). */
export function freestyleDefaultName(timeZone: string | null | undefined, now: Date = new Date()): string {
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }
  let day: string
  try {
    day = new Intl.DateTimeFormat('en-US', { ...options, timeZone: timeZone ?? 'UTC' }).format(now)
  } catch {
    day = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(now)
  }
  return `Freestyle · ${day}`
}

/**
 * An optional workout name from a freestyle body: absent, null or blank is
 * null (keep the current one); otherwise trimmed and at most nameMax.
 */
export function parseFreestyleName(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || value.trim().length > CUSTOM_WORKOUT_LIMITS.nameMax) {
    throw createError({
      statusCode: 400,
      statusMessage: `name must be a string of ${CUSTOM_WORKOUT_LIMITS.nameMax} characters or less`,
      data: { field: 'name' },
    })
  }
  return value.trim() || null
}

/**
 * Locks the draft workout behind the caller's freestyle session and returns
 * its id, for every route that changes a draft (add/remove exercises and
 * sets, finish). Not the caller's session is 404; a session that is not in
 * progress, or whose workout is not a draft, is 409.
 *
 * FOR NO KEY UPDATE serialises those routes per draft, so two concurrent adds
 * can't pick the same `order`, a limit can't be passed by racing it, and
 * nothing is added while the session is being finished. The `isDraft`
 * predicate means only a draft is ever locked, never a curated row; and
 * because a waiting lock re-checks the WHERE against the committed row, a
 * draft kept or deleted meanwhile is simply not found. Building doesn't block
 * logging a set, which locks the session row, not the draft. Finishing does:
 * it also takes FOR UPDATE on the session, which conflicts with the KEY SHARE
 * sets.post takes before its status check, so every log accepted before the
 * finish is in the logs it copies, and later ones get 409. The session's
 * status is read only after this lock, so it reflects any finish that
 * committed first (finishing a draft takes the same lock).
 */
export async function lockFreestyleDraft(
  tx: Pick<Prisma.TransactionClient, '$queryRaw' | 'standaloneWorkoutSession'>,
  sessionId: string,
  userId: string,
): Promise<string> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT w."id" FROM "StandaloneWorkout" w
    JOIN "StandaloneWorkoutSession" s ON s."standaloneWorkoutId" = w."id"
    WHERE s."id" = ${sessionId} AND s."userId" = ${userId} AND w."isDraft"
    FOR NO KEY UPDATE OF w`

  const session = await tx.standaloneWorkoutSession.findUnique({
    where: { id: sessionId },
    select: { userId: true, status: true },
  })
  if (!session || session.userId !== userId) {
    throw createError({ statusCode: 404, statusMessage: 'Session not found' })
  }
  if (session.status === 'COMPLETED') {
    throw createError({ statusCode: 409, statusMessage: 'Session already completed' })
  }
  if (session.status !== 'IN_PROGRESS') {
    throw createError({ statusCode: 409, statusMessage: 'Session is not in progress' })
  }
  if (!rows[0]) {
    throw createError({ statusCode: 409, statusMessage: 'Only a freestyle session can be changed this way' })
  }
  return rows[0].id
}

/** Past any real order or set number (both capped at 20), so a parked row never collides. */
const RENUMBER_PARK = 1_000_000

/**
 * Closes the gap a deleted group leaves so `order` stays 1..n. Two steps
 * because the (standaloneWorkoutId, order) unique index is checked row by
 * row, so shifting straight down could collide mid-statement: first park the
 * later rows above every live value, then bring them down one below where
 * they were. Upward, not via negatives, because of the `order >= 1` CHECK.
 */
export async function closeGroupOrderGap(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  workoutId: string,
  removedOrder: number,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "StandaloneWorkoutGroup" SET "order" = "order" + ${RENUMBER_PARK}
    WHERE "standaloneWorkoutId" = ${workoutId} AND "order" > ${removedOrder}`
  await tx.$executeRaw`
    UPDATE "StandaloneWorkoutGroup" SET "order" = "order" - ${RENUMBER_PARK + 1}
    WHERE "standaloneWorkoutId" = ${workoutId} AND "order" > ${RENUMBER_PARK}`
}

/** closeGroupOrderGap for an exercise's sets, keeping `setNumber` 1..n. */
export async function closeSetNumberGap(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  standaloneWorkoutExerciseId: string,
  removedSetNumber: number,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "StandaloneWorkoutSet" SET "setNumber" = "setNumber" + ${RENUMBER_PARK}
    WHERE "standaloneWorkoutExerciseId" = ${standaloneWorkoutExerciseId} AND "setNumber" > ${removedSetNumber}`
  await tx.$executeRaw`
    UPDATE "StandaloneWorkoutSet" SET "setNumber" = "setNumber" - ${RENUMBER_PARK + 1}
    WHERE "standaloneWorkoutExerciseId" = ${standaloneWorkoutExerciseId} AND "setNumber" > ${RENUMBER_PARK}`
}

/**
 * A logged set's reps and weight as a template prescription. A value the
 * custom-workout limits would reject (0 reps, a fraction, over the cap)
 * becomes null, so a kept workout always passes PUT validation unchanged.
 */
export function prescriptionFromLogged(logged: { reps: number | null, weight: number | null }): { reps: number | null, weight: number | null } {
  const { repsMax, weightMax } = CUSTOM_WORKOUT_LIMITS
  const reps = logged.reps !== null && Number.isInteger(logged.reps) && logged.reps >= 1 && logged.reps <= repsMax ? logged.reps : null
  const weight = logged.weight !== null && logged.weight >= 0 && logged.weight <= weightMax ? logged.weight : null
  return { reps, weight }
}
