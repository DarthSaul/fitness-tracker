-- A collection level above category for standalone workouts. "Strength on
-- the Go" was only a screen title in the clients; it becomes the first
-- StandaloneCollection, and every existing workout is filed under it.
--
-- Safe for production's current client, which shares this database:
-- - it never creates StandaloneWorkout rows (only the seed does), so the new
--   NOT NULL column is always filled;
-- - nothing at runtime uses the old (category, order) unique, only the seed.
-- Existing StandaloneWorkout ids are unchanged, so sessions, scheduled
-- workouts and posts keep pointing at the same rows.

-- CreateTable
CREATE TABLE "StandaloneCollection" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandaloneCollection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StandaloneCollection_slug_key" ON "StandaloneCollection"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "StandaloneCollection_order_key" ON "StandaloneCollection"("order");

-- Same as every other table: the app connects as the owning role and
-- bypasses RLS; this blocks Supabase PostgREST access.
ALTER TABLE "StandaloneCollection" ENABLE ROW LEVEL SECURITY;

-- The first collection. The seed upserts the same row by slug and owns its
-- name, description and order from here on.
INSERT INTO "StandaloneCollection" ("id", "slug", "name", "description", "order")
VALUES (
    gen_random_uuid()::text,
    'strength-on-the-go',
    'Strength on the Go',
    'Single-session workouts you can pick up any day, no program needed.',
    1
);

-- Expand: nullable first, so the backfill can run.
ALTER TABLE "StandaloneWorkout" ADD COLUMN "collectionId" TEXT;

UPDATE "StandaloneWorkout"
SET "collectionId" = (SELECT "id" FROM "StandaloneCollection" WHERE "slug" = 'strength-on-the-go')
WHERE "collectionId" IS NULL;

ALTER TABLE "StandaloneWorkout" ALTER COLUMN "collectionId" SET NOT NULL;

-- Swap the unique: (category, order) is now unique within a collection.
DROP INDEX "StandaloneWorkout_category_order_key";

-- CreateIndex
CREATE UNIQUE INDEX "StandaloneWorkout_collectionId_category_order_key" ON "StandaloneWorkout"("collectionId", "category", "order");

-- AddForeignKey
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "StandaloneCollection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
