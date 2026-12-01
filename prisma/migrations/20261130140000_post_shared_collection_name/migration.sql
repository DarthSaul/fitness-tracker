-- A standalone workout share snapshots its collection's name, as a program
-- share snapshots the program's (docs/social/SPEC-workout-shares.md,
-- "Amendment: collection name"). Clients stop hardcoding "Strength on the Go".
--
-- EXPAND step. Production's current client creates STANDALONE shares without
-- this column, so the CHECK does not require it yet: a share created between
-- this migration and the deploy has a null collection name, and the payload
-- says so (collectionName: null). The contract step, once the deploy is live:
-- re-run the backfill below, then require the name for STANDALONE.

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "sharedCollectionName" TEXT;

-- Backfill: every standalone workout belonged to "Strength on the Go" until
-- collections existed. The session may be gone (ON DELETE SET NULL), so the
-- name is a literal rather than a join.
UPDATE "Post"
SET "sharedCollectionName" = 'Strength on the Go'
WHERE "sharedWorkoutKind" = 'STANDALONE' AND "sharedCollectionName" IS NULL;

-- No half shares, now covering the collection name: it belongs only to
-- STANDALONE shares, as the program name belongs only to PROGRAM ones.
ALTER TABLE "Post" DROP CONSTRAINT "Post_workout_share_check";
ALTER TABLE "Post" ADD CONSTRAINT "Post_workout_share_check" CHECK (
  CASE "sharedWorkoutKind"
    WHEN 'PROGRAM' THEN "sharedProgramName" IS NOT NULL AND "sharedCollectionName" IS NULL AND "standaloneSessionId" IS NULL
    WHEN 'STANDALONE' THEN "sharedProgramName" IS NULL AND "workoutSessionId" IS NULL
    ELSE "sharedProgramName" IS NULL AND "sharedCollectionName" IS NULL AND "workoutSessionId" IS NULL AND "standaloneSessionId" IS NULL
  END
);
