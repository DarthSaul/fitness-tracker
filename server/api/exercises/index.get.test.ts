import { describe, test, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { Equipment, MeasuredBy, MovementPattern, MuscleGroup } from '@prisma/client'

import handler from './index.get'

const mockGetQuery = getQuery as ReturnType<typeof vi.fn>
const mockFindManyExercise = (prisma as typeof prisma).exercise.findMany as ReturnType<typeof vi.fn>

function makeEvent() {
  return {
    path: '/api/exercises',
    context: { userId: 'user001' },
  }
}

type Handler = (e: ReturnType<typeof makeEvent>) => Promise<unknown>
const run = (): Promise<unknown> => (handler as unknown as Handler)(makeEvent())

const SELECT = {
  id: true,
  name: true,
  description: true,
  muscleFocus: true,
  equipment: true,
  movementPattern: true,
  measuredBy: true,
  loadType: true,
}

const mockExercises = [
  { id: 'ex001', name: 'Bench Press', description: 'Horizontal push', muscleFocus: ['CHEST', 'TRICEPS', 'SHOULDERS'], equipment: ['BARBELL', 'BENCH'], movementPattern: 'HORIZONTAL_PUSH', measuredBy: 'REPS' },
  { id: 'ex002', name: 'Deadlift', description: null, muscleFocus: ['HAMSTRINGS', 'GLUTES', 'LOWER_BACK'], equipment: ['BARBELL'], movementPattern: 'HINGE', measuredBy: 'REPS' },
  { id: 'ex003', name: 'DB Laterals', description: 'Side raise', muscleFocus: ['SHOULDERS'], equipment: ['DUMBBELL'], movementPattern: 'ISOLATION', measuredBy: 'REPS' },
]

function expectWhere(where: Record<string, unknown>): void {
  expect(mockFindManyExercise).toHaveBeenCalledWith({
    where,
    select: SELECT,
    orderBy: { name: 'asc' },
  })
}

describe('GET /api/exercises', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetQuery.mockReturnValue({})
  })

  test('returns all non-core exercises with their catalog details, sorted by name', async () => {
    mockFindManyExercise.mockResolvedValueOnce(mockExercises)

    expect(await run()).toEqual(mockExercises)
    expectWhere({ isCore: false })
  })

  describe('search', () => {
    test('filters by name with case-insensitive contains', async () => {
      mockGetQuery.mockReturnValue({ search: 'press' })
      mockFindManyExercise.mockResolvedValueOnce([mockExercises[0]])

      expect(await run()).toEqual([mockExercises[0]])
      expectWhere({ isCore: false, name: { contains: 'press', mode: 'insensitive' } })
    })

    test('returns empty array when nothing matches', async () => {
      mockGetQuery.mockReturnValue({ search: 'nonexistent' })
      mockFindManyExercise.mockResolvedValueOnce([])

      expect(await run()).toEqual([])
    })

    test('ignores a whitespace-only search', async () => {
      mockGetQuery.mockReturnValue({ search: '   ' })
      mockFindManyExercise.mockResolvedValueOnce(mockExercises)

      await run()
      expectWhere({ isCore: false })
    })

    test('works with search undefined', async () => {
      mockGetQuery.mockReturnValue({ search: undefined })
      mockFindManyExercise.mockResolvedValueOnce(mockExercises)

      expect(await run()).toEqual(mockExercises)
      expectWhere({ isCore: false })
    })
  })

  describe('catalog filters', () => {
    beforeEach(() => {
      mockFindManyExercise.mockResolvedValue([])
    })

    test('muscle matches exercises whose muscleFocus contains it', async () => {
      mockGetQuery.mockReturnValue({ muscle: 'SHOULDERS' })
      await run()
      expectWhere({ isCore: false, muscleFocus: { hasSome: ['SHOULDERS'] } })
    })

    test('equipment matches exercises that list it', async () => {
      mockGetQuery.mockReturnValue({ equipment: 'DUMBBELL' })
      await run()
      expectWhere({ isCore: false, equipment: { hasSome: ['DUMBBELL'] } })
    })

    test('pattern matches movementPattern exactly', async () => {
      mockGetQuery.mockReturnValue({ pattern: 'HINGE' })
      await run()
      expectWhere({ isCore: false, movementPattern: { in: ['HINGE'] } })
    })

    test('measuredBy matches exactly', async () => {
      mockGetQuery.mockReturnValue({ measuredBy: 'TIME' })
      await run()
      expectWhere({ isCore: false, measuredBy: { in: ['TIME'] } })
    })

    test('comma-separated values within one filter match any of them', async () => {
      mockGetQuery.mockReturnValue({ muscle: 'BICEPS,TRICEPS', pattern: 'VERTICAL_PUSH,HORIZONTAL_PUSH' })
      await run()
      expectWhere({
        isCore: false,
        muscleFocus: { hasSome: ['BICEPS', 'TRICEPS'] },
        movementPattern: { in: ['VERTICAL_PUSH', 'HORIZONTAL_PUSH'] },
      })
    })

    test('a repeated parameter (?equipment=A&equipment=B) is read the same as a comma list', async () => {
      mockGetQuery.mockReturnValue({ equipment: ['KETTLEBELL', 'BAND'] })
      await run()
      expectWhere({ isCore: false, equipment: { hasSome: ['KETTLEBELL', 'BAND'] } })
    })

    test('values are case-insensitive, trimmed, and de-duplicated; empty items are ignored', async () => {
      mockGetQuery.mockReturnValue({ muscle: ' shoulders , Shoulders,,biceps ' })
      await run()
      expectWhere({ isCore: false, muscleFocus: { hasSome: ['SHOULDERS', 'BICEPS'] } })
    })

    test('an empty filter value is ignored', async () => {
      mockGetQuery.mockReturnValue({ muscle: '', equipment: ' , ' })
      await run()
      expectWhere({ isCore: false })
    })

    test('different filters combine with AND, alongside search', async () => {
      mockGetQuery.mockReturnValue({ search: 'press', muscle: 'SHOULDERS', equipment: 'DUMBBELL', pattern: 'VERTICAL_PUSH', measuredBy: 'REPS' })
      await run()
      expectWhere({
        isCore: false,
        name: { contains: 'press', mode: 'insensitive' },
        muscleFocus: { hasSome: ['SHOULDERS'] },
        equipment: { hasSome: ['DUMBBELL'] },
        movementPattern: { in: ['VERTICAL_PUSH'] },
        measuredBy: { in: ['REPS'] },
      })
    })

    test.each([
      ['muscle', 'BICEP'],
      ['equipment', 'SMITH_MACHINE'],
      ['pattern', 'PUSH'],
      ['measuredBy', 'WEIGHT'],
    ])('rejects an unknown %s value (%s) with 400 and does not query', async (param, value) => {
      mockGetQuery.mockReturnValue({ [param]: value })

      await expect(run()).rejects.toMatchObject({ statusCode: 400 })
      expect(mockFindManyExercise).not.toHaveBeenCalled()
    })

    test('the 400 names the bad value and lists the allowed ones', async () => {
      mockGetQuery.mockReturnValue({ muscle: 'SHOULDERS,BICEP' })

      await expect(run()).rejects.toMatchObject({
        statusCode: 400,
        statusMessage: expect.stringContaining('BICEP'),
        data: { param: 'muscle', invalid: ['BICEP'], allowed: expect.arrayContaining(['BICEPS', 'SHOULDERS']) },
      })
    })
  })

  test('the OpenAPI docs list every enum value (the meta is static, so it is written out by hand)', () => {
    const source = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'index.get.ts'), 'utf-8')
    const meta = source.slice(source.indexOf('defineRouteMeta('), source.indexOf('function parseEnumFilter'))
    for (const value of [...Object.values(MuscleGroup), ...Object.values(Equipment), ...Object.values(MovementPattern), ...Object.values(MeasuredBy)]) {
      expect(meta, `OpenAPI description is missing ${value}`).toMatch(new RegExp(`\\b${value}\\b`))
    }
  })

  test('throws 500 on database error and logs it', async () => {
    const dbError = new Error('connection reset')
    mockFindManyExercise.mockRejectedValueOnce(dbError)

    await expect(run()).rejects.toMatchObject({ statusCode: 500, statusMessage: 'Failed to fetch exercises' })
    expect(logger.error).toHaveBeenCalledWith({ err: dbError, route: 'GET /api/exercises' }, '[GET /api/exercises] Failed to fetch exercises')
  })
})
