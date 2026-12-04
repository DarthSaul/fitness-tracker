/**
 * Write the catalog details (`description`, `muscleFocus`, `equipment`,
 * `movementPattern`, `measuredBy`, and `loadType` derived from equipment)
 * from `prisma/exercise-catalog.ts` onto the existing `Exercise` rows,
 * matched by name.
 *
 * The seed does the same on every run, but the seed also creates programs and
 * standalone workouts. This script touches only those six columns on rows
 * that already exist: it never creates, deletes or renames an exercise, and
 * never touches `slug` or media.
 *
 * Dry run by default: prints what would change. Pass `--apply` to write.
 * Idempotent: rows already matching the catalog are reported as unchanged.
 *
 * Usage:
 *   pnpm catalog:details               (hosted DB, dry run)
 *   pnpm catalog:details -- --apply    (hosted DB, write)
 *   pnpm db:local:catalog:details -- --apply
 */
import { PrismaClient } from '@prisma/client'
import { EXERCISE_DETAILS, exerciseDetails, type CatalogDetails } from '../../prisma/exercise-catalog'

const prisma = new PrismaClient()
const apply = process.argv.includes('--apply')

function sameList<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

function matches(
  row: { description: string | null, muscleFocus: string[], equipment: string[], movementPattern: string | null, measuredBy: string, loadType: string },
  details: CatalogDetails,
): boolean {
  return row.description === details.description
    && sameList(row.muscleFocus, details.muscleFocus)
    && sameList(row.equipment, details.equipment)
    && row.movementPattern === details.movementPattern
    && row.measuredBy === details.measuredBy
    && row.loadType === details.loadType
}

async function main(): Promise<void> {
  const rows = await prisma.exercise.findMany({
    select: { id: true, name: true, description: true, muscleFocus: true, equipment: true, movementPattern: true, measuredBy: true, loadType: true },
    orderBy: { name: 'asc' },
  })
  const inDb = new Set(rows.map(r => r.name))

  const toUpdate: Array<{ id: string, name: string, details: CatalogDetails, previous: string | null }> = []
  let unchanged = 0
  const uncatalogued: string[] = []

  for (const row of rows) {
    if (!EXERCISE_DETAILS[row.name]) {
      uncatalogued.push(row.name)
      continue
    }
    const details = exerciseDetails(row.name) as CatalogDetails
    if (matches(row, details)) unchanged++
    else toUpdate.push({ id: row.id, name: row.name, details, previous: row.description })
  }
  const notInDb = Object.keys(EXERCISE_DETAILS).filter(name => !inDb.has(name))

  console.log(`${rows.length} exercises in the database`)
  console.log(`  ${toUpdate.length} to update, ${unchanged} already up to date`)
  for (const u of toUpdate) {
    const overwrite = u.previous && u.previous !== u.details.description ? ' (replaces an existing description)' : ''
    console.log(`  ~ ${u.name}: [${u.details.muscleFocus.join(', ')}] / [${u.details.equipment.join(', ')}] / ${u.details.movementPattern} / ${u.details.measuredBy} / ${u.details.loadType}${overwrite}`)
  }
  if (uncatalogued.length) {
    console.log(`\n${uncatalogued.length} in the database with no catalog entry (left alone):`)
    for (const name of uncatalogued) console.log(`  ? ${name}`)
  }
  if (notInDb.length) {
    console.log(`\n${notInDb.length} catalog entries with no row (the seed creates them; for the core and catalog-only lists so does pnpm catalog:create-missing):`)
    for (const name of notInDb) console.log(`  - ${name}`)
  }

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to write.')
    return
  }

  await prisma.$transaction(
    toUpdate.map(u => prisma.exercise.update({
      where: { id: u.id },
      data: {
        description: u.details.description,
        muscleFocus: u.details.muscleFocus,
        equipment: u.details.equipment,
        movementPattern: u.details.movementPattern,
        measuredBy: u.details.measuredBy,
        loadType: u.details.loadType,
      },
    })),
  )
  console.log(`\nUpdated ${toUpdate.length} exercises.`)
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
