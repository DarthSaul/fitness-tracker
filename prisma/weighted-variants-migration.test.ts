/**
 * Static checks on migration 20261206130000_weighted_variants.
 *
 * Creates "Weighted Pull Up", "Weighted Chin Up" and "Weighted Dips", then
 * re-points the program slots whose set notes say "weighted" or "add weight"
 * away from the bodyweight exercise, which hides the weight field. Running it
 * against data needs Postgres (the local stack); these tests pin what a later
 * edit could quietly break: the created rows match the catalog, and only
 * those slots move.
 */
import { describe, test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { slugify } from '../shared/utils/slug'
import { exerciseDetails } from './exercise-catalog'

const migrations = resolve(dirname(fileURLToPath(import.meta.url)), 'migrations')
const sql = readFileSync(resolve(migrations, '20261206130000_weighted_variants/migration.sql'), 'utf-8')

/** Statements without comments, whitespace collapsed. */
const code = sql.replace(/--.*$/gm, '').replace(/\s+/g, ' ')

/** The VALUES row inserting one exercise, by name. */
function insertRow(name: string): string {
  const row = code.match(new RegExp(`\\( ?gen_random_uuid\\(\\)::text, '${name}',.*?'::"LoadType" ?\\)`))?.[0]
  if (!row) throw new Error(`no insert row for ${name}`)
  return row
}

const pgArray = (values: readonly string[]): string => `ARRAY[${values.map(v => `'${v}'`).join(', ')}]`

describe('20261206130000_weighted_variants', () => {
  test.each(['Weighted Pull Up', 'Weighted Chin Up', 'Weighted Dips'])('inserts %s exactly as the catalog describes it', (name) => {
    const d = exerciseDetails(name)
    const row = insertRow(name)
    expect(row).toContain(`'${slugify(name)}'`)
    expect(row).toContain(`'${d.description!.replace(/'/g, "''")}'`)
    expect(row).toContain(`${pgArray(d.muscleFocus!)}::"MuscleGroup"[]`)
    expect(row).toContain(`${pgArray(d.equipment!)}::"Equipment"[]`)
    expect(row).toContain(`'${d.movementPattern}'::"MovementPattern"`)
    expect(row).toContain(`'${d.measuredBy}'::"MeasuredBy"`)
    expect(row).toContain(`'${d.loadType}'::"LoadType"`)
  })

  test('the inserts skip a row that already exists, so re-running is a no-op', () => {
    // Descriptions contain semicolons, so check the clause sits between the
    // INSERT and the next statement rather than matching up to a ";".
    const insert = code.indexOf('INSERT INTO "Exercise"')
    const conflict = code.indexOf('ON CONFLICT DO NOTHING;')
    expect(insert).toBeGreaterThanOrEqual(0)
    expect(conflict).toBeGreaterThan(insert)
    expect(conflict).toBeLessThan(code.indexOf('WITH moved AS'))
  })

  test('re-points only slots with a set note saying "weighted" or "add weight", from the bodyweight exercise to its weighted one', () => {
    expect(code).toMatch(/\('Chin Up', 'Weighted Chin Up'\)/)
    expect(code).toMatch(/\('Pull Up', 'Weighted Pull Up'\)/)
    expect(code).toMatch(/\('Dips or Bench Dips', 'Weighted Dips'\)/)
    expect(code).toMatch(/UPDATE "ProgramExercise" pe SET "exerciseId" = w\.id .*WHERE pe\."exerciseId" = b\.id .*AND EXISTS \( ?SELECT 1 FROM "ExerciseSet" s WHERE s\."programExerciseId" = pe\.id AND s\."notes" ~\* '\\m\(weighted\|add weight\)\\M' ?\)/)
  })

  test('creates Weighted Dips too, in case the catalog script has not run yet', () => {
    expect(insertRow('Weighted Dips')).toContain(`'${slugify('Weighted Dips')}'`)
  })

  test("a swap on a moved slot records the slot's new exercise as its original", () => {
    expect(code).toMatch(/UPDATE "WorkoutExerciseSwap" sw SET "originalExerciseId" = moved\.new_id FROM moved WHERE sw\."programExerciseId" = moved\.id AND sw\."originalExerciseId" = moved\.old_id/)
  })

  // The catalog dropped Chin Up's "add weight" advice; existing databases need
  // the same text, or Chin Up keeps telling users to add weight it can't log.
  test("updates Chin Up's description to the catalog's", () => {
    const description = exerciseDetails('Chin Up').description!.replace(/'/g, "''")
    expect(code).toContain(`UPDATE "Exercise" SET "description" = '${description}' WHERE "name" = 'Chin Up';`)
  })

  test('creates the exercises before re-pointing to them', () => {
    expect(code.indexOf('INSERT INTO "Exercise"')).toBeLessThan(code.indexOf('UPDATE "ProgramExercise"'))
  })
})
