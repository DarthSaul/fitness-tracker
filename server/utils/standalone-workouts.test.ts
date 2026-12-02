import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  CUSTOM_WORKOUT_LIMITS,
  usableStandaloneWorkout,
  parseCustomWorkoutInput,
  assertCatalogExercises,
  assertCatalogExerciseIds,
  loadStandaloneSessionDetail,
  standaloneSessionDetailInclude,
  customWorkoutGroupsCreate,
  localDateUtc,
  lockOwnedWorkoutForChange,
  lockUsableStandaloneWorkout,
} from './standalone-workouts'

const set = { reps: 10, weight: 20 }
const validBody = () => ({
  name: '  Push Day  ',
  description: 'Chest and shoulders',
  groups: [
    { exercises: [{ exerciseId: 'ex1', sets: [set, { reps: 8 }] }] },
    { type: 'SUPERSET', label: 'Finisher', restSeconds: 60, exercises: [{ exerciseId: 'ex2', sets: [{}] }, { exerciseId: 'ex1', sets: [{ effortTarget: 'RPE 8', notes: 'slow', rpe: 8 }] }] },
  ],
})

/** The 400 a parse failure throws, with its `data`. */
function parseError(body: unknown) {
  try {
    parseCustomWorkoutInput(body)
  } catch (err) {
    return err as { statusCode: number, statusMessage: string, data?: { field?: string } }
  }
  throw new Error('expected parseCustomWorkoutInput to throw')
}

describe('usableStandaloneWorkout', () => {
  it('matches curated workouts and the caller\'s own unarchived ones that are not freestyle drafts', () => {
    expect(usableStandaloneWorkout('u1')).toEqual({
      OR: [{ ownerId: null }, { ownerId: 'u1', archivedAt: null, isDraft: false }],
    })
  })
})

describe('parseCustomWorkoutInput', () => {
  it('trims the name and normalises every level, numbering by position', () => {
    expect(parseCustomWorkoutInput(validBody())).toEqual({
      name: 'Push Day',
      description: 'Chest and shoulders',
      groups: [
        { type: 'STANDARD', label: null, restSeconds: null, exercises: [
          { exerciseId: 'ex1', sets: [
            { reps: 10, weight: 20, rpe: null, effortTarget: null, notes: null },
            { reps: 8, weight: null, rpe: null, effortTarget: null, notes: null },
          ] },
        ] },
        { type: 'SUPERSET', label: 'Finisher', restSeconds: 60, exercises: [
          { exerciseId: 'ex2', sets: [{ reps: null, weight: null, rpe: null, effortTarget: null, notes: null }] },
          { exerciseId: 'ex1', sets: [{ reps: null, weight: null, rpe: 8, effortTarget: 'RPE 8', notes: 'slow' }] },
        ] },
      ],
    })
  })

  it('treats a blank description as none', () => {
    expect(parseCustomWorkoutInput({ ...validBody(), description: '   ' }).description).toBeNull()
  })

  it.each([
    ['a non-object body', null, 'body'],
    ['a missing name', { ...validBody(), name: undefined }, 'name'],
    ['a blank name', { ...validBody(), name: '   ' }, 'name'],
    ['a long name', { ...validBody(), name: 'x'.repeat(CUSTOM_WORKOUT_LIMITS.nameMax + 1) }, 'name'],
    ['a non-string description', { ...validBody(), description: 5 }, 'description'],
    ['a long description', { ...validBody(), description: 'x'.repeat(CUSTOM_WORKOUT_LIMITS.descriptionMax + 1) }, 'description'],
    ['no groups', { ...validBody(), groups: [] }, 'groups'],
    ['groups not an array', { ...validBody(), groups: {} }, 'groups'],
    ['too many groups', { ...validBody(), groups: Array.from({ length: CUSTOM_WORKOUT_LIMITS.groupsMax + 1 }, () => validBody().groups[0]) }, 'groups'],
    ['a non-object group', { ...validBody(), groups: ['x'] }, 'groups[0]'],
    ['an unknown group type', { ...validBody(), groups: [{ ...validBody().groups[0], type: 'CIRCUIT' }] }, 'groups[0].type'],
    ['a long label', { ...validBody(), groups: [{ ...validBody().groups[0], label: 'x'.repeat(51) }] }, 'groups[0].label'],
    ['a fractional rest', { ...validBody(), groups: [{ ...validBody().groups[0], restSeconds: 1.5 }] }, 'groups[0].restSeconds'],
    ['too much rest', { ...validBody(), groups: [{ ...validBody().groups[0], restSeconds: 601 }] }, 'groups[0].restSeconds'],
    ['a group with no exercises', { ...validBody(), groups: [{ exercises: [] }] }, 'groups[0].exercises'],
    ['too many exercises', { ...validBody(), groups: [{ exercises: Array.from({ length: 11 }, () => ({ exerciseId: 'ex1', sets: [{}] })) }] }, 'groups[0].exercises'],
    ['a non-object exercise', { ...validBody(), groups: [{ exercises: [7] }] }, 'groups[0].exercises[0]'],
    ['a missing exerciseId', { ...validBody(), groups: [{ exercises: [{ sets: [{}] }] }] }, 'groups[0].exercises[0].exerciseId'],
    ['no sets', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [] }] }] }, 'groups[0].exercises[0].sets'],
    ['too many sets', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: Array.from({ length: 21 }, () => ({})) }] }] }, 'groups[0].exercises[0].sets'],
    ['a non-object set', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [null] }] }] }, 'groups[0].exercises[0].sets[0]'],
    ['zero reps', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ reps: 0 }] }] }] }, 'groups[0].exercises[0].sets[0].reps'],
    ['fractional reps', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ reps: 2.5 }] }] }] }, 'groups[0].exercises[0].sets[0].reps'],
    ['too many reps', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ reps: 1001 }] }] }] }, 'groups[0].exercises[0].sets[0].reps'],
    ['a negative weight', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ weight: -1 }] }] }] }, 'groups[0].exercises[0].sets[0].weight'],
    ['a huge weight', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ weight: 2001 }] }] }] }, 'groups[0].exercises[0].sets[0].weight'],
    ['a string weight', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ weight: '20' }] }] }] }, 'groups[0].exercises[0].sets[0].weight'],
    ['an rpe over 10', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ rpe: 11 }] }] }] }, 'groups[0].exercises[0].sets[0].rpe'],
    ['a long effortTarget', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ effortTarget: 'x'.repeat(51) }] }] }] }, 'groups[0].exercises[0].sets[0].effortTarget'],
    ['long set notes', { ...validBody(), groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ notes: 'x'.repeat(501) }] }] }] }, 'groups[0].exercises[0].sets[0].notes'],
  ])('rejects %s with a 400 naming the field', (_label, body, field) => {
    const err = parseError(body)
    expect(err.statusCode).toBe(400)
    expect(err.data?.field).toBe(field)
  })

  it('accepts every limit exactly', () => {
    const L = CUSTOM_WORKOUT_LIMITS
    const sets = Array.from({ length: L.setsPerExerciseMax }, () => ({ reps: L.repsMax, weight: L.weightMax, rpe: 10 }))
    const exercises = Array.from({ length: L.exercisesPerGroupMax }, () => ({ exerciseId: 'ex1', sets }))
    const groups = Array.from({ length: L.groupsMax }, () => ({ restSeconds: L.restSecondsMax, exercises }))
    expect(() => parseCustomWorkoutInput({ name: 'x'.repeat(L.nameMax), groups })).not.toThrow()
  })
})

describe('assertCatalogExercises', () => {
  const db = { exercise: { findMany: vi.fn() } }
  const input = parseCustomWorkoutInput(validBody())

  beforeEach(() => vi.clearAllMocks())

  it('looks up each distinct id once and passes when all are non-core catalog exercises', async () => {
    db.exercise.findMany.mockResolvedValue([{ id: 'ex1', isCore: false }, { id: 'ex2', isCore: false }])
    await expect(assertCatalogExercises(db as never, input)).resolves.toBeUndefined()
    expect(db.exercise.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['ex1', 'ex2'] } },
      select: { id: true, isCore: true },
    })
  })

  it('rejects unknown ids with a 400 listing them', async () => {
    db.exercise.findMany.mockResolvedValue([{ id: 'ex1', isCore: false }])
    await expect(assertCatalogExercises(db as never, input)).rejects.toMatchObject({
      statusCode: 400, statusMessage: 'Unknown exercise', data: { invalid: ['ex2'] },
    })
  })

  it('rejects core exercises, which the exercise picker excludes', async () => {
    db.exercise.findMany.mockResolvedValue([{ id: 'ex1', isCore: false }, { id: 'ex2', isCore: true }])
    await expect(assertCatalogExercises(db as never, input)).rejects.toMatchObject({
      statusCode: 400, statusMessage: 'Core exercises cannot be added to a workout', data: { invalid: ['ex2'] },
    })
  })
})

describe('assertCatalogExerciseIds', () => {
  const db = { exercise: { findMany: vi.fn() } }

  beforeEach(() => vi.clearAllMocks())

  it('applies the same rule to a bare list of ids, deduplicated', async () => {
    db.exercise.findMany.mockResolvedValue([{ id: 'ex1', isCore: false }])
    await expect(assertCatalogExerciseIds(db as never, ['ex1', 'ex1'])).resolves.toBeUndefined()
    expect(db.exercise.findMany).toHaveBeenCalledWith({ where: { id: { in: ['ex1'] } }, select: { id: true, isCore: true } })
  })

  it('rejects an unknown or core id with a 400', async () => {
    db.exercise.findMany.mockResolvedValue([])
    await expect(assertCatalogExerciseIds(db as never, ['nope'])).rejects.toMatchObject({ statusCode: 400, data: { invalid: ['nope'] } })
    db.exercise.findMany.mockResolvedValue([{ id: 'core1', isCore: true }])
    await expect(assertCatalogExerciseIds(db as never, ['core1'])).rejects.toMatchObject({ statusCode: 400, data: { invalid: ['core1'] } })
  })
})

describe('loadStandaloneSessionDetail', () => {
  const db = { standaloneWorkoutSession: { findUnique: vi.fn() } }

  beforeEach(() => vi.clearAllMocks())

  it('splits the session from its embedded workout', async () => {
    const workout = { id: 'w1', groups: [] }
    db.standaloneWorkoutSession.findUnique.mockResolvedValue({ id: 's1', userId: 'u1', completedSets: [], standaloneWorkout: workout })

    await expect(loadStandaloneSessionDetail(db as never, 's1')).resolves.toEqual({
      session: { id: 's1', userId: 'u1', completedSets: [] },
      workout,
    })
    expect(db.standaloneWorkoutSession.findUnique).toHaveBeenCalledWith({ where: { id: 's1' }, include: standaloneSessionDetailInclude })
  })

  it('is null when the session does not exist', async () => {
    db.standaloneWorkoutSession.findUnique.mockResolvedValue(null)
    await expect(loadStandaloneSessionDetail(db as never, 's1')).resolves.toBeNull()
  })
})

describe('customWorkoutGroupsCreate', () => {
  it('builds the nested create with 1-based order and set numbers', () => {
    const input = parseCustomWorkoutInput({ name: 'A', groups: [{ exercises: [{ exerciseId: 'ex1', sets: [{ reps: 5 }, { reps: 3 }] }] }] })
    expect(customWorkoutGroupsCreate(input)).toEqual({
      create: [{
        order: 1, type: 'STANDARD', label: null, restSeconds: null,
        exercises: { create: [{
          order: 1, exerciseId: 'ex1',
          sets: { create: [
            { setNumber: 1, reps: 5, weight: null, rpe: null, effortTarget: null, notes: null },
            { setNumber: 2, reps: 3, weight: null, rpe: null, effortTarget: null, notes: null },
          ] },
        }] },
      }],
    })
  })
})

describe('localDateUtc', () => {
  const now = new Date('2026-12-01T03:00:00Z')

  it('is the calendar date in the given zone, at UTC midnight', () => {
    expect(localDateUtc('America/New_York', now).toISOString()).toBe('2026-11-30T00:00:00.000Z')
    expect(localDateUtc('Asia/Tokyo', now).toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })

  it('falls back to UTC with no zone or an invalid one', () => {
    expect(localDateUtc(null, now).toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(localDateUtc('Not/AZone', now).toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })
})

describe('lockOwnedWorkoutForChange', () => {
  const tx = { $queryRaw: vi.fn(), standaloneWorkoutSession: { findMany: vi.fn() } }

  beforeEach(() => vi.clearAllMocks())

  it('locks only the caller\'s own row, FOR UPDATE', async () => {
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: null }])
    tx.standaloneWorkoutSession.findMany.mockResolvedValue([])

    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).resolves.toEqual({ origin: 'USER', hasSessions: false })

    const [strings, ...values] = tx.$queryRaw.mock.calls[0]!
    expect((strings as string[]).join('?')).toMatch(/WHERE "id" = \? AND "ownerId" = \?\s+FOR UPDATE/)
    expect(values).toEqual(['w1', 'u1'])
    expect(tx.standaloneWorkoutSession.findMany).toHaveBeenCalledWith({
      where: { standaloneWorkoutId: 'w1' }, select: { status: true }, distinct: ['status'],
    })
  })

  it('reports history when any session exists', async () => {
    tx.$queryRaw.mockResolvedValue([{ origin: 'AI', archivedAt: null }])
    tx.standaloneWorkoutSession.findMany.mockResolvedValue([{ status: 'COMPLETED' }])
    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).resolves.toEqual({ origin: 'AI', hasSessions: true })
  })

  it('is 404 for a workout that is missing, curated or another user\'s (no row matches)', async () => {
    tx.$queryRaw.mockResolvedValue([])
    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.standaloneWorkoutSession.findMany).not.toHaveBeenCalled()
  })

  it('is 404 for the caller\'s archived workout', async () => {
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: new Date() }])
    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('is 404 for the caller\'s freestyle draft, which changes only through its session', async () => {
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: null, isDraft: true }])
    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).rejects.toMatchObject({ statusCode: 404 })
    expect(tx.standaloneWorkoutSession.findMany).not.toHaveBeenCalled()
  })

  it('is 409 while a session is in progress', async () => {
    tx.$queryRaw.mockResolvedValue([{ origin: 'USER', archivedAt: null }])
    tx.standaloneWorkoutSession.findMany.mockResolvedValue([{ status: 'COMPLETED' }, { status: 'IN_PROGRESS' }])
    await expect(lockOwnedWorkoutForChange(tx as never, 'w1', 'u1')).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('lockUsableStandaloneWorkout', () => {
  const tx = { $queryRaw: vi.fn() }

  beforeEach(() => vi.clearAllMocks())

  it('locks the row FOR SHARE under the same rule as usableStandaloneWorkout', async () => {
    tx.$queryRaw.mockResolvedValue([{ id: 'w1' }])

    await expect(lockUsableStandaloneWorkout(tx as never, 'w1', 'u1')).resolves.toBe(true)

    const [strings, ...values] = tx.$queryRaw.mock.calls[0]!
    const sql = (strings as string[]).join('?').replace(/\s+/g, ' ')
    expect(sql).toContain('WHERE "id" = ? AND ("ownerId" IS NULL OR ("ownerId" = ? AND "archivedAt" IS NULL AND NOT "isDraft")) FOR SHARE')
    expect(values).toEqual(['w1', 'u1'])
  })

  it('is false when no usable row matches (another user\'s, archived or missing)', async () => {
    tx.$queryRaw.mockResolvedValue([])
    await expect(lockUsableStandaloneWorkout(tx as never, 'w1', 'u1')).resolves.toBe(false)
  })
})
