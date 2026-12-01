-- Exercise naming cleanup (data only, no schema change).
--
-- 1. Merge the duplicate "Seated DB Shoulder Press" into "DB Seated Overhead
--    Press": every reference moves to the kept row, then the duplicate is
--    deleted. Hosted had 4 ProgramExercise references and nothing else on
--    2026-11-30; the other tables are handled anyway.
-- 2. Rename so the implement leads: "DB ...", "Barbell ..." and "KB ..."
--    always come first (rule enforced by prisma/exercise-catalog.test.ts),
--    plus two clarity fixes ("Alternating", "... Incline Press").
--
-- Slugs are write-once (exercise-media keys and deep links are filed under
-- them), so renamed rows keep their existing slug. A fresh local database
-- creates these rows from the seed under the new names instead.
--
-- Every step is a no-op when its rows don't exist (fresh databases, re-runs).
-- Production's current client is unaffected: it keys exercises by id, and
-- only the display names change.

-- 1. Merge ------------------------------------------------------------------
DO $$
DECLARE
  keep_id text;
  dup_id  text;
BEGIN
  SELECT id INTO keep_id FROM "Exercise" WHERE name = 'DB Seated Overhead Press';
  SELECT id INTO dup_id  FROM "Exercise" WHERE name = 'Seated DB Shoulder Press';

  IF dup_id IS NULL THEN
    RETURN;
  END IF;

  IF keep_id IS NULL THEN
    -- Only the duplicate exists: it simply becomes the kept name.
    UPDATE "Exercise" SET name = 'DB Seated Overhead Press' WHERE id = dup_id;
    RETURN;
  END IF;

  -- Media the kept row lacks carries over from the duplicate.
  UPDATE "Exercise" k
  SET "videoUrl"      = COALESCE(k."videoUrl", d."videoUrl"),
      "animationPath" = COALESCE(k."animationPath", d."animationPath"),
      "posterPath"    = COALESCE(k."posterPath", d."posterPath")
  FROM "Exercise" d
  WHERE k.id = keep_id AND d.id = dup_id;

  UPDATE "ProgramExercise"           SET "exerciseId" = keep_id WHERE "exerciseId" = dup_id;
  UPDATE "StandaloneWorkoutExercise" SET "exerciseId" = keep_id WHERE "exerciseId" = dup_id;
  UPDATE "CoreWorkoutExercise"       SET "exerciseId" = keep_id WHERE "exerciseId" = dup_id;

  -- Personal notes are unique per (user, exercise): a user with notes on both
  -- keeps one note holding both texts.
  UPDATE "UserExerciseNote" k
  SET notes = k.notes || E'\n\n' || d.notes
  FROM "UserExerciseNote" d
  WHERE k."exerciseId" = keep_id AND d."exerciseId" = dup_id AND k."userId" = d."userId";
  DELETE FROM "UserExerciseNote" d
  WHERE d."exerciseId" = dup_id
    AND EXISTS (SELECT 1 FROM "UserExerciseNote" k WHERE k."exerciseId" = keep_id AND k."userId" = d."userId");
  UPDATE "UserExerciseNote" SET "exerciseId" = keep_id WHERE "exerciseId" = dup_id;

  -- A swap between the two is now a swap of an exercise for itself: drop it.
  DELETE FROM "WorkoutExerciseSwap"
  WHERE ("originalExerciseId" = dup_id AND "replacementExerciseId" = keep_id)
     OR ("originalExerciseId" = keep_id AND "replacementExerciseId" = dup_id);
  UPDATE "WorkoutExerciseSwap" SET "originalExerciseId"    = keep_id WHERE "originalExerciseId"    = dup_id;
  UPDATE "WorkoutExerciseSwap" SET "replacementExerciseId" = keep_id WHERE "replacementExerciseId" = dup_id;

  DELETE FROM "Exercise" WHERE id = dup_id;
END $$;

-- 2. Renames ----------------------------------------------------------------
-- Skipped if the new name already exists, rather than failing on the unique
-- index.
UPDATE "Exercise" e
SET name = r.new_name
FROM (VALUES
  ('1-Arm DB Row',                        'DB 1-Arm Row'),
  ('Alt. DB Curls',                       'DB Alternating Curls'),
  ('Chest Supported 2-Arm DB Rows',       'DB Chest Supported 2-Arm Rows'),
  ('Low Angle DB Incline',                'DB Low Angle Incline Press'),
  ('Rear Foot Elevated DB Split Squat',   'DB Rear Foot Elevated Split Squat'),
  ('Reverse Grip DB Curls',               'DB Reverse Grip Curls'),
  ('Reverse Grip Barbell Bent Over Rows', 'Barbell Reverse Grip Bent Over Rows'),
  ('Wide Grip Barbell Curls',             'Barbell Wide Grip Curls'),
  ('Double KB Waiter Carry',                        'KB Double Waiter Carry'),
  ('Front Foot Elevated Single Arm KB Split Squat', 'KB Front Foot Elevated Single Arm Split Squat'),
  ('Single Arm KB Overhead Press',                  'KB Single Arm Overhead Press'),
  ('Single Arm KB Suitcase Carry',                  'KB Single Arm Suitcase Carry'),
  ('Single Arm KB Waiter Carry',                    'KB Single Arm Waiter Carry')
) AS r(old_name, new_name)
WHERE e.name = r.old_name
  AND NOT EXISTS (SELECT 1 FROM "Exercise" x WHERE x.name = r.new_name);
