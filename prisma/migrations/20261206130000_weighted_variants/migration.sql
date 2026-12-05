-- Weighted variants (data only, no schema change).
--
-- Program slots whose set notes prescribe added weight ("Weighted if able",
-- "weighted", "add weight if possible", …) pointed at Chin Up, Pull Up or
-- Dips or Bench Dips. Those are BODYWEIGHT, so the app hid the weight field
-- and the weight couldn't be logged. Each such slot now points at the
-- "Weighted …" exercise, which is EXTERNAL.
--
-- Mirrors prisma/seed.ts, where the same slots name the weighted exercise
-- (rule tested in prisma/exercise-catalog.test.ts).
--
-- History moves with the slot: completed sets hang off the slot's template
-- sets, so past sets for a moved slot now count toward the weighted
-- exercise. They were logged without a weight, so neither trend charts them.
-- Agreed on 2026-12-05.
--
-- Safe for production's current client: the new rows use an existing
-- LoadType, and clients key exercises by id. Every step is a no-op on re-run.

-- 1. Create the weighted exercises ------------------------------------------
-- The same details as prisma/exercise-catalog.ts (a test checks them).
-- Weighted Dips is also created by `catalog:create-missing`; whichever runs
-- first wins and the other skips it.
INSERT INTO "Exercise" ("id", "name", "slug", "description", "muscleFocus", "equipment", "movementPattern", "measuredBy", "loadType")
VALUES
  (gen_random_uuid()::text, 'Weighted Pull Up', 'weighted-pull-up',
   'A pull up with a plate hung from a dip belt, or a weight vest. Overhand grip slightly wider than your shoulders; pull until your chin clears the bar and lower to a full hang each rep.',
   ARRAY['LATS', 'UPPER_BACK', 'BICEPS']::"MuscleGroup"[], ARRAY['BODYWEIGHT', 'PULL_UP_BAR', 'WEIGHT_PLATE']::"Equipment"[],
   'VERTICAL_PULL'::"MovementPattern", 'REPS'::"MeasuredBy", 'EXTERNAL'::"LoadType"),
  (gen_random_uuid()::text, 'Weighted Chin Up', 'weighted-chin-up',
   'A chin up with a plate hung from a dip belt, or a weight vest. Underhand, shoulder-width grip; pull until your chin clears the bar and lower to a full hang each rep.',
   ARRAY['LATS', 'BICEPS']::"MuscleGroup"[], ARRAY['BODYWEIGHT', 'PULL_UP_BAR', 'WEIGHT_PLATE']::"Equipment"[],
   'VERTICAL_PULL'::"MovementPattern", 'REPS'::"MeasuredBy", 'EXTERNAL'::"LoadType"),
  (gen_random_uuid()::text, 'Weighted Dips', 'weighted-dips',
   'A parallel-bar dip with a plate hung from a dip belt, or a weight vest. Lower until your upper arms are about parallel to the floor, then press up.',
   ARRAY['TRICEPS', 'CHEST', 'SHOULDERS']::"MuscleGroup"[], ARRAY['BODYWEIGHT', 'DIP_STATION', 'WEIGHT_PLATE']::"Equipment"[],
   'VERTICAL_PUSH'::"MovementPattern", 'REPS'::"MeasuredBy", 'EXTERNAL'::"LoadType")
ON CONFLICT DO NOTHING;

-- Chin Up's description told users to add weight, which it can't log. The
-- catalog's new text, so `catalog:details` has nothing left to change.
UPDATE "Exercise" SET "description" = 'Hang from a bar with an underhand, shoulder-width grip and pull until your chin clears the bar. Lower to a full hang each rep.' WHERE "name" = 'Chin Up';

-- 2. Re-point the slots, and the swaps recorded against them ----------------
-- A swap stores the slot's exercise as its original; a swap on a moved slot
-- would otherwise name an exercise the slot no longer has.
WITH moved AS (
  UPDATE "ProgramExercise" pe
  SET "exerciseId" = w.id
  FROM (VALUES
    ('Chin Up', 'Weighted Chin Up'),
    ('Pull Up', 'Weighted Pull Up'),
    ('Dips or Bench Dips', 'Weighted Dips')
  ) AS v(base_name, weighted_name)
  JOIN "Exercise" b ON b.name = v.base_name
  JOIN "Exercise" w ON w.name = v.weighted_name
  WHERE pe."exerciseId" = b.id
    AND EXISTS (
      SELECT 1 FROM "ExerciseSet" s
      WHERE s."programExerciseId" = pe.id AND s."notes" ~* '\m(weighted|add weight)\M'
    )
  RETURNING pe.id, b.id AS old_id, w.id AS new_id
)
UPDATE "WorkoutExerciseSwap" sw
SET "originalExerciseId" = moved.new_id
FROM moved
WHERE sw."programExerciseId" = moved.id AND sw."originalExerciseId" = moved.old_id;
