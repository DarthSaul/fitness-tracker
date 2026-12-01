-- Catalog details for the workout builder: which muscles an exercise targets,
-- what equipment it uses, which movement it trains and how a set is counted.
-- Additive only (expand step): production's current client never selects
-- these columns. The values are written by the seed and by
-- scripts/catalog/apply-exercise-details.ts from prisma/exercise-catalog.ts,
-- not by this migration.

-- CreateEnum
CREATE TYPE "MuscleGroup" AS ENUM ('CHEST', 'SHOULDERS', 'TRICEPS', 'BICEPS', 'FOREARMS', 'LATS', 'UPPER_BACK', 'TRAPS', 'LOWER_BACK', 'ABS', 'OBLIQUES', 'GLUTES', 'QUADS', 'HAMSTRINGS', 'ADDUCTORS', 'CALVES');

-- CreateEnum
CREATE TYPE "Equipment" AS ENUM ('BARBELL', 'EZ_BAR', 'DUMBBELL', 'KETTLEBELL', 'CABLE', 'BAND', 'WEIGHT_PLATE', 'BODYWEIGHT', 'BENCH', 'PULL_UP_BAR', 'DIP_STATION', 'HYPEREXTENSION_BENCH', 'AB_WHEEL');

-- CreateEnum
CREATE TYPE "MovementPattern" AS ENUM ('SQUAT', 'HINGE', 'LUNGE', 'HORIZONTAL_PUSH', 'VERTICAL_PUSH', 'HORIZONTAL_PULL', 'VERTICAL_PULL', 'CARRY', 'CORE', 'ISOLATION');

-- CreateEnum
CREATE TYPE "MeasuredBy" AS ENUM ('REPS', 'TIME', 'DISTANCE');

-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN     "equipment" "Equipment"[] DEFAULT ARRAY[]::"Equipment"[],
ADD COLUMN     "measuredBy" "MeasuredBy" NOT NULL DEFAULT 'REPS',
ADD COLUMN     "movementPattern" "MovementPattern",
ADD COLUMN     "muscleFocus" "MuscleGroup"[] DEFAULT ARRAY[]::"MuscleGroup"[];
