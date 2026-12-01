-- User-owned standalone workouts ("My Workouts"). Expand-only: every existing
-- row is curated and keeps its id, collection, category and order. No owned
-- row can exist until the code that creates them is deployed.

-- CreateEnum
CREATE TYPE "StandaloneWorkoutOrigin" AS ENUM ('CURATED', 'USER', 'AI');

-- AlterTable
ALTER TABLE "StandaloneWorkout" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "origin" "StandaloneWorkoutOrigin" NOT NULL DEFAULT 'CURATED',
ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "collectionId" DROP NOT NULL,
ALTER COLUMN "category" DROP NOT NULL,
ALTER COLUMN "order" DROP NOT NULL;

-- An existing row was last changed when it was created.
UPDATE "StandaloneWorkout" SET "updatedAt" = "createdAt";

-- CreateIndex
CREATE INDEX "StandaloneWorkout_ownerId_idx" ON "StandaloneWorkout"("ownerId");

-- AddForeignKey
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Raw CHECK (Prisma can't express it), following ScheduledWorkout_one_kind:
-- a curated row sits in a collection and has no owner; an owned row (USER or
-- AI) has an owner and a non-blank name and sits in no collection. Only
-- owned rows are ever archived.
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_curated_or_owned" CHECK (
  ("origin" = 'CURATED'
    AND "ownerId" IS NULL AND "archivedAt" IS NULL
    AND "collectionId" IS NOT NULL AND "category" IS NOT NULL AND "order" IS NOT NULL)
  OR
  ("origin" <> 'CURATED'
    AND "ownerId" IS NOT NULL AND "name" IS NOT NULL AND btrim("name") <> ''
    AND "collectionId" IS NULL AND "category" IS NULL AND "order" IS NULL)
);

-- Re-run of the 20261130140000 backfill, which the collections deploy left
-- for later. It must run HERE, while no custom workout exists: a share of a
-- custom workout has sharedCollectionName NULL by design, and once its
-- session is deleted nothing on the Post tells it apart from a curated share,
-- so the backfill can never safely run again after this. Every STANDALONE
-- share still without a name was made by a deploy before collections, when
-- "Strength on the Go" was the only collection.
UPDATE "Post"
SET "sharedCollectionName" = 'Strength on the Go'
WHERE "sharedWorkoutKind" = 'STANDALONE' AND "sharedCollectionName" IS NULL;
