/**
 * Create the `Exercise` rows for `CORE_EXERCISES` and `CATALOG_ONLY_EXERCISES`
 * (`prisma/exercise-catalog.ts`) that an existing database doesn't have yet.
 * Each row gets its catalog details, a slug from `slugify`, and
 * `isCore = true` when it is in the core list (`catalogRowData`).
 *
 * The seed upserts these too, but the seed also writes programs, standalone
 * workouts and converges the core list. This script only inserts rows: it
 * never updates, renames or deletes an exercise, so an existing row's
 * write-once slug (and the media filed under it) and its core flag are never
 * touched. Details on existing rows are `pnpm catalog:details`'s job.
 *
 * Dry run by default: prints what would be created. Pass `--apply` to write.
 * Idempotent: names that already have a row are skipped. Stops without
 * writing if a new slug is already taken by another exercise.
 *
 * Usage:
 *   pnpm catalog:create-missing               (hosted DB, dry run)
 *   pnpm catalog:create-missing -- --apply    (hosted DB, write)
 *   pnpm db:local:catalog:create-missing -- --apply
 */
import { PrismaClient } from '@prisma/client'
import { CATALOG_ONLY_EXERCISES, CORE_EXERCISES, catalogRowData } from '../../prisma/exercise-catalog'

const prisma = new PrismaClient()
const apply = process.argv.includes('--apply')
const names = [...CORE_EXERCISES, ...CATALOG_ONLY_EXERCISES]

async function main(): Promise<void> {
  const existing = await prisma.exercise.findMany({
    where: { name: { in: names } },
    select: { name: true },
  })
  const existingNames = new Set(existing.map(e => e.name))
  const toCreate = names.filter(name => !existingNames.has(name)).map(catalogRowData)

  for (const c of toCreate) console.log(`  + ${c.name} → ${c.slug}${c.isCore ? ' (core)' : ''}`)
  console.log(`${toCreate.length} to create, ${existing.length} already exist`)

  const taken = await prisma.exercise.findMany({
    where: { slug: { in: toCreate.map(c => c.slug) } },
    select: { name: true, slug: true },
  })
  if (taken.length) {
    for (const t of taken) console.error(`  ! slug ${t.slug} is already used by "${t.name}"`)
    throw new Error('Slug collision: rename the catalog entry before creating it')
  }

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to write.')
    return
  }

  await prisma.$transaction(
    toCreate.map(c => prisma.exercise.create({ data: catalogRowData(c.name) })),
  )
  console.log(`\nCreated ${toCreate.length} exercises.`)
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
