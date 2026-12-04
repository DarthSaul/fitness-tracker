import type { ExerciseGroupType, Prisma, StandaloneWorkoutOrigin } from '@prisma/client'
// Explicit (not auto-imported): standaloneSessionDetailInclude reads it at module load.
import { workoutRatingSelect } from './workout-ratings'

/**
 * Standalone workouts are curated (in a collection, visible to everyone) or
 * owned ("My Workouts", visible only to the owner). Client contract:
 * docs/API_CONTRACT_CUSTOM_WORKOUTS.md.
 */

/** Caps on a custom workout, checked by parseCustomWorkoutInput. */
export const CUSTOM_WORKOUT_LIMITS = {
  nameMax: 100,
  descriptionMax: 500,
  groupsMax: 20,
  labelMax: 50,
  restSecondsMax: 600,
  exercisesPerGroupMax: 10,
  setsPerExerciseMax: 20,
  repsMax: 1000,
  weightMax: 2000,
  effortTargetMax: 50,
  notesMax: 500,
  /** Unarchived workouts one user may own. */
  activeWorkoutsMax: 100,
} as const

/**
 * The one visibility rule for a standalone workout id: curated, or owned by
 * the caller, not archived and not a freestyle draft. Use it in the `where` of
 * every lookup that reads or accepts a standaloneWorkoutId, so another user's
 * workout is simply not found (404, never 403). Archived workouts stay
 * readable only through the caller's own sessions, which embed the template.
 * A draft is reachable only through its one session (the freestyle routes),
 * so it can't be fetched, scheduled or given a second session.
 */
export function usableStandaloneWorkout(userId: string): Prisma.StandaloneWorkoutWhereInput {
  return { OR: [{ ownerId: null }, { ownerId: userId, archivedAt: null, isDraft: false }] }
}

/**
 * usableStandaloneWorkout as a row lock, for routes that attach something to
 * the workout (start a session, schedule it). The WHERE must stay equivalent
 * to usableStandaloneWorkout.
 *
 * FOR SHARE conflicts with the FOR UPDATE lock PUT and DELETE take
 * (lockOwnedWorkoutForChange). If one of those is in flight, this waits for it;
 * Postgres then re-checks the WHERE against the committed row, so a workout
 * archived or deleted meanwhile is not found (404) rather than gaining a
 * session or a schedule. Call it inside the same transaction as the insert.
 */
export async function lockUsableStandaloneWorkout(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  id: string,
  userId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "StandaloneWorkout"
    WHERE "id" = ${id}
      AND ("ownerId" IS NULL OR ("ownerId" = ${userId} AND "archivedAt" IS NULL AND NOT "isDraft"))
    FOR SHARE`
  return rows.length > 0
}

/** GET /api/standalone-workouts/:id and the create/replace responses. */
export const standaloneWorkoutDetailInclude = {
  collection: { select: { slug: true, name: true } },
  groups: {
    orderBy: { order: 'asc' },
    include: {
      exercises: {
        orderBy: { order: 'asc' },
        include: {
          exercise: true,
          sets: { orderBy: { setNumber: 'asc' } },
        },
      },
    },
  },
} satisfies Prisma.StandaloneWorkoutInclude

/**
 * A session with its completed sets and the workout template it was logged
 * against: GET /api/standalone-workout-sessions/:id and every freestyle
 * response.
 */
export const standaloneSessionDetailInclude = {
  completedSets: true,
  // The owner's own rating, `{ value, comment, updatedAt } | null`.
  rating: { select: workoutRatingSelect },
  standaloneWorkout: {
    include: {
      collection: { select: { slug: true, name: true } },
      groups: {
        orderBy: { order: 'asc' },
        include: {
          exercises: {
            orderBy: { order: 'asc' },
            include: {
              exercise: { select: { id: true, name: true, description: true, loadType: true } },
              sets: { orderBy: { setNumber: 'asc' } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.StandaloneWorkoutSessionInclude

/**
 * Loads a session as `{ session, workout }`, the GET
 * /api/standalone-workout-sessions/:id shape, or null when it doesn't exist.
 * The caller checks ownership (session.userId).
 */
export async function loadStandaloneSessionDetail(
  db: Pick<Prisma.TransactionClient, 'standaloneWorkoutSession'>,
  id: string,
) {
  const row = await db.standaloneWorkoutSession.findUnique({ where: { id }, include: standaloneSessionDetailInclude })
  if (!row) return null
  const { standaloneWorkout, ...session } = row
  return { session, workout: standaloneWorkout }
}

export interface CustomWorkoutSet {
  reps: number | null
  weight: number | null
  rpe: number | null
  effortTarget: string | null
  notes: string | null
}

export interface CustomWorkoutInput {
  name: string
  description: string | null
  groups: {
    type: ExerciseGroupType
    label: string | null
    restSeconds: number | null
    exercises: { exerciseId: string, sets: CustomWorkoutSet[] }[]
  }[]
}

const GROUP_TYPES: readonly ExerciseGroupType[] = ['STANDARD', 'SUPERSET']
const L = CUSTOM_WORKOUT_LIMITS

function invalid(field: string, message: string): never {
  throw createError({ statusCode: 400, statusMessage: message, data: { field } })
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** An optional string: absent, null or blank is null; otherwise trimmed and capped. */
function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') invalid(field, `${field} must be a string`)
  const text = value.trim()
  if (text.length > max) invalid(field, `${field} must be ${max} characters or less`)
  return text === '' ? null : text
}

/** An optional number in [min, max]; `integer` also rejects fractions. */
function optionalNumber(value: unknown, field: string, min: number, max: number, integer = false): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    invalid(field, `${field} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}`)
  }
  return value
}

function list(value: unknown, field: string, max: number): unknown[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) {
    invalid(field, `${field} must have 1 to ${max} items`)
  }
  return value
}

/**
 * Validates a create/replace body. Throws a 400 whose `data.field` names the
 * offending path (e.g. `groups[1].exercises[0].sets[2].reps`). Order and set
 * numbers come from array position, so the client never sends them.
 */
export function parseCustomWorkoutInput(body: unknown): CustomWorkoutInput {
  if (!isObject(body)) invalid('body', 'Body must be an object')

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > L.nameMax) invalid('name', `name is required and must be ${L.nameMax} characters or less`)

  const groups = list(body.groups, 'groups', L.groupsMax).map((group, g) => {
    const at = `groups[${g}]`
    if (!isObject(group)) invalid(at, `${at} must be an object`)
    const type = group.type ?? 'STANDARD'
    if (!GROUP_TYPES.includes(type as ExerciseGroupType)) invalid(`${at}.type`, `${at}.type must be STANDARD or SUPERSET`)

    const exercises = list(group.exercises, `${at}.exercises`, L.exercisesPerGroupMax).map((exercise, e) => {
      const ex = `${at}.exercises[${e}]`
      if (!isObject(exercise)) invalid(ex, `${ex} must be an object`)
      if (typeof exercise.exerciseId !== 'string' || !exercise.exerciseId.trim()) {
        invalid(`${ex}.exerciseId`, `${ex}.exerciseId is required`)
      }
      const sets = list(exercise.sets, `${ex}.sets`, L.setsPerExerciseMax).map((set, s): CustomWorkoutSet => {
        const st = `${ex}.sets[${s}]`
        if (!isObject(set)) invalid(st, `${st} must be an object`)
        return {
          reps: optionalNumber(set.reps, `${st}.reps`, 1, L.repsMax, true),
          weight: optionalNumber(set.weight, `${st}.weight`, 0, L.weightMax),
          rpe: optionalNumber(set.rpe, `${st}.rpe`, 0, 10),
          effortTarget: optionalText(set.effortTarget, `${st}.effortTarget`, L.effortTargetMax),
          notes: optionalText(set.notes, `${st}.notes`, L.notesMax),
        }
      })
      return { exerciseId: exercise.exerciseId.trim(), sets }
    })

    return {
      type: type as ExerciseGroupType,
      label: optionalText(group.label, `${at}.label`, L.labelMax),
      restSeconds: optionalNumber(group.restSeconds, `${at}.restSeconds`, 0, L.restSecondsMax, true),
      exercises,
    }
  })

  return {
    name,
    description: optionalText(body.description, 'description', L.descriptionMax),
    groups,
  }
}

/**
 * Every exerciseId must be a catalog exercise the picker offers
 * (GET /api/exercises, which excludes core exercises). 400 lists the
 * offending ids in `data.invalid`.
 */
export async function assertCatalogExercises(
  db: Pick<Prisma.TransactionClient, 'exercise'>,
  input: CustomWorkoutInput,
): Promise<void> {
  await assertCatalogExerciseIds(db, input.groups.flatMap((g) => g.exercises.map((e) => e.exerciseId)))
}

/** assertCatalogExercises for a bare list of ids (freestyle adds one at a time). */
export async function assertCatalogExerciseIds(
  db: Pick<Prisma.TransactionClient, 'exercise'>,
  exerciseIds: string[],
): Promise<void> {
  const ids = [...new Set(exerciseIds)]
  const found = await db.exercise.findMany({ where: { id: { in: ids } }, select: { id: true, isCore: true } })
  const byId = new Map(found.map((e) => [e.id, e]))

  const unknown = ids.filter((id) => !byId.has(id))
  if (unknown.length) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown exercise', data: { invalid: unknown } })
  }
  const core = ids.filter((id) => byId.get(id)!.isCore)
  if (core.length) {
    throw createError({ statusCode: 400, statusMessage: 'Core exercises cannot be added to a workout', data: { invalid: core } })
  }
}

/** The nested `groups` create for a parsed workout. */
export function customWorkoutGroupsCreate(input: CustomWorkoutInput) {
  return {
    create: input.groups.map((group, g) => ({
      order: g + 1,
      type: group.type,
      label: group.label,
      restSeconds: group.restSeconds,
      exercises: {
        create: group.exercises.map((exercise, e) => ({
          order: e + 1,
          exerciseId: exercise.exerciseId,
          sets: { create: exercise.sets.map((set, s) => ({ setNumber: s + 1, ...set })) },
        })),
      },
    })),
  } satisfies Prisma.StandaloneWorkoutGroupCreateNestedManyWithoutStandaloneWorkoutInput
}

/**
 * Today's calendar date in `timeZone` (UTC when unset or invalid), as UTC
 * midnight: the form ScheduledWorkout.scheduledDate (a DATE) is stored in.
 */
export function localDateUtc(timeZone: string | null | undefined, now: Date = new Date()): Date {
  let day: string
  try {
    day = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone ?? 'UTC' }).format(now)
  } catch {
    day = now.toISOString().slice(0, 10)
  }
  return new Date(`${day}T00:00:00.000Z`)
}

/**
 * Locks the caller's own unarchived workout for PUT or DELETE and reports
 * whether it has history. Anything else (missing, another user's, curated,
 * archived, a freestyle draft) is 404; a session in progress is 409. A draft
 * changes only through its session's freestyle routes.
 *
 * FOR UPDATE conflicts with the KEY SHARE lock that inserting a session takes
 * on its workout, so no session can start between the history check and the
 * change. Only the caller's own row is ever locked.
 */
export async function lockOwnedWorkoutForChange(
  tx: Pick<Prisma.TransactionClient, '$queryRaw' | 'standaloneWorkoutSession'>,
  id: string,
  userId: string,
): Promise<{ origin: StandaloneWorkoutOrigin, hasSessions: boolean }> {
  const [workout] = await tx.$queryRaw<{ origin: StandaloneWorkoutOrigin, archivedAt: Date | null, isDraft: boolean }[]>`
    SELECT "origin", "archivedAt", "isDraft" FROM "StandaloneWorkout"
    WHERE "id" = ${id} AND "ownerId" = ${userId}
    FOR UPDATE`
  if (!workout || workout.archivedAt || workout.isDraft) {
    throw createError({ statusCode: 404, statusMessage: 'Workout not found' })
  }

  const statuses = await tx.standaloneWorkoutSession.findMany({
    where: { standaloneWorkoutId: id },
    select: { status: true },
    distinct: ['status'],
  })
  if (statuses.some((s) => s.status === 'IN_PROGRESS')) {
    throw createError({ statusCode: 409, statusMessage: 'Finish or delete the session in progress for this workout first' })
  }
  return { origin: workout.origin, hasSessions: statuses.length > 0 }
}
