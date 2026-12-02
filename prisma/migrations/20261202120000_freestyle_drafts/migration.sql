-- Freestyle workouts: a StandaloneWorkout built up during its one session.
-- Expand-only: every existing row gets isDraft = false, and the previous
-- deploy never reads or writes the column.

-- AlterTable
ALTER TABLE "StandaloneWorkout" ADD COLUMN "isDraft" BOOLEAN NOT NULL DEFAULT false;

-- A draft is always a user's own workout, never a curated one.
ALTER TABLE "StandaloneWorkout" ADD CONSTRAINT "StandaloneWorkout_draft_is_owned" CHECK (
  NOT "isDraft" OR "ownerId" IS NOT NULL
);

-- At most one open draft per user, i.e. one freestyle session in progress.
-- Finishing clears isDraft (kept) or sets archivedAt (discarded), and
-- abandoning deletes the draft, so an open draft is exactly an unfinished
-- freestyle session. Backstop for the 409 in
-- POST /api/standalone-workout-sessions/freestyle.
CREATE UNIQUE INDEX "StandaloneWorkout_ownerId_open_draft_key"
ON "StandaloneWorkout" ("ownerId") WHERE "isDraft" AND "archivedAt" IS NULL;
