-- Bodyweight exercises: an exercise says whether its sets carry an external
-- load. BODYWEIGHT sets log reps with no weight and trend on reps, not e1RM.
-- Expand-only: one enum and one defaulted column. main's Prisma client
-- doesn't select the column and keeps working against it.

-- CreateEnum
CREATE TYPE "LoadType" AS ENUM ('EXTERNAL', 'BODYWEIGHT');

-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN "loadType" "LoadType" NOT NULL DEFAULT 'EXTERNAL';

-- Backfill, mirroring loadTypeFor (prisma/exercise-catalog.ts): BODYWEIGHT
-- when no listed equipment adds a load. Rows with no equipment recorded are
-- left EXTERNAL rather than guessed. The seed and `catalog:details` write the
-- same value from the catalog afterwards.
UPDATE "Exercise"
SET "loadType" = 'BODYWEIGHT'
WHERE cardinality("equipment") > 0
  AND NOT ("equipment" && ARRAY['BARBELL', 'EZ_BAR', 'DUMBBELL', 'KETTLEBELL', 'CABLE', 'BAND', 'WEIGHT_PLATE']::"Equipment"[]);
