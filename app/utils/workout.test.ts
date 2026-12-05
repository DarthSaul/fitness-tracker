import { describe, test, expect } from 'vitest'
import type { LoadType } from '~/types/program'
import { findNextActiveExercise, initialLogWeight, logsWeight } from './workout'

describe('initialLogWeight', () => {
  test('a logged weight wins for either load type', () => {
    expect(initialLogWeight(20, 135, 'EXTERNAL')).toBe(20)
    expect(initialLogWeight(20, 135, 'BODYWEIGHT')).toBe(20)
  })

  test('an unlogged EXTERNAL set starts from the prescribed weight', () => {
    expect(initialLogWeight(null, 135, 'EXTERNAL')).toBe(135)
  })

  // The weight field is hidden for bodyweight, so a prescribed weight would be
  // submitted without the user ever seeing it.
  test('an unlogged BODYWEIGHT set ignores a prescribed weight', () => {
    expect(initialLogWeight(null, 135, 'BODYWEIGHT')).toBeNull()
  })

  test('an unlogged BAND set ignores a prescribed weight', () => {
    expect(initialLogWeight(null, 135, 'BAND')).toBeNull()
  })
})

describe('logsWeight', () => {
  test('only an EXTERNAL exercise logs a weight', () => {
    expect(logsWeight('EXTERNAL')).toBe(true)
    expect(logsWeight('BODYWEIGHT')).toBe(false)
    expect(logsWeight('BAND')).toBe(false)
  })

  test('an exercise with no load type keeps the weight field', () => {
    expect(logsWeight(undefined)).toBe(true)
    expect(logsWeight(null)).toBe(true)
  })

  // A PWA tab on an older bundle can receive a value a newer server added.
  // The contract decodes it as EXTERNAL: an empty weight field is harmless.
  test('an unknown load type keeps the weight field', () => {
    expect(logsWeight('MYSTERY' as LoadType)).toBe(true)
  })
})

describe('findNextActiveExercise', () => {
  test('returns name of first exercise that has at least one incomplete set', () => {
    const workout = {
      session: {
        completedSets: [{ exerciseSetId: 'set-a1' }],
      },
      day: {
        exerciseGroups: [
          {
            exercises: [
              {
                exercise: { name: 'Bench Press' },
                sets: [{ id: 'set-a1' }, { id: 'set-a2' }],
              },
              {
                exercise: { name: 'Barbell Row' },
                sets: [{ id: 'set-b1' }],
              },
            ],
          },
        ],
      },
    }
    // set-a1 is complete but set-a2 is not — Bench Press is still in progress
    expect(findNextActiveExercise(workout as any)).toBe('Bench Press')
  })

  test('returns null when all sets across all exercises are completed', () => {
    const workout = {
      session: {
        completedSets: [
          { exerciseSetId: 'set-a1' },
          { exerciseSetId: 'set-b1' },
        ],
      },
      day: {
        exerciseGroups: [
          {
            exercises: [
              {
                exercise: { name: 'Bench Press' },
                sets: [{ id: 'set-a1' }],
              },
              {
                exercise: { name: 'Barbell Row' },
                sets: [{ id: 'set-b1' }],
              },
            ],
          },
        ],
      },
    }
    expect(findNextActiveExercise(workout as any)).toBeNull()
  })
})
