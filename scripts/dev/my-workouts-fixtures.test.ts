import { describe, expect, test } from 'vitest'
import { CORE_EXERCISES, exerciseDetails } from '../../prisma/exercise-catalog'
import { MY_WORKOUTS } from './my-workouts-fixtures'

// The same limits POST /api/standalone-workouts enforces
// (docs/API_CONTRACT_CUSTOM_WORKOUTS.md), so the seed never writes a workout
// the API itself would reject.
const LIMITS = { nameMax: 100, descriptionMax: 500, groupsMax: 20, exercisesPerGroupMax: 10, setsPerExerciseMax: 20, labelMax: 50, restSecondsMax: 600 }

const exercises = MY_WORKOUTS.flatMap((w) => w.groups.flatMap((g) => g.exercises))

describe('MY_WORKOUTS', () => {
  test('gives `me` five or six saved workouts with distinct names', () => {
    expect(MY_WORKOUTS.length).toBeGreaterThanOrEqual(5)
    expect(MY_WORKOUTS.length).toBeLessThanOrEqual(6)
    expect(new Set(MY_WORKOUTS.map((w) => w.name)).size).toBe(MY_WORKOUTS.length)
  })

  test('every workout is within the create route limits', () => {
    for (const w of MY_WORKOUTS) {
      expect(w.name.trim().length).toBeGreaterThan(0)
      expect(w.name.length).toBeLessThanOrEqual(LIMITS.nameMax)
      expect((w.description ?? '').length).toBeLessThanOrEqual(LIMITS.descriptionMax)
      expect(w.groups.length).toBeGreaterThan(0)
      expect(w.groups.length).toBeLessThanOrEqual(LIMITS.groupsMax)
      for (const g of w.groups) {
        expect(g.exercises.length).toBeGreaterThan(0)
        expect(g.exercises.length).toBeLessThanOrEqual(LIMITS.exercisesPerGroupMax)
        expect((g.label ?? '').length).toBeLessThanOrEqual(LIMITS.labelMax)
        if (g.restSeconds !== undefined) expect(g.restSeconds).toBeLessThanOrEqual(LIMITS.restSecondsMax)
        if (g.type === 'SUPERSET') expect(g.exercises.length).toBeGreaterThan(1)
        for (const e of g.exercises) {
          expect(e.sets.length).toBeGreaterThan(0)
          expect(e.sets.length).toBeLessThanOrEqual(LIMITS.setsPerExerciseMax)
        }
      }
    }
  })

  test('every exercise is in the catalog and is not a core exercise', () => {
    for (const e of exercises) {
      expect(exerciseDetails(e.name).measuredBy, e.name).toBeDefined()
      expect(CORE_EXERCISES, e.name).not.toContain(e.name)
    }
  })

  test('bodyweight exercises carry no weight, as the clients hide it', () => {
    for (const e of exercises.filter((x) => exerciseDetails(x.name).loadType === 'BODYWEIGHT')) {
      for (const set of e.sets) expect(set.weight, e.name).toBeUndefined()
    }
  })

  test('timed and distance exercises state their target instead of reps', () => {
    for (const e of exercises.filter((x) => exerciseDetails(x.name).measuredBy !== 'REPS')) {
      for (const set of e.sets) expect(set.effortTarget, e.name).toBeTruthy()
    }
  })

  test('covers the shapes the list and builder have to render', () => {
    expect(MY_WORKOUTS.some((w) => w.groups.some((g) => g.type === 'SUPERSET'))).toBe(true)
    expect(MY_WORKOUTS.some((w) => !w.description)).toBe(true)
    expect(exercises.some((e) => exerciseDetails(e.name).loadType === 'BODYWEIGHT')).toBe(true)
    expect(exercises.some((e) => exerciseDetails(e.name).measuredBy === 'TIME')).toBe(true)
    expect(exercises.some((e) => exerciseDetails(e.name).measuredBy === 'DISTANCE')).toBe(true)
  })
})
