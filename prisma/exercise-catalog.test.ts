import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { Equipment, MeasuredBy, MovementPattern, MuscleGroup } from '@prisma/client'
import { EXERCISE_DETAILS } from './exercise-catalog'

const seedSource = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'seed.ts'), 'utf-8')

/**
 * Every exercise name the seed writes to the catalog: the `ex(...)` program
 * helper, the `wex(...)` standalone helper, and the CORE_EXERCISES list.
 * seed.ts runs main() on import, so it is parsed rather than imported.
 */
function seededExerciseNames(): Set<string> {
  const names = new Set<string>()
  for (const m of seedSource.matchAll(/\bw?ex\(\s*(['"`])((?:(?!\1).)+)\1/gs)) {
    names.add(m[2]!.trim().replace(/\s+/g, ' '))
  }
  const core = seedSource.match(/CORE_EXERCISES = \[([\s\S]*?)\]/)
  for (const m of core![1]!.matchAll(/'([^']+)'/g)) names.add(m[1]!)
  return names
}

describe('exercise catalog details', () => {
  const seeded = seededExerciseNames()
  const catalogued = new Set(Object.keys(EXERCISE_DETAILS))

  test('the seed parse finds the catalog', () => {
    expect(seeded.size).toBeGreaterThan(80)
  })

  test('every seeded exercise has details', () => {
    const missing = [...seeded].filter(name => !catalogued.has(name))
    expect(missing, 'add these to EXERCISE_DETAILS').toEqual([])
  })

  test('every entry belongs to a seeded exercise', () => {
    const orphans = [...catalogued].filter(name => !seeded.has(name))
    expect(orphans, 'renamed or removed from the seed?').toEqual([])
  })

  test.each(Object.entries(EXERCISE_DETAILS))('%s is complete and well-formed', (_name, details) => {
    expect(details.description.trim().length).toBeGreaterThan(20)
    expect(details.muscleFocus.length).toBeGreaterThan(0)
    expect(details.equipment.length).toBeGreaterThan(0)
    expect(new Set(details.muscleFocus).size).toBe(details.muscleFocus.length)
    expect(new Set(details.equipment).size).toBe(details.equipment.length)
    for (const m of details.muscleFocus) expect(Object.values(MuscleGroup)).toContain(m)
    for (const e of details.equipment) expect(Object.values(Equipment)).toContain(e)
    expect(Object.values(MovementPattern)).toContain(details.movementPattern)
    expect(Object.values(MeasuredBy)).toContain(details.measuredBy)
  })
})

describe('exercise naming', () => {
  // The implement leads the name ("DB Reverse Grip Curls", not "Reverse Grip
  // DB Curls"), so related exercises sort together and read the same way.
  const names = [...seededExerciseNames()]

  test.each(['DB', 'Barbell', 'KB'])('a name containing "%s" starts with it', (word) => {
    const misplaced = names.filter(n => new RegExp(`\\b${word}\\b`).test(n) && !n.startsWith(`${word} `))
    expect(misplaced).toEqual([])
  })

  test('the merged duplicate is gone', () => {
    expect(names).not.toContain('Seated DB Shoulder Press')
    expect(names).toContain('DB Seated Overhead Press')
  })
})

describe('seed.ts writes exercise details', () => {
  const upsertBlocks = seedSource
    .split('prisma.exercise.upsert(')
    .slice(1)
    .map(block => block.slice(0, block.indexOf('});')))

  test('every catalog upsert applies details on both update and create', () => {
    expect(upsertBlocks).toHaveLength(3)
    for (const block of upsertBlocks) {
      const updateBranch = block.slice(block.indexOf('update:'), block.indexOf('create:'))
      const createBranch = block.slice(block.indexOf('create:'))
      expect(updateBranch, `update branch must refresh details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
      expect(createBranch, `create branch must set details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
    }
  })
})
