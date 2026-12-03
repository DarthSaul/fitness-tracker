-- The on-demand workout catalog: a curated workout stands on its own, and
-- belonging to a collection becomes optional. Expand-only: every existing
-- workout keeps its id, collection, category and order; curated rows gain a
-- name and a slug; owned rows (USER / AI) are untouched.
--
-- Released iOS builds decode category as a required String and order as a
-- required Int in every standalone embed, so a curated row still requires
-- both. Only collectionId becomes optional.

-- AlterTable
ALTER TABLE "StandaloneWorkout" ADD COLUMN "slug" TEXT;

-- Backfill, curated rows only. The name is the title the iOS client composes
-- today ("Arms Only #1"), so its display doesn't change. A curated name was
-- never set before, but don't overwrite one if it was.
UPDATE "StandaloneWorkout"
SET "name" = "category" || ' #' || "order"
WHERE "origin" = 'CURATED' AND "name" IS NULL;

-- The slug ports slugify (shared/utils/slug.ts): lowercase, drop apostrophes,
-- collapse every run of non [a-z0-9] into "-", trim "-". "Arms Only #1" →
-- "arms-only-1". Write-once from here on, like Exercise.slug.
UPDATE "StandaloneWorkout"
SET "slug" = btrim(regexp_replace(regexp_replace(lower("name"), '[''’]', '', 'g'), '[^a-z0-9]+', '-', 'g'), '-')
WHERE "origin" = 'CURATED';

-- CreateIndex. A plain unique index: owned rows keep slug NULL, and NULLs
-- never collide.
CREATE UNIQUE INDEX "StandaloneWorkout_slug_key" ON "StandaloneWorkout"("slug");

-- Replace the raw CHECK from 20261201120000. The curated branch no longer
-- requires a collection, and now requires a non-blank name and a well-formed
-- slug. The owned branch is unchanged, character for character.
ALTER TABLE "StandaloneWorkout" DROP CONSTRAINT "StandaloneWorkout_curated_or_owned";
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_curated_or_owned" CHECK (
  ("origin" = 'CURATED'
    AND "ownerId" IS NULL AND "archivedAt" IS NULL
    AND "category" IS NOT NULL AND "order" IS NOT NULL
    AND "name" IS NOT NULL AND btrim("name") <> ''
    AND "slug" IS NOT NULL AND "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
  OR
  ("origin" <> 'CURATED'
    AND "ownerId" IS NOT NULL AND "name" IS NOT NULL AND btrim("name") <> ''
    AND "collectionId" IS NULL AND "category" IS NULL AND "order" IS NULL)
);

-- Only a curated workout has a slug: deep links resolve it, so a user's own
-- workout must never carry one (say, copied from a curated template). Kept
-- separate so the owned branch above stays exactly as it was.
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_slug_curated_only" CHECK (
  "origin" = 'CURATED' OR "slug" IS NULL
);

-- (collectionId, category, order) stays unique within a collection, but
-- Postgres treats NULLs as distinct, so that index can't see two
-- collection-less workouts. This one does.
CREATE UNIQUE INDEX "StandaloneWorkout_curated_no_collection_category_order_key"
ON "StandaloneWorkout" ("category", "order") WHERE "origin" = 'CURATED' AND "collectionId" IS NULL;
