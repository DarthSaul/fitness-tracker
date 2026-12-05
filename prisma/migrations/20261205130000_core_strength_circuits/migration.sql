-- Core Strength: curated timed circuits (docs/API_CONTRACT_CORE_STRENGTH.md).
-- Expand-only: three nullable columns, a CHECK every existing row passes
-- (all NULL), one foreign key and its index. Nothing is backfilled.

-- AlterTable. An interval workout is a timed circuit: each exercise entry is
-- one work interval of intervalTimeSeconds, followed by intervalRestSeconds.
ALTER TABLE "StandaloneWorkout" ADD COLUMN "intervalTimeSeconds" INTEGER,
ADD COLUMN "intervalRestSeconds" INTEGER;

-- Both or neither, bounded like CoreWorkout_time_bounds, and curated only: a
-- user's own workout has no timer until the builder supports one. The
-- IS NOT NULLs matter: NULL BETWEEN … is NULL, which a CHECK lets through, so
-- without them half a pair would pass.
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_interval" CHECK (
  ("intervalTimeSeconds" IS NULL AND "intervalRestSeconds" IS NULL)
  OR
  ("origin" = 'CURATED'
    AND "intervalTimeSeconds" IS NOT NULL AND "intervalRestSeconds" IS NOT NULL
    AND "intervalTimeSeconds" BETWEEN 1 AND 3600
    AND "intervalRestSeconds" BETWEEN 0 AND 3600)
);

-- AlterTable. The curated circuit a session's core plan was copied from.
ALTER TABLE "CoreWorkout" ADD COLUMN "sourceStandaloneWorkoutId" TEXT;

-- CreateIndex
CREATE INDEX "CoreWorkout_sourceStandaloneWorkoutId_idx" ON "CoreWorkout"("sourceStandaloneWorkoutId");

-- AddForeignKey. The plan is a copy, so losing the source only loses the label.
ALTER TABLE "CoreWorkout" ADD CONSTRAINT "CoreWorkout_sourceStandaloneWorkoutId_fkey" FOREIGN KEY ("sourceStandaloneWorkoutId") REFERENCES "StandaloneWorkout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable. A snapshot taken when a PROGRAM share is created, like
-- sharedProgramName: the finished core circuit's name.
ALTER TABLE "Post" ADD COLUMN "sharedCoreName" TEXT;
