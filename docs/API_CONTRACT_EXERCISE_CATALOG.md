# API contract: exercise catalog details and filters

For the workout builder (web and iOS). The change is additive: existing
callers of `GET /api/exercises` keep working and simply receive more fields.

## `GET /api/exercises`

Lists the non-core exercises, sorted by name. Core-circuit exercises stay on
`GET /api/exercises/core`.

### Response

```json
[
  {
    "id": "cm5abc123exr01",
    "name": "DB Seated Overhead Press",
    "description": "Sit on an upright bench and press two dumbbells…",
    "muscleFocus": ["SHOULDERS", "TRICEPS"],
    "equipment": ["DUMBBELL", "BENCH"],
    "movementPattern": "VERTICAL_PUSH",
    "measuredBy": "REPS",
    "loadType": "EXTERNAL"
  }
]
```

| Field | Type | Meaning |
|---|---|---|
| `description` | string \| null | One or two sentences on how to do it |
| `muscleFocus` | `MuscleGroup[]` | Primary muscles, most-targeted first. All three delt heads are `SHOULDERS`; `UPPER_BACK` is rhomboids and mid-traps |
| `equipment` | `Equipment[]` | Every implement the exercise names or needs. An "X or Y" name ("Cable or Band Pushdowns") lists both, so either filter finds it |
| `movementPattern` | `MovementPattern` \| null | The one movement trained. `ISOLATION` is single-joint work (curls, raises, pushdowns, shrugs). Null only on a row the catalog hasn't reached yet |
| `measuredBy` | `MeasuredBy` | How a set is counted: `REPS`, `TIME` (plank, wall sit, mountain climber) or `DISTANCE` (carries) |
| `loadType` | `LoadType` | `EXTERNAL`: log weight and reps, trend on e1RM. `BODYWEIGHT` and `BAND` (band-only): log reps only, trend on most reps in a set. See `API_CONTRACT_BODYWEIGHT_EXERCISES.md` |

Values:

- `MuscleGroup`: `CHEST`, `SHOULDERS`, `TRICEPS`, `BICEPS`, `FOREARMS`, `LATS`,
  `UPPER_BACK`, `TRAPS`, `LOWER_BACK`, `ABS`, `OBLIQUES`, `GLUTES`, `QUADS`,
  `HAMSTRINGS`, `ADDUCTORS`, `CALVES`
- `Equipment`: `BARBELL`, `EZ_BAR`, `DUMBBELL`, `KETTLEBELL`, `CABLE`, `BAND`,
  `WEIGHT_PLATE`, `BODYWEIGHT`, `BENCH`, `PULL_UP_BAR`, `DIP_STATION`,
  `HYPEREXTENSION_BENCH`, `AB_WHEEL`
- `MovementPattern`: `SQUAT`, `HINGE`, `LUNGE`, `HORIZONTAL_PUSH`,
  `VERTICAL_PUSH`, `HORIZONTAL_PULL`, `VERTICAL_PULL`, `CARRY`, `CORE`,
  `ISOLATION`
- `MeasuredBy`: `REPS`, `TIME`, `DISTANCE`
- `LoadType`: `EXTERNAL`, `BODYWEIGHT`, `BAND`

Decode unknown values leniently: new values may be added to any of these
lists, and an older app build should show them rather than fail to decode
the whole list.

### Query parameters

All optional.

| Param | Matches |
|---|---|
| `search` | Name contains the text, case-insensitive |
| `muscle` | `muscleFocus` contains **any** of the values |
| `equipment` | `equipment` contains **any** of the values |
| `pattern` | `movementPattern` is **any** of the values |
| `measuredBy` | `measuredBy` is **any** of the values |

- Give several values as a comma list (`?muscle=BICEPS,TRICEPS`) or by
  repeating the parameter (`?equipment=DUMBBELL&equipment=KETTLEBELL`).
- Values are case-insensitive and trimmed; empty values are ignored.
- Different parameters combine with AND:
  `?muscle=SHOULDERS&equipment=DUMBBELL` is dumbbell exercises whose primary
  muscles include the shoulders.
- An unknown value is a `400`, and nothing is returned:

  ```json
  {
    "statusCode": 400,
    "statusMessage": "Unknown muscle value: BICEP",
    "data": { "param": "muscle", "invalid": ["BICEP"], "allowed": ["CHEST", "…"] }
  }
  ```

## Exercise names

Names lead with the implement: "DB …", "Barbell …", "KB …". Renamed exercises
keep their `id` and `slug`, so key on `id` (or `slug`) and never on `name`.
