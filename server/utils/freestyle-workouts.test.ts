import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  freestyleDefaultName,
  parseFreestyleName,
  lockFreestyleDraft,
  closeGroupOrderGap,
  closeSetNumberGap,
  prescriptionFromLogged,
} from './freestyle-workouts'

const sqlOf = (call: unknown[]) => (call[0] as string[]).join('?').replace(/\s+/g, ' ').trim()

describe('freestyleDefaultName', () => {
  const now = new Date('2026-12-01T03:00:00Z')

  it('is dated in the user\'s zone', () => {
    expect(freestyleDefaultName('America/New_York', now)).toBe('Freestyle · Nov 30, 2026')
    expect(freestyleDefaultName('Asia/Tokyo', now)).toBe('Freestyle · Dec 1, 2026')
  })

  it('falls back to UTC with no zone or an invalid one', () => {
    expect(freestyleDefaultName(null, now)).toBe('Freestyle · Dec 1, 2026')
    expect(freestyleDefaultName('Not/AZone', now)).toBe('Freestyle · Dec 1, 2026')
  })

  it('defaults to now', () => {
    expect(freestyleDefaultName(undefined)).toMatch(/^Freestyle · \w{3} \d{1,2}, \d{4}$/)
  })
})

describe('parseFreestyleName', () => {
  it('is null when absent, null or blank', () => {
    expect(parseFreestyleName(undefined)).toBeNull()
    expect(parseFreestyleName(null)).toBeNull()
    expect(parseFreestyleName('   ')).toBeNull()
  })

  it('trims a name', () => {
    expect(parseFreestyleName('  Leg day ')).toBe('Leg day')
  })

  it('rejects a non-string or an over-long name with a 400 on `name`', () => {
    expect(() => parseFreestyleName(42)).toThrow(expect.objectContaining({ statusCode: 400, data: { field: 'name' } }))
    expect(() => parseFreestyleName('x'.repeat(101))).toThrow(expect.objectContaining({ statusCode: 400 }))
    expect(parseFreestyleName(` ${'x'.repeat(100)} `)).toBe('x'.repeat(100))
  })
})

describe('lockFreestyleDraft', () => {
  const tx = { $queryRaw: vi.fn(), standaloneWorkoutSession: { findUnique: vi.fn() } }

  beforeEach(() => {
    vi.clearAllMocks()
    tx.$queryRaw.mockResolvedValue([{ id: 'draft1' }])
    tx.standaloneWorkoutSession.findUnique.mockResolvedValue({ userId: 'u1', status: 'IN_PROGRESS' })
  })

  it('locks only the draft behind the caller\'s session, FOR NO KEY UPDATE, and returns its id', async () => {
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).resolves.toBe('draft1')

    const call = tx.$queryRaw.mock.calls[0]!
    expect(sqlOf(call)).toContain('WHERE s."id" = ? AND s."userId" = ? AND w."isDraft" FOR NO KEY UPDATE OF w')
    expect(call.slice(1)).toEqual(['s1', 'u1'])
    // Status is read after the lock, so a finish that committed first is seen.
    expect(tx.$queryRaw.mock.invocationCallOrder[0]!).toBeLessThan(tx.standaloneWorkoutSession.findUnique.mock.invocationCallOrder[0]!)
    expect(tx.standaloneWorkoutSession.findUnique).toHaveBeenCalledWith({ where: { id: 's1' }, select: { userId: true, status: true } })
  })

  it('is 404 for a missing session or another user\'s', async () => {
    tx.$queryRaw.mockResolvedValue([])
    tx.standaloneWorkoutSession.findUnique.mockResolvedValueOnce(null)
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).rejects.toMatchObject({ statusCode: 404, statusMessage: 'Session not found' })

    tx.standaloneWorkoutSession.findUnique.mockResolvedValueOnce({ userId: 'u2', status: 'IN_PROGRESS' })
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('is 409 for a completed session, including a draft finished with keep=false', async () => {
    tx.standaloneWorkoutSession.findUnique.mockResolvedValue({ userId: 'u1', status: 'COMPLETED' })
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session already completed' })
  })

  it('is 409 for a session in any other non-in-progress state', async () => {
    tx.standaloneWorkoutSession.findUnique.mockResolvedValue({ userId: 'u1', status: 'EDITING' })
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).rejects.toMatchObject({ statusCode: 409, statusMessage: 'Session is not in progress' })
  })

  it('is 409 for the caller\'s in-progress session on a curated or kept workout', async () => {
    tx.$queryRaw.mockResolvedValue([])
    await expect(lockFreestyleDraft(tx as never, 's1', 'u1')).rejects.toMatchObject({
      statusCode: 409, statusMessage: 'Only a freestyle session can be changed this way',
    })
  })
})

describe('closeGroupOrderGap / closeSetNumberGap', () => {
  const tx = { $executeRaw: vi.fn() }

  beforeEach(() => vi.clearAllMocks())

  it('shifts later groups down in two steps, parking them above every live order so the unique index never collides', async () => {
    await closeGroupOrderGap(tx as never, 'w1', 2)

    expect(tx.$executeRaw).toHaveBeenCalledTimes(2)
    const [first, second] = tx.$executeRaw.mock.calls
    expect(sqlOf(first!)).toBe('UPDATE "StandaloneWorkoutGroup" SET "order" = "order" + ? WHERE "standaloneWorkoutId" = ? AND "order" > ?')
    expect(first!.slice(1)).toEqual([1_000_000, 'w1', 2])
    expect(sqlOf(second!)).toBe('UPDATE "StandaloneWorkoutGroup" SET "order" = "order" - ? WHERE "standaloneWorkoutId" = ? AND "order" > ?')
    expect(second!.slice(1)).toEqual([1_000_001, 'w1', 1_000_000])
  })

  it('never goes through zero or a negative, which the >= 1 CHECKs reject (regression)', async () => {
    // Simulate the two statements on orders 1..4 with 2 removed.
    await closeGroupOrderGap(tx as never, 'w1', 2)
    type Call = [unknown, number, string, number]
    const [[, park, , removed], [, back, , floor]] = tx.$executeRaw.mock.calls as [Call, Call]
    let orders = [1, 3, 4].map((o) => (o > removed ? o + park : o))
    expect(Math.min(...orders)).toBeGreaterThanOrEqual(1)
    orders = orders.map((o) => (o > floor ? o - back : o))
    expect(orders).toEqual([1, 2, 3])
  })

  it('does the same for an exercise\'s set numbers', async () => {
    await closeSetNumberGap(tx as never, 'e1', 1)

    const [first, second] = tx.$executeRaw.mock.calls
    expect(sqlOf(first!)).toBe('UPDATE "StandaloneWorkoutSet" SET "setNumber" = "setNumber" + ? WHERE "standaloneWorkoutExerciseId" = ? AND "setNumber" > ?')
    expect(first!.slice(1)).toEqual([1_000_000, 'e1', 1])
    expect(sqlOf(second!)).toBe('UPDATE "StandaloneWorkoutSet" SET "setNumber" = "setNumber" - ? WHERE "standaloneWorkoutExerciseId" = ? AND "setNumber" > ?')
    expect(second!.slice(1)).toEqual([1_000_001, 'e1', 1_000_000])
  })
})

describe('prescriptionFromLogged', () => {
  it('copies reps and weight within the custom-workout limits', () => {
    expect(prescriptionFromLogged({ reps: 8, weight: 62.5 })).toEqual({ reps: 8, weight: 62.5 })
    expect(prescriptionFromLogged({ reps: 1000, weight: 0 })).toEqual({ reps: 1000, weight: 0 })
  })

  it('drops a value PUT would reject, so a kept workout round-trips', () => {
    expect(prescriptionFromLogged({ reps: 0, weight: 2000.5 })).toEqual({ reps: null, weight: null })
    expect(prescriptionFromLogged({ reps: 1001, weight: -1 })).toEqual({ reps: null, weight: null })
    expect(prescriptionFromLogged({ reps: null, weight: null })).toEqual({ reps: null, weight: null })
  })
})
