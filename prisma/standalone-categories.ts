/**
 * The categories of the on-demand workout catalog ("Arms Only", "DB Only", …),
 * one `StandaloneCategory` row each. The seed upserts them by slug and links
 * every curated workout it creates to its category by name.
 *
 * Categories are global, not per collection: a category may hold workouts
 * from several collections, as `GET /api/catalog?category=` already assumes.
 *
 * Expand phase: `StandaloneWorkout.category` (the plain string released iOS
 * builds decode) stays, and is still written alongside `categoryId`, so
 * `name` must stay equal to that string. Renaming a category therefore waits
 * for the contract phase, when the string column is dropped.
 *
 * `slug` is write-once, like StandaloneWorkout.slug: keep it on a rename.
 * `order` is display order. Migration 20261207120000_standalone_categories
 * backfilled 1..n in byte order of name; a category added later takes the
 * next free number.
 */

export interface StandaloneCategoryInput {
  /** slugify(name), write-once. */
  slug: string
  /** Equal to the `category` string on every workout filed under it. */
  name: string
  order: number
}

export const STANDALONE_CATEGORIES: readonly StandaloneCategoryInput[] = [
  { slug: 'arms-only', name: 'Arms Only', order: 1 },
  { slug: 'core', name: 'Core', order: 2 },
  { slug: 'db-only', name: 'DB Only', order: 3 },
  { slug: 'deads-bench', name: 'Deads/Bench', order: 4 },
  { slug: 'kb-only', name: 'KB Only', order: 5 },
  { slug: 'lower-body', name: 'Lower Body', order: 6 },
  { slug: 'total-body', name: 'Total Body', order: 7 },
  { slug: 'upper-pull', name: 'Upper Pull', order: 8 },
  { slug: 'upper-push', name: 'Upper Push', order: 9 },
]
