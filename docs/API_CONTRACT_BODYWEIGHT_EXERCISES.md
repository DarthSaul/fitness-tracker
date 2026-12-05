# API contract: bodyweight exercises

For web and iOS. The change only adds fields. A build that ignores them
keeps working, but still shows a weight field and an e1RM trend for
bodyweight exercises.

## The rule

Every exercise has a `loadType`:

| Value | Log a set as | Trend on |
|---|---|---|
| `EXTERNAL` | weight and reps | best e1RM per session (`bestE1rm`) |
| `BODYWEIGHT` | reps only, `weight: null` | most reps in a single set per session (`bestReps`) |
| `BAND` | reps only, `weight: null` | most reps in a single set per session (`bestReps`) |

**Only `EXTERNAL` logs a weight.** Branch on "is it `EXTERNAL`", not on one
of the other values, so a value added later stays reps-only. Decode unknown
values as `EXTERNAL`: an older build then shows a weight field, which the user
can leave empty.

`BAND` is a band-only exercise (Band Pull Aparts). It behaves like
`BODYWEIGHT` but is kept apart because it does need equipment: don't read
`BODYWEIGHT` as "no equipment" and expect band exercises in it. Filter on
`equipment` for that.

A loaded version of a bodyweight move is a separate exercise named
"Weighted …" (Weighted Pushups, Weighted Crunches, Weighted Plank), and it is
`EXTERNAL`. So a reps-only exercise never needs a weight field.

The server derives `loadType` from `equipment`:

1. `EXTERNAL` when any of its equipment adds a weight (barbell, EZ bar,
   dumbbell, kettlebell, cable or weight plate). So "Cable or Band …"
   exercises are `EXTERNAL`: on a cable stack there is a weight to log.
2. Otherwise `BAND` when it uses a band.
3. Otherwise `BODYWEIGHT`. A bench, pull-up bar, dip station, hyperextension
   bench or ab wheel only supports the body.

## Where `loadType` appears

On every exercise a client logs sets against:

- `GET /api/exercises` (each item)
- `day.exerciseGroups[].exercises[].exercise` in `GET /api/workouts/:id`,
  `GET /api/workouts/active`, `POST /api/workouts`,
  `GET /api/programs/days/:id` and `GET /api/user-programs/active`. On a
  swapped slot, `exercise` is the replacement, and so is its `loadType`.
- `groups[].exercises[].exercise` in every standalone workout and standalone
  session payload
- `exercise` in `GET /api/analytics/exercises/:exerciseId`

Core-circuit embeds don't carry it; circuits are timed and log no sets.

## Logging sets

Set routes are unchanged. `weight` was already optional and nullable on every
set route. For a `BODYWEIGHT` or `BAND` exercise:

- Hide the weight field and column.
- Send `weight: null` for a new set.
- When editing a set that already has a weight (logged before the exercise
  became reps-only), send the stored weight back unchanged rather than
  clearing it.

The server doesn't reject a weight on a reps-only set.

## `GET /api/analytics/exercises/:exerciseId`

Adds `exercise.loadType` and a `bestReps` on every history entry:

```json
{
  "exercise": { "id": "cm…", "name": "Pushups", "loadType": "BODYWEIGHT" },
  "history": [
    {
      "sessionId": "cm…",
      "completedAt": "2026-12-04T18:00:00.000Z",
      "sets": [{ "reps": 15, "weight": null, "e1rm": null }, { "reps": 12, "weight": null, "e1rm": null }],
      "bestE1rm": null,
      "bestReps": 15,
      "totalVolume": null
    }
  ]
}
```

`bestReps` is the most reps in any one set of the session, or `null` if no
set recorded reps. It's present for every exercise; chart it when
`loadType` is anything but `EXTERNAL`. Leave a session with a `null` value off the
chart; don't plot it at zero.
