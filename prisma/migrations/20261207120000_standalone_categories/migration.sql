-- A lookup table for the on-demand catalog's categories ("Arms Only",
-- "DB Only", …), replacing free-text strings over time.
--
-- Expand only. StandaloneWorkout keeps its "category" string: released iOS
-- builds decode it as a required String in every standalone embed, and
-- production's current client (which shares this database) reads it and its
-- seed writes it. Hence:
-- - "categoryId" is added nullable, and nothing requires it, so an insert that
--   never sets it (the current seed) still succeeds;
-- - "category" is never altered or rewritten;
-- - the (collectionId, category, order) uniques stay as they are.
-- The contract phase (once nothing reads the string) makes "categoryId"
-- required for curated rows and drops "category".

-- CreateTable
CREATE TABLE "StandaloneCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandaloneCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StandaloneCategory_slug_key" ON "StandaloneCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "StandaloneCategory_name_key" ON "StandaloneCategory"("name");

-- Same as every other table: the app connects as the owning role and
-- bypasses RLS; this blocks Supabase PostgREST access.
ALTER TABLE "StandaloneCategory" ENABLE ROW LEVEL SECURITY;

-- One category per distinct curated string, whatever this database holds,
-- numbered 1..n in byte order of name (COLLATE "C", so the result doesn't
-- depend on the database's locale). The slug ports slugify
-- (shared/utils/slug.ts), as 20261203120000_on_demand_catalog does for
-- workout slugs. The seed upserts the same rows by slug from
-- prisma/standalone-categories.ts and owns them from here on.
--
-- Two distinct names can slugify alike ("DB Only" / "Db Only"). Each still
-- needs its own row, since a category's name must equal its workouts'
-- string, so the first in byte order keeps the base slug and the rest get
-- "-2", "-3", … rather than the unique index failing the migration.
INSERT INTO "StandaloneCategory" ("id", "slug", "name", "order")
SELECT
    gen_random_uuid()::text,
    CASE WHEN "slugRank" = 1 THEN "baseSlug" ELSE "baseSlug" || '-' || "slugRank" END,
    "category",
    row_number() OVER (ORDER BY "category" COLLATE "C")
FROM (
    SELECT
        "category",
        "baseSlug",
        row_number() OVER (PARTITION BY "baseSlug" ORDER BY "category" COLLATE "C") AS "slugRank"
    FROM (
        SELECT
            "category",
            btrim(regexp_replace(regexp_replace(lower("category"), '[''’]', '', 'g'), '[^a-z0-9]+', '-', 'g'), '-') AS "baseSlug"
        FROM (SELECT DISTINCT "category" FROM "StandaloneWorkout" WHERE "origin" = 'CURATED' AND "category" IS NOT NULL) AS distinct_categories
    ) AS slugged
) AS categories;

-- AlterTable. Expand: nullable, and stays nullable in this phase.
ALTER TABLE "StandaloneWorkout" ADD COLUMN "categoryId" TEXT;

-- Link every curated workout to the category of the same name. Owned
-- workouts (USER / AI) have no category and are untouched.
UPDATE "StandaloneWorkout"
SET "categoryId" = c."id"
FROM "StandaloneCategory" c
WHERE c."name" = "StandaloneWorkout"."category"
  AND "StandaloneWorkout"."origin" = 'CURATED';

-- Only a curated workout has a category, as for slug. Kept separate so the
-- owned branch of the curated-or-owned CHECK stays exactly as it was.
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_category_curated_only" CHECK (
  "origin" = 'CURATED' OR "categoryId" IS NULL
);

-- CreateIndex
CREATE INDEX "StandaloneWorkout_categoryId_idx" ON "StandaloneWorkout"("categoryId");

-- AddForeignKey
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "StandaloneCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
