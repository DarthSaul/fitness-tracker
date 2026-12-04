-- Private workout ratings (docs/API_CONTRACT_WORKOUT_RATINGS.md): a like or
-- dislike, with an optional comment, on one completed session of either kind.
--
-- Additive only: a new enum and a new table that nothing in production's
-- current client reads or writes, so it is safe to apply before the deploy.

-- CreateEnum
CREATE TYPE "WorkoutRatingValue" AS ENUM ('LIKED', 'DISLIKED');

-- CreateTable
CREATE TABLE "WorkoutRating" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workoutSessionId" TEXT,
    "standaloneSessionId" TEXT,
    "value" "WorkoutRatingValue" NOT NULL,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkoutRating_pkey" PRIMARY KEY ("id")
);

-- One rating per session: re-rating replaces it (the API upserts on these).
-- CreateIndex
CREATE UNIQUE INDEX "WorkoutRating_workoutSessionId_key" ON "WorkoutRating"("workoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkoutRating_standaloneSessionId_key" ON "WorkoutRating"("standaloneSessionId");

-- A user's ratings, newest first (listRatedSessionsForUser).
-- CreateIndex
CREATE INDEX "WorkoutRating_userId_createdAt_idx" ON "WorkoutRating"("userId", "createdAt" DESC);

-- Deleting the account or the session deletes the rating.
-- AddForeignKey
ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_workoutSessionId_fkey" FOREIGN KEY ("workoutSessionId") REFERENCES "WorkoutSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_standaloneSessionId_fkey" FOREIGN KEY ("standaloneSessionId") REFERENCES "StandaloneWorkoutSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A rating is on exactly one session, of one kind (as Post and Notification
-- reference one of the two session kinds).
ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_one_session_check"
  CHECK (num_nonnulls("workoutSessionId", "standaloneSessionId") = 1);

-- The API's WORKOUT_RATING_COMMENT_MAX (500, the same as session notes),
-- counted in characters like the API's code-point count. A blank comment is
-- stored as NULL, never as whitespace.
ALTER TABLE "WorkoutRating" ADD CONSTRAINT "WorkoutRating_comment_length_check"
  CHECK ("comment" IS NULL OR (char_length("comment") <= 500 AND btrim("comment") <> ''));

-- Same as every other table: the app connects as the owning role and
-- bypasses RLS; this blocks Supabase PostgREST access.
ALTER TABLE "WorkoutRating" ENABLE ROW LEVEL SECURITY;
