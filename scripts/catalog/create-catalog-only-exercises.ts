/**
 * Create the `Exercise` rows for `CATALOG_ONLY_EXERCISES`
 * (`prisma/exercise-catalog.ts`) that an existing database doesn't have yet,
 * with their catalog details and a slug from `slugify`.
 *
 * The seed upserts these too, but the seed also writes programs, standalone
 * workouts and the core list. This script only inserts rows: it never
 * updates, renames or deletes an exercise, so an existing row's write-once
 * slug (and the media filed under it) is never touched. Details on existing
 * rows are `pnpm catalog:details`'s job.
 *
 * Dry run by default: prints what would be created. Pass `--apply` to write.
 * Idempotent: names that already have a row are reported and skipped. Stops
 * without writing if a new slug is already taken by another exercise.
 *
 * Usage:
 *   pnpm catalog:create-missing               (hosted DB, dry run)
 *   pnpm catalog:create-missing -- --apply    (hosted DB, write)
 *   pnpm db:local:catalog:create-missing -- --apply
 */
import { PrismaClient } from '@prisma/client'
import { slugify } from '../../shared/utils/slug'
import { CATALOG_ONLY_EXERCISES, EXERCISE_DETAILS } from '../../prisma/exercise-catalog'

const prisma = new PrismaClient()
const apply = process.argv.includes('--apply')

async function main(): Promise<void> {
  const existing = await prisma.exercise.findMany({
    where: { name: { in: [...CATALOG_ONLY_EXERCISES] } },
    select: { name: true, slug: true },
  })
  const existingNames = new Set(existing.map(e => e.name))
  const toCreate = CATALOG_ONLY_EXERCISES
    .filter(name => !existingNames.has(name))
    .map(name => ({ name, slug: slugify(name) }))

  for (const e of existing) console.log(`  = ${e.name} (exists, slug ${e.slug})`)
  for (const c of toCreate) console.log(`  + ${c.name} → ${c.slug}`)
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
    toCreate.map(c => prisma.exercise.create({
      data: { name: c.name, slug: c.slug, ...EXERCISE_DETAILS[c.name]! },
    })),
  )
  console.log(`\nCreated ${toCreate.length} exercises.`)
}

main()
  .catch((error: unknown) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
