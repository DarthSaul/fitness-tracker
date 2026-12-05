import { describe, test, expect } from 'vitest'
import { slugify } from '../shared/utils/slug'
import { CORE_EXERCISES } from './exercise-catalog'
import { CORE_STRENGTH, CORE_STRENGTH_WORKOUTS } from './core-strength-workouts'

describe('CORE_STRENGTH_WORKOUTS', () => {
  test('offers 5, 6 and 10 minute circuits', () => {
    const minutes = CORE_STRENGTH_WORKOUTS.map((w) => (w.intervals.length * (w.timeSeconds + w.restSeconds)) / 60)
    expect(new Set(minutes)).toEqual(new Set([5, 6, 10]))
  })

  test.each(CORE_STRENGTH_WORKOUTS.map((w) => [w.name, w] as const))('%s lasts the minutes its name says', (name, w) => {
    const minutes = Number(name.match(/^(\d+)-Min /)?.[1])
    expect(w.intervals.length * (w.timeSeconds + w.restSeconds)).toBe(minutes * 60)
  })

  test('every interval is a core exercise (PUT core-workout accepts only those)', () => {
    for (const w of CORE_STRENGTH_WORKOUTS) {
      for (const name of w.intervals) expect(CORE_EXERCISES, `${w.name}: ${name}`).toContain(name)
    }
  })

  test('timing is within the CoreWorkout bounds', () => {
    for (const w of CORE_STRENGTH_WORKOUTS) {
      expect(w.timeSeconds).toBeGreaterThanOrEqual(1)
      expect(w.timeSeconds).toBeLessThanOrEqual(3600)
      expect(w.restSeconds).toBeGreaterThanOrEqual(0)
      expect(w.restSeconds).toBeLessThanOrEqual(3600)
      // PUT core-workout caps a circuit at 50 entries.
      expect(w.intervals.length).toBeLessThanOrEqual(50)
    }
  })

  test('slug is slugify(name), and slugs and orders are unique', () => {
    for (const w of CORE_STRENGTH_WORKOUTS) expect(w.slug).toBe(slugify(w.name))
    expect(new Set(CORE_STRENGTH_WORKOUTS.map((w) => w.slug)).size).toBe(CORE_STRENGTH_WORKOUTS.length)
    expect(new Set(CORE_STRENGTH_WORKOUTS.map((w) => w.order)).size).toBe(CORE_STRENGTH_WORKOUTS.length)
  })

  test('sits after Strength on the Go in display order', () => {
    expect(CORE_STRENGTH.order).toBe(2)
  })
})
