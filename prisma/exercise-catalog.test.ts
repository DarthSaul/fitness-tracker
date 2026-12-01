import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { Equipment, MeasuredBy, MovementPattern, MuscleGroup } from '@prisma/client'
import { slugify } from '../shared/utils/slug'
import { CATALOG_ONLY_EXERCISES, EXERCISE_DETAILS } from './exercise-catalog'

const seedSource = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'seed.ts'), 'utf-8')

/**
 * Every exercise name the seed writes to the catalog: the `ex(...)` program
 * helper, the `wex(...)` standalone helper, the CORE_EXERCISES list, and
 * CATALOG_ONLY_EXERCISES (imported, since it lives in exercise-catalog.ts).
 * seed.ts runs main() on import, so it is parsed rather than imported.
 */
function seededExerciseNames(): Set<string> {
  const names = new Set<string>()
  for (const m of seedSource.matchAll(/\bw?ex\(\s*(['"`])((?:(?!\1).)+)\1/gs)) {
    names.add(m[2]!.trim().replace(/\s+/g, ' '))
  }
  const core = seedSource.match(/CORE_EXERCISES = \[([\s\S]*?)\]/)
  for (const m of core![1]!.matchAll(/'([^']+)'/g)) names.add(m[1]!)
  if (/for \(const name of CATALOG_ONLY_EXERCISES\)/.test(seedSource)) {
    for (const name of CATALOG_ONLY_EXERCISES) names.add(name)
  }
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

  // MoveKit clips bought 2026-12-01 for exercises no workout uses yet. Their
  // storage paths are filed under these slugs, so the names are pinned.
  test.each([
    ['KB Renegade Rows', 'kb-renegade-rows'],
    ['KB Goblet Curls', 'kb-goblet-curls'],
    ['Bodyweight Reverse Crunch', 'bodyweight-reverse-crunch'],
    ['Bodyweight Sit-Up', 'bodyweight-sit-up'],
    ['Bodyweight V-Up', 'bodyweight-v-up'],
  ])('%s is seeded and slugs to %s', (name, slug) => {
    expect(names).toContain(name)
    expect(CATALOG_ONLY_EXERCISES).toContain(name)
    expect(slugify(name)).toBe(slug)
  })

  test('the merged duplicate is gone', () => {
    expect(names).not.toContain('Seated DB Shoulder Press')
    expect(names).toContain('DB Seated Overhead Press')
  })
})

describe('catalog-only exercises', () => {
  test('the seed creates a row for each one', () => {
    expect(seedSource).toMatch(/for \(const name of CATALOG_ONLY_EXERCISES\) \{\s*await prisma\.exercise\.upsert\(/)
  })

  test('the list has no duplicates', () => {
    expect(new Set(CATALOG_ONLY_EXERCISES).size).toBe(CATALOG_ONLY_EXERCISES.length)
  })
})

describe('seed.ts writes exercise details', () => {
  const upsertBlocks = seedSource
    .split('prisma.exercise.upsert(')
    .slice(1)
    .map(block => block.slice(0, block.indexOf('});')))

  test('every catalog upsert applies details on both update and create', () => {
    expect(upsertBlocks).toHaveLength(4)
    for (const block of upsertBlocks) {
      const updateBranch = block.slice(block.indexOf('update:'), block.indexOf('create:'))
      const createBranch = block.slice(block.indexOf('create:'))
      expect(updateBranch, `update branch must refresh details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
      expect(createBranch, `create branch must set details:\n${block}`).toMatch(/exerciseDetails\(name\)/)
    }
  })
})
