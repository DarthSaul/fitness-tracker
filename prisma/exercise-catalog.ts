/**
 * Descriptive details for every exercise in the catalog, keyed by canonical
 * exercise name (the same names the seed writes).
 *
 * - `muscleFocus` is the primary muscles worked, most-targeted first.
 * - `equipment` is every implement the exercise names or needs. Where the
 *   name offers a choice ("Cable or Band Pushdowns") every option is listed,
 *   so a `has` filter on either one finds it.
 * - `movementPattern` is the one movement trained; ISOLATION is single-joint
 *   work (curls, raises, pushdowns, shrugs).
 * - `measuredBy` is how a set is counted: REPS, TIME (plank, wall sit) or
 *   DISTANCE (carries).
 * - `loadType` is not stored here: `loadTypeFor` derives it from `equipment`
 *   (BAND when a band is the only resistance, BODYWEIGHT when nothing adds a
 *   load) and `exerciseDetails` adds it.
 *
 * Written by the seed on create and on every re-run, and to an existing
 * database by `scripts/catalog/apply-exercise-details.ts`. A new exercise in
 * the seed needs an entry here: `exercise-catalog.test.ts` fails without one.
 */
import { Equipment as E, LoadType, MeasuredBy as U, MovementPattern as P, MuscleGroup as M } from '@prisma/client'
import { slugify } from '../shared/utils/slug'

export interface ExerciseDetails {
  description: string
  muscleFocus: M[]
  equipment: E[]
  movementPattern: P
  measuredBy: U
}

export const EXERCISE_DETAILS: Record<string, ExerciseDetails> = {
  // ── Chest ────────────────────────────────────────────────────────────────
  'Bench Press': {
    description: 'Lie on a flat bench and lower a barbell to your mid-chest, then press it back up to locked arms. Keep your shoulder blades pinned and feet planted.',
    muscleFocus: [M.CHEST, M.TRICEPS, M.SHOULDERS],
    equipment: [E.BARBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Barbell Incline Press': {
    description: 'Press a barbell from your upper chest on an incline bench set around 30–45°. The incline shifts the work toward the upper chest and front delts.',
    muscleFocus: [M.CHEST, M.SHOULDERS, M.TRICEPS],
    equipment: [E.BARBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Flat Bench Press': {
    description: 'Press two dumbbells from chest level to locked arms on a flat bench. Dumbbells allow a deeper stretch and let each side work independently.',
    muscleFocus: [M.CHEST, M.TRICEPS, M.SHOULDERS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Incline Press': {
    description: 'Press two dumbbells from your upper chest on an incline bench set around 30–45°, bringing them together over your shoulders at the top.',
    muscleFocus: [M.CHEST, M.SHOULDERS, M.TRICEPS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Low Angle Incline Press': {
    description: 'A dumbbell incline press on a bench set low, about 15–20°. Hits the upper chest with less front-delt involvement than a steeper incline.',
    muscleFocus: [M.CHEST, M.SHOULDERS, M.TRICEPS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Weighted Pushups': {
    description: 'A standard pushup with a plate on your upper back or a weight vest. Keep a rigid plank from head to heels and touch your chest to the floor.',
    muscleFocus: [M.CHEST, M.TRICEPS, M.SHOULDERS],
    equipment: [E.BODYWEIGHT, E.WEIGHT_PLATE],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Pullover': {
    description: 'Lie across or along a bench holding one dumbbell over your chest with both hands, lower it behind your head with slightly bent elbows, then pull it back over.',
    muscleFocus: [M.LATS, M.CHEST],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },

  'Pushups': {
    description: 'From a high plank with your hands just wider than your shoulders, lower your chest to the floor and press back up. Keep a rigid line from head to heels.',
    muscleFocus: [M.CHEST, M.TRICEPS, M.SHOULDERS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Incline Pushups': {
    description: 'A pushup with your hands raised on a bench or box. The incline takes some of your bodyweight off, making it a good regression or high-rep finisher.',
    muscleFocus: [M.CHEST, M.TRICEPS, M.SHOULDERS],
    equipment: [E.BODYWEIGHT, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Decline Pushups': {
    description: 'A pushup with your feet raised on a bench or box. Raising the feet puts more of your bodyweight on your hands and shifts the work toward the upper chest and front delts.',
    muscleFocus: [M.CHEST, M.SHOULDERS, M.TRICEPS],
    equipment: [E.BODYWEIGHT, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },

  // ── Shoulders ────────────────────────────────────────────────────────────
  'Barbell Standing Overhead Press': {
    description: 'Stand and press a barbell from the front of your shoulders to overhead, moving your head back to clear the bar, then through once it passes. Squeeze the glutes to keep the lower back neutral.',
    muscleFocus: [M.SHOULDERS, M.TRICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Seated Overhead Press': {
    description: 'Sit on an upright bench and press two dumbbells from shoulder height to overhead, keeping your back against the pad.',
    muscleFocus: [M.SHOULDERS, M.TRICEPS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Arnold Press': {
    description: 'Start with dumbbells at your chin, palms facing you, and rotate your palms forward as you press overhead. Reverse the rotation on the way down.',
    muscleFocus: [M.SHOULDERS, M.TRICEPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'KB Single Arm Overhead Press': {
    description: 'Press one kettlebell from the rack position to overhead. Brace your core and don\'t lean away from the working side.',
    muscleFocus: [M.SHOULDERS, M.TRICEPS, M.OBLIQUES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'DB Laterals': {
    description: 'Raise two dumbbells out to your sides until your arms are about parallel to the floor, leading with the elbows. Lower under control without swinging.',
    muscleFocus: [M.SHOULDERS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Front Raises': {
    description: 'Raise dumbbells straight in front of you to shoulder height with a slight bend in the elbows, then lower slowly.',
    muscleFocus: [M.SHOULDERS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Barbell Front Raises': {
    description: 'Hold a barbell with an overhand grip at your thighs and raise it in front of you to shoulder height with nearly straight arms, then lower slowly.',
    muscleFocus: [M.SHOULDERS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Rear Laterals': {
    description: 'Hinge forward with a flat back and raise dumbbells out to your sides, squeezing the rear delts. Keep the weight light and the motion strict.',
    muscleFocus: [M.SHOULDERS, M.UPPER_BACK],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Barbell Upright Rows': {
    description: 'Pull a barbell up the front of your body to lower-chest height, elbows leading and above your hands. Use a grip at least shoulder width to spare the shoulders.',
    muscleFocus: [M.SHOULDERS, M.TRAPS],
    equipment: [E.BARBELL],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'DB Upright Rows': {
    description: 'Pull two dumbbells up the front of your body to lower-chest height, elbows leading and above your hands.',
    muscleFocus: [M.SHOULDERS, M.TRAPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Band Pull Aparts': {
    description: 'Hold a band at shoulder height with straight arms and pull it apart until it touches your chest, squeezing your shoulder blades together.',
    muscleFocus: [M.SHOULDERS, M.UPPER_BACK],
    equipment: [E.BAND],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'Cable or Band Face Pulls': {
    description: 'Pull a rope attachment or band toward your face, splitting your hands and finishing with your elbows high and fists by your ears.',
    muscleFocus: [M.SHOULDERS, M.UPPER_BACK],
    equipment: [E.CABLE, E.BAND],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },

  'Pike Pushups': {
    description: 'From a downward-dog position with your hips high, bend your elbows to lower the top of your head toward the floor between your hands, then press back up.',
    muscleFocus: [M.SHOULDERS, M.TRICEPS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },

  // ── Back ─────────────────────────────────────────────────────────────────
  'Pull Up': {
    description: 'Hang from a bar with an overhand grip slightly wider than your shoulders and pull until your chin clears the bar. Lower to a full hang each rep.',
    muscleFocus: [M.LATS, M.UPPER_BACK, M.BICEPS],
    equipment: [E.BODYWEIGHT, E.PULL_UP_BAR],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Neutral Grip Pull Up': {
    description: 'A pull up with palms facing each other on parallel handles. Easier on the shoulders and brings in more biceps than an overhand grip.',
    muscleFocus: [M.LATS, M.BICEPS, M.UPPER_BACK],
    equipment: [E.BODYWEIGHT, E.PULL_UP_BAR],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Weighted Pull Up': {
    description: 'A pull up with a plate hung from a dip belt, or a weight vest. Overhand grip slightly wider than your shoulders; pull until your chin clears the bar and lower to a full hang each rep.',
    muscleFocus: [M.LATS, M.UPPER_BACK, M.BICEPS],
    equipment: [E.BODYWEIGHT, E.PULL_UP_BAR, E.WEIGHT_PLATE],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Chin Up': {
    description: 'Hang from a bar with an underhand, shoulder-width grip and pull until your chin clears the bar. Lower to a full hang each rep.',
    muscleFocus: [M.LATS, M.BICEPS],
    equipment: [E.BODYWEIGHT, E.PULL_UP_BAR],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Weighted Chin Up': {
    description: 'A chin up with a plate hung from a dip belt, or a weight vest. Underhand, shoulder-width grip; pull until your chin clears the bar and lower to a full hang each rep.',
    muscleFocus: [M.LATS, M.BICEPS],
    equipment: [E.BODYWEIGHT, E.PULL_UP_BAR, E.WEIGHT_PLATE],
    movementPattern: P.VERTICAL_PULL,
    measuredBy: U.REPS,
  },
  'Bodyweight Inverted Rows': {
    description: 'Hang under a bar set at about waist height with your body straight and heels on the floor, then pull your chest to the bar.',
    muscleFocus: [M.UPPER_BACK, M.LATS, M.BICEPS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'Barbell Bent Over Rows': {
    description: 'Hinge forward to roughly 45° with a flat back and row a barbell into your lower ribs with an overhand grip.',
    muscleFocus: [M.LATS, M.UPPER_BACK],
    equipment: [E.BARBELL],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'Barbell Reverse Grip Bent Over Rows': {
    description: 'A bent over barbell row with an underhand grip. Pull to your lower stomach. The grip brings the elbows in and recruits more lats and biceps.',
    muscleFocus: [M.LATS, M.UPPER_BACK, M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'DB 1-Arm Row': {
    description: 'Brace one hand and knee on a bench and row a dumbbell to your hip, pulling with the elbow and keeping your torso still.',
    muscleFocus: [M.LATS, M.UPPER_BACK],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'DB Chest Supported 2-Arm Rows': {
    description: 'Lie face down on an incline bench and row two dumbbells up beside your ribs. The bench removes momentum and takes load off your lower back.',
    muscleFocus: [M.UPPER_BACK, M.LATS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'KB Single Arm Row': {
    description: 'Hinge forward, bracing your free hand on a bench or your knee, and row one kettlebell to your hip.',
    muscleFocus: [M.LATS, M.UPPER_BACK],
    equipment: [E.KETTLEBELL],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'KB Gorilla Rows': {
    description: 'Stand in a wide hinge over two kettlebells and row them one at a time, pressing the idle bell into the floor to brace.',
    muscleFocus: [M.LATS, M.UPPER_BACK],
    equipment: [E.KETTLEBELL],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'KB Renegade Rows': {
    description: 'From a high plank with each hand on a kettlebell and your feet wide, row one bell to your hip while pressing the other into the floor, then alternate. Keep your hips square to the floor.',
    muscleFocus: [M.LATS, M.UPPER_BACK, M.ABS],
    equipment: [E.KETTLEBELL],
    movementPattern: P.HORIZONTAL_PULL,
    measuredBy: U.REPS,
  },
  'Barbell Shrugs': {
    description: 'Hold a barbell at arm\'s length and shrug your shoulders straight up toward your ears, pausing at the top. Don\'t roll the shoulders.',
    muscleFocus: [M.TRAPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Shrugs': {
    description: 'Hold dumbbells at your sides and shrug your shoulders straight up toward your ears, pausing at the top.',
    muscleFocus: [M.TRAPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Weighted Hyperextensions': {
    description: 'On a back extension bench, hold a plate to your chest and lower your torso by hinging at the hips, then raise it until your body is in a straight line.',
    muscleFocus: [M.LOWER_BACK, M.GLUTES, M.HAMSTRINGS],
    equipment: [E.HYPEREXTENSION_BENCH, E.WEIGHT_PLATE],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },

  // ── Biceps & forearms ────────────────────────────────────────────────────
  'Barbell Curls': {
    description: 'Curl a barbell from your thighs to your shoulders with an underhand, shoulder-width grip, keeping your elbows pinned at your sides.',
    muscleFocus: [M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Straight Bar Curls': {
    description: 'Curl a straight barbell from your thighs to your shoulders with an underhand grip, keeping your elbows at your sides. The straight bar fully supinates the wrists.',
    muscleFocus: [M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Barbell Wide Grip Curls': {
    description: 'A barbell curl with hands wider than your shoulders, which biases the short (inner) head of the biceps.',
    muscleFocus: [M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Barbell 21s': {
    description: 'One set of 21 barbell curl reps: 7 from the bottom to halfway, 7 from halfway to the top, then 7 full reps.',
    muscleFocus: [M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Barbell Reverse Curls': {
    description: 'Curl a barbell with an overhand grip, keeping your wrists straight. Works the forearms and the brachialis under the biceps.',
    muscleFocus: [M.FOREARMS, M.BICEPS],
    equipment: [E.BARBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Alternating Curls': {
    description: 'Curl one dumbbell at a time, turning your palm up as it rises, and lower it fully before switching arms.',
    muscleFocus: [M.BICEPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Concentration Curls': {
    description: 'Sit with your elbow braced against your inner thigh and curl one dumbbell toward your shoulder. Bracing the arm removes any swing.',
    muscleFocus: [M.BICEPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Hammer Curls': {
    description: 'Curl dumbbells with your palms facing each other throughout. Works the brachialis and forearms along with the biceps.',
    muscleFocus: [M.BICEPS, M.FOREARMS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Reverse Grip Curls': {
    description: 'Curl dumbbells with an overhand (palms down) grip, keeping the wrists straight.',
    muscleFocus: [M.FOREARMS, M.BICEPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Zottman Curls': {
    description: 'Curl dumbbells palms up, rotate to palms down at the top, and lower slowly with the overhand grip. Each rep trains both the biceps and the forearms.',
    muscleFocus: [M.BICEPS, M.FOREARMS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Curl to Overhead Press': {
    description: 'Curl two dumbbells to your shoulders, then press them overhead. Lower to your shoulders, then back to your sides.',
    muscleFocus: [M.BICEPS, M.SHOULDERS],
    equipment: [E.DUMBBELL],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'KB Goblet Curls': {
    description: 'Hold one kettlebell by the horns at arm\'s length, curl it to your chest with your elbows pinned to your sides, then lower it under control.',
    muscleFocus: [M.BICEPS, M.FOREARMS],
    equipment: [E.KETTLEBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },

  // ── Triceps ──────────────────────────────────────────────────────────────
  'Close Grip Bench': {
    description: 'A barbell bench press with hands about shoulder width apart and elbows tucked, which moves the work onto the triceps.',
    muscleFocus: [M.TRICEPS, M.CHEST],
    equipment: [E.BARBELL, E.BENCH],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Close Grip Pushups': {
    description: 'A pushup with your hands under your shoulders or closer and elbows tucked to your sides, to bias the triceps.',
    muscleFocus: [M.TRICEPS, M.CHEST],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Close Grip Weighted Pushups': {
    description: 'A close grip pushup with a plate on your upper back or a weight vest. Keep your elbows tucked and your body rigid.',
    muscleFocus: [M.TRICEPS, M.CHEST],
    equipment: [E.BODYWEIGHT, E.WEIGHT_PLATE],
    movementPattern: P.HORIZONTAL_PUSH,
    measuredBy: U.REPS,
  },
  'Dips or Bench Dips': {
    description: 'Lower yourself between parallel bars until your upper arms are about parallel to the floor, then press up. Or, with your hands on a bench behind you, dip with your feet on the floor.',
    muscleFocus: [M.TRICEPS, M.CHEST, M.SHOULDERS],
    equipment: [E.BODYWEIGHT, E.DIP_STATION, E.BENCH],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'Weighted Dips': {
    description: 'A parallel-bar dip with a plate hung from a dip belt, or a weight vest. Lower until your upper arms are about parallel to the floor, then press up.',
    muscleFocus: [M.TRICEPS, M.CHEST, M.SHOULDERS],
    equipment: [E.BODYWEIGHT, E.DIP_STATION, E.WEIGHT_PLATE],
    movementPattern: P.VERTICAL_PUSH,
    measuredBy: U.REPS,
  },
  'Cable or Band Pushdowns': {
    description: 'Push a cable attachment or band down from chest height until your arms are straight, keeping your elbows pinned at your sides.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.CABLE, E.BAND],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Cable or Band Overhead Triceps Extensions': {
    description: 'Face away from the anchor with your hands behind your head, and extend your arms overhead against the cable or band. Trains the long head of the triceps in a stretched position.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.CABLE, E.BAND],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Skullcrushers': {
    description: 'Lie on a bench with dumbbells over your shoulders and bend only at the elbows to lower them beside your head, then extend back up.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'EZ Bar or Straight Bar Skullcrushers': {
    description: 'Lie on a bench with a bar over your shoulders and bend only at the elbows to lower it toward your forehead, then extend back up. The EZ bar is easier on the wrists.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.EZ_BAR, E.BARBELL, E.BENCH],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Triceps Kickbacks': {
    description: 'Hinge forward with your upper arm parallel to the floor and extend the dumbbell back until your arm is straight. Keep the upper arm still.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.DUMBBELL],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'DB Triceps Tate Press': {
    description: 'Lie on a bench with dumbbells over your chest, palms facing your feet. Bend your elbows out to the sides to touch the dumbbells to your chest, then extend.',
    muscleFocus: [M.TRICEPS],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },

  // ── Squats & lunges ──────────────────────────────────────────────────────
  'Back Squat': {
    description: 'With a barbell across your upper back, sit down and back to at least parallel, then stand up. Keep your chest up and your knees tracking over your toes.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BARBELL],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'Front Squat': {
    description: 'Squat with a barbell racked across the front of your shoulders and elbows high. The upright torso puts more load on the quads and upper back.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BARBELL],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'DB Goblet Squats': {
    description: 'Hold one dumbbell vertically against your chest and squat between your knees, keeping your torso upright.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.DUMBBELL],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'KB Goblet Squats': {
    description: 'Hold a kettlebell by the horns against your chest and squat between your knees, keeping your torso upright.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'Bodyweight Wall Sits': {
    description: 'Lean your back against a wall with your thighs parallel to the floor and knees over your ankles, and hold.',
    muscleFocus: [M.QUADS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.SQUAT,
    measuredBy: U.TIME,
  },
  'Barbell Rear Foot Elevated Split Squat': {
    description: 'With a barbell on your back and your rear foot on a bench behind you, lower your back knee toward the floor, then drive up through the front foot.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BARBELL, E.BENCH],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'DB Rear Foot Elevated Split Squat': {
    description: 'Holding dumbbells at your sides with your rear foot on a bench behind you, lower your back knee toward the floor, then drive up through the front foot.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.DUMBBELL, E.BENCH],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'KB Rear Foot Elevated Split Squat': {
    description: 'Holding kettlebells with your rear foot on a bench behind you, lower your back knee toward the floor, then drive up through the front foot.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.KETTLEBELL, E.BENCH],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'KB Front Foot Elevated Single Arm Split Squat': {
    description: 'A split squat with your front foot raised a few inches on a plate or step, holding one kettlebell. The raised front foot lets the back knee drop lower, for a bigger range of motion.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Barbell Reverse Lunge': {
    description: 'With a barbell on your back, step one foot back and lower until your back knee nearly touches the floor, then return to standing.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BARBELL],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'DB Reverse Lunge': {
    description: 'Holding dumbbells at your sides, step one foot back and lower until your back knee nearly touches the floor, then return to standing.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.DUMBBELL],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'KB Reverse Lunges': {
    description: 'Holding kettlebells at your sides or in the rack, step one foot back and lower until your back knee nearly touches the floor, then return to standing.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'DB Walking Lunges': {
    description: 'Holding dumbbells at your sides, lunge forward and bring your back foot through into the next step, alternating legs as you travel.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.DUMBBELL],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Bodyweight Walking Lunges': {
    description: 'Lunge forward and bring your back foot through into the next step, alternating legs as you travel. Keep your torso upright.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },

  'Bodyweight Squats': {
    description: 'Stand with your feet about shoulder-width apart and sit your hips down and back until your thighs are at least parallel, then stand back up. Keep your chest up and heels down.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'Jump Squats': {
    description: 'Squat to parallel, then drive up explosively and leave the floor. Land softly on the balls of your feet and sink straight into the next rep.',
    muscleFocus: [M.QUADS, M.GLUTES, M.CALVES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },
  'Reverse Lunges': {
    description: 'Step one foot back and lower until both knees are bent about 90°, then push through the front heel to return. Alternate legs or finish one side first.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Lateral Lunges': {
    description: 'Step wide to one side and sit your hips back over that foot, keeping the other leg straight, then push back to the start. Keep both feet flat.',
    muscleFocus: [M.ADDUCTORS, M.GLUTES, M.QUADS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Rear Foot Elevated Split Squat': {
    description: 'With your back foot resting on a bench behind you, lower until your front thigh is about parallel, then drive back up through the front heel.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BODYWEIGHT, E.BENCH],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Step-Ups': {
    description: 'Place one foot on a bench or box and drive through that heel to stand up on it, then lower under control. Avoid pushing off the back foot.',
    muscleFocus: [M.QUADS, M.GLUTES],
    equipment: [E.BODYWEIGHT, E.BENCH],
    movementPattern: P.LUNGE,
    measuredBy: U.REPS,
  },
  'Calf Raises': {
    description: 'Stand on the balls of your feet, ideally on a step so your heels can drop below it, and rise as high as you can. Pause at the top and lower slowly.',
    muscleFocus: [M.CALVES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.ISOLATION,
    measuredBy: U.REPS,
  },
  'Burpees': {
    description: 'Squat down and place your hands on the floor, jump your feet back to a plank, lower your chest to the floor, then jump your feet back in and leap up with your arms overhead.',
    muscleFocus: [M.QUADS, M.CHEST, M.GLUTES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.SQUAT,
    measuredBy: U.REPS,
  },

  // ── Hinges ───────────────────────────────────────────────────────────────
  'Deadlift': {
    description: 'Pull a barbell from the floor to standing by driving through your legs and extending your hips, with a flat back and the bar close to your shins.',
    muscleFocus: [M.HAMSTRINGS, M.GLUTES, M.LOWER_BACK],
    equipment: [E.BARBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Sumo Deadlift': {
    description: 'A deadlift from a wide stance with toes turned out and hands inside your knees. The upright torso shifts work toward the glutes, quads and inner thighs.',
    muscleFocus: [M.GLUTES, M.QUADS, M.ADDUCTORS, M.HAMSTRINGS],
    equipment: [E.BARBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Snatch Grip Deadlift': {
    description: 'A deadlift with a very wide, snatch-width grip. Starting deeper adds range for the legs and hard work for the upper back.',
    muscleFocus: [M.GLUTES, M.HAMSTRINGS, M.UPPER_BACK],
    equipment: [E.BARBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Barbell RDLs': {
    description: 'From standing, push your hips back and lower the barbell down your thighs with soft knees and a flat back until you feel a hamstring stretch, then stand up.',
    muscleFocus: [M.HAMSTRINGS, M.GLUTES],
    equipment: [E.BARBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'DB RDLs': {
    description: 'Holding dumbbells in front of your thighs, push your hips back and lower them with soft knees and a flat back until you feel a hamstring stretch, then stand up.',
    muscleFocus: [M.HAMSTRINGS, M.GLUTES],
    equipment: [E.DUMBBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'KB Single Leg RDL': {
    description: 'Balance on one leg holding a kettlebell, hinge forward as your free leg extends behind you, then return to standing. Keep your hips square.',
    muscleFocus: [M.HAMSTRINGS, M.GLUTES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Barbell Goodmornings': {
    description: 'With a barbell on your upper back, push your hips back and lower your torso toward parallel with soft knees and a flat back, then stand up.',
    muscleFocus: [M.HAMSTRINGS, M.GLUTES, M.LOWER_BACK],
    equipment: [E.BARBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'KB Swings': {
    description: 'Hike a kettlebell between your legs, then snap your hips forward to swing it to chest height. The power comes from the hips, not the arms.',
    muscleFocus: [M.GLUTES, M.HAMSTRINGS],
    equipment: [E.KETTLEBELL],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },

  'Glute Bridge': {
    description: 'Lie on your back with your knees bent and feet flat, and drive your hips up until your body forms a straight line from shoulders to knees. Squeeze your glutes at the top.',
    muscleFocus: [M.GLUTES, M.HAMSTRINGS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Single Leg Glute Bridge': {
    description: 'A glute bridge driven through one foot, with the other leg extended or held to your chest. Keep your hips level as you rise.',
    muscleFocus: [M.GLUTES, M.HAMSTRINGS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },
  'Hyperextensions': {
    description: 'On a hyperextension bench, hinge at the hips to lower your torso, then raise it until your body is in a straight line. Cross your arms or put your hands behind your head.',
    muscleFocus: [M.LOWER_BACK, M.GLUTES, M.HAMSTRINGS],
    equipment: [E.HYPEREXTENSION_BENCH],
    movementPattern: P.HINGE,
    measuredBy: U.REPS,
  },

  // ── Carries ──────────────────────────────────────────────────────────────
  'DB Farmers Walk': {
    description: 'Walk with a heavy dumbbell in each hand at your sides. Stand tall, keep your shoulders back and take short, controlled steps.',
    muscleFocus: [M.FOREARMS, M.TRAPS, M.ABS],
    equipment: [E.DUMBBELL],
    movementPattern: P.CARRY,
    measuredBy: U.DISTANCE,
  },
  'KB Single Arm Suitcase Carry': {
    description: 'Walk holding one kettlebell at your side like a suitcase. Resist leaning toward the weight, so your core works to keep you upright.',
    muscleFocus: [M.OBLIQUES, M.FOREARMS],
    equipment: [E.KETTLEBELL],
    movementPattern: P.CARRY,
    measuredBy: U.DISTANCE,
  },
  'KB Single Arm Waiter Carry': {
    description: 'Walk holding one kettlebell overhead with a locked arm, bicep by your ear. Keep your ribs down and don\'t lean.',
    muscleFocus: [M.SHOULDERS, M.OBLIQUES],
    equipment: [E.KETTLEBELL],
    movementPattern: P.CARRY,
    measuredBy: U.DISTANCE,
  },
  'KB Double Waiter Carry': {
    description: 'Walk holding a kettlebell overhead in each hand with locked arms. Keep your ribs down so your lower back doesn\'t arch.',
    muscleFocus: [M.SHOULDERS, M.ABS],
    equipment: [E.KETTLEBELL],
    movementPattern: P.CARRY,
    measuredBy: U.DISTANCE,
  },

  // ── Core ─────────────────────────────────────────────────────────────────
  'Plank': {
    description: 'Hold a straight line from head to heels on your forearms and toes, squeezing your glutes and bracing your abs.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Hanging Leg Raise': {
    description: 'Hang from a bar and raise your legs, curling your pelvis up at the top, then lower without swinging.',
    muscleFocus: [M.ABS],
    equipment: [E.PULL_UP_BAR],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Cable Crunch': {
    description: 'Kneel facing a high cable holding a rope beside your head, and crunch your ribs toward your hips. Bend at the spine, not the hips.',
    muscleFocus: [M.ABS],
    equipment: [E.CABLE],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Russian Twist': {
    description: 'Sit with your torso leaned back and feet raised or planted, and rotate side to side, touching the floor beside each hip. Hold a weight to make it harder.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Ab Wheel Rollout': {
    description: 'Kneel holding an ab wheel and roll it forward as far as you can without letting your lower back sag, then pull back with your abs.',
    muscleFocus: [M.ABS],
    equipment: [E.AB_WHEEL],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Dead Bug': {
    description: 'Lie on your back with your arms up and knees over your hips. Extend the opposite arm and leg toward the floor while pressing your lower back flat, then switch sides.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Bicycle Crunch': {
    description: 'Lie on your back and bring each elbow toward the opposite knee in turn, extending the other leg, in a pedalling motion.',
    muscleFocus: [M.ABS, M.OBLIQUES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Mountain Climber': {
    description: 'From a high plank, drive your knees toward your chest one at a time, at pace, keeping your hips level.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Bodyweight Reverse Crunch': {
    description: 'Lie on your back with your knees bent over your hips and curl your pelvis off the floor, drawing your knees toward your chest. Lower slowly without swinging your legs.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Bodyweight Sit-Up': {
    description: 'Lie on your back with your knees bent and feet flat, and curl your torso all the way up until your chest is over your thighs, then lower under control.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Bodyweight V-Up': {
    description: 'Lie flat with your arms overhead, then raise your straight legs and torso together, reaching your hands toward your feet and balancing on your hips. Lower both back down under control.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Side Plank': {
    description: 'Lie on one side and lift your hips so your body forms a straight line from head to feet, resting on your forearm and the side of your bottom foot. Switch sides halfway.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Hollow Body Hold': {
    description: 'Lie on your back, press your lower back into the floor and lift your shoulders and straight legs a few inches off it, arms reaching overhead. Hold the banana shape.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Bird Dog': {
    description: 'On hands and knees, extend the opposite arm and leg until they are level with your back, pause, then return and switch sides. Keep your hips square.',
    muscleFocus: [M.ABS, M.LOWER_BACK],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Flutter Kicks': {
    description: 'Lie on your back with your lower back pressed down and legs straight a few inches off the floor, and kick them up and down in small, quick alternating strokes.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Hanging Knee Raise': {
    description: 'Hang from a bar and draw your knees up toward your chest, curling your pelvis at the top, then lower without swinging. An easier step toward the hanging leg raise.',
    muscleFocus: [M.ABS],
    equipment: [E.PULL_UP_BAR],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Plank Shoulder Taps': {
    description: 'From a high plank with your feet wide, tap each hand to the opposite shoulder in turn, keeping your hips from rocking side to side.',
    muscleFocus: [M.ABS, M.OBLIQUES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Crunches': {
    description: 'Lie on your back with your knees bent and curl your shoulders off the floor, bringing your ribs toward your hips. Lower slowly without pulling on your neck.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Weighted Crunches': {
    description: 'A crunch holding a weight plate or dumbbell on your chest. Curl your ribs toward your hips and lower under control.',
    muscleFocus: [M.ABS],
    equipment: [E.WEIGHT_PLATE, E.DUMBBELL],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Weighted Plank': {
    description: 'A forearm plank with a weight plate on your upper back, placed by a partner. Hold a straight line from head to heels and keep your abs braced.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT, E.WEIGHT_PLATE],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Lying Leg Raise': {
    description: 'Lie on your back with your legs straight and raise them to vertical, then lower them slowly without letting your lower back arch off the floor.',
    muscleFocus: [M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Superman Hold': {
    description: 'Lie face down and lift your arms, chest and legs off the floor at the same time, squeezing your glutes and upper back. Hold without craning your neck.',
    muscleFocus: [M.LOWER_BACK, M.GLUTES],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
  'Windshield Wipers': {
    description: 'Lie on your back with your legs raised to vertical and arms out wide, and lower your legs to one side and then the other under control, keeping your shoulders down.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Cable or Band Pallof Press': {
    description: 'Stand side-on to a cable or anchored band at chest height and press the handle straight out from your chest, resisting the pull to rotate. Hold briefly, then return.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.CABLE, E.BAND],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Cable or Band Woodchop': {
    description: 'Stand side-on to a cable or anchored band and pull the handle diagonally across your body, rotating through your torso and pivoting your back foot.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.CABLE, E.BAND],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Heel Taps': {
    description: 'Lie on your back with your knees bent and shoulders slightly lifted, and reach side to side to tap each heel with the hand on that side.',
    muscleFocus: [M.OBLIQUES, M.ABS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.REPS,
  },
  'Bear Plank Hold': {
    description: 'On hands and knees, lift your knees an inch off the floor and hold, with your back flat and your hips level.',
    muscleFocus: [M.ABS, M.SHOULDERS],
    equipment: [E.BODYWEIGHT],
    movementPattern: P.CORE,
    measuredBy: U.TIME,
  },
}

/**
 * The core exercise catalog for the workout core-circuit feature
 * (`isCore = true`). Canonical: every seed run converges the flag to exactly
 * these names, unflagging (or deleting, if unreferenced) any other core row.
 * Core exercises appear only in `GET /api/exercises/core`;
 * `GET /api/exercises` excludes them.
 */
export const CORE_EXERCISES: readonly string[] = [
  'Plank',
  'Hanging Leg Raise',
  'Cable Crunch',
  'Russian Twist',
  'Ab Wheel Rollout',
  'Dead Bug',
  'Bicycle Crunch',
  'Mountain Climber',
  'Bodyweight Reverse Crunch',
  'Bodyweight Sit-Up',
  'Bodyweight V-Up',
  'Side Plank',
  'Hollow Body Hold',
  'Bird Dog',
  'Flutter Kicks',
  'Hanging Knee Raise',
  'Plank Shoulder Taps',
  'Crunches',
  'Weighted Crunches',
  'Weighted Plank',
  'Lying Leg Raise',
  'Superman Hold',
  'Windshield Wipers',
  'Cable or Band Pallof Press',
  'Cable or Band Woodchop',
  'Heel Taps',
  'Bear Plank Hold',
]

/**
 * Regular (non-core) exercises the catalog holds but no program or
 * standalone workout uses yet, so nothing else would create their rows. The
 * seed upserts them directly.
 *
 * `scripts/catalog/create-missing-catalog-exercises.ts` creates any row from
 * this list or CORE_EXERCISES that an existing database lacks, without
 * running the seed. Exercise media is filed under each row's write-once
 * slug, so renaming one after its row exists does not move its media. A name
 * can stay here after a workout starts using it.
 */
export const CATALOG_ONLY_EXERCISES: readonly string[] = [
  'KB Renegade Rows',
  'KB Goblet Curls',
  'Pushups',
  'Bodyweight Squats',
  'Incline Pushups',
  'Decline Pushups',
  'Pike Pushups',
  'Jump Squats',
  'Reverse Lunges',
  'Lateral Lunges',
  'Rear Foot Elevated Split Squat',
  'Step-Ups',
  'Glute Bridge',
  'Single Leg Glute Bridge',
  'Calf Raises',
  'Hyperextensions',
  'Burpees',
  'Weighted Dips',
]

/** Equipment that puts a weight you would record on a set. */
const WEIGHTED_EQUIPMENT: ReadonlySet<E> = new Set<E>([
  E.BARBELL, E.EZ_BAR, E.DUMBBELL, E.KETTLEBELL, E.CABLE, E.WEIGHT_PLATE,
])

/**
 * EXTERNAL when any of the equipment adds a weight, so "Cable or Band …"
 * stays EXTERNAL: it can be done on a stack. Otherwise BAND when a band is
 * the resistance (a band has no weight to record), else BODYWEIGHT (a bench,
 * bar or dip station only supports the body). A loaded variant of a
 * bodyweight move is its own "Weighted …" exercise with a WEIGHT_PLATE.
 */
export function loadTypeFor(equipment: readonly E[]): LoadType {
  if (equipment.some(e => WEIGHTED_EQUIPMENT.has(e))) return LoadType.EXTERNAL
  return equipment.includes(E.BAND) ? LoadType.BAND : LoadType.BODYWEIGHT
}

/** An entry's details plus the load type derived from its equipment. */
export type CatalogDetails = ExerciseDetails & { loadType: LoadType }

/**
 * Everything needed to create an exercise's row: name, a slug derived once
 * by `slugify`, the core flag from CORE_EXERCISES, and its catalog details.
 */
export function catalogRowData(name: string): { name: string, slug: string, isCore: boolean } & Partial<CatalogDetails> {
  return { name, slug: slugify(name), isCore: CORE_EXERCISES.includes(name), ...exerciseDetails(name) }
}

/**
 * The details to write for an exercise, with its derived load type, or
 * nothing if the name has no entry (the test suite fails before that can
 * reach a real database).
 */
export function exerciseDetails(name: string): Partial<CatalogDetails> {
  const details = EXERCISE_DETAILS[name]
  return details ? { ...details, loadType: loadTypeFor(details.equipment) } : {}
}
