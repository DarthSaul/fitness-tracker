# MoveKit batch — purchased 2026-12-01

Working checklist for the second MoveKit purchase. Pipeline and licence rules:
[`movekit.md`](movekit.md). Slugs and ids below were read from the hosted DB
on 2026-12-01.

Columns: **raw** = copied to `media/raw/<slug>.mp4` · **ledger** = entry in
`media-manifest.json` · **norm** = `pnpm media:normalize` · **up** =
`pnpm media:upload` · **attach** = `pnpm media:attach` · **app** = plays in
the exercise preview.

## Done — uploaded and attached 2026-12-01 (8)

| # | MoveKit name | Our exercise | Slug (`media/raw/<slug>.mp4`) | Exercise id | raw | ledger | norm | up | attach | app |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Chest-Supported Dumbbell Row | DB Chest Supported 2-Arm Rows | `chest-supported-2-arm-db-rows` | `65918c08-a6e2-4c0b-9ca5-82bc66b7c2a2` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 2 | Barbell Bent Over Row | Barbell Bent Over Rows | `barbell-bent-over-rows` | `e0fd6700-9f6e-49a4-8811-a99ff8d3fbd8` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 3 | Dumbbell Concentration Curl | DB Concentration Curls | `db-concentration-curls` | `cmn2a19no0018rq40igemoaxi` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 4 | Dumbbell Hammer Curl | DB Hammer Curls | `db-hammer-curls` | `2b0309bc-85ec-4351-92ac-990453624bc7` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 5 | Dumbbell Single Arm Row | DB 1-Arm Row | `1-arm-db-row` | `a9d09100-9485-4163-88aa-50fa474a7f28` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 6 | Kettlebell Gorilla Row | KB Gorilla Rows | `kb-gorilla-rows` | `cmrvhpj2l002v8ooqdhhpsph6` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 7 | Bicycle Crunches | Bicycle Crunch | `bicycle-crunch` | `cmrdobs22001wbohc4q9r3qi5` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |
| 8 | Bodyweight Russian Twist | Russian Twist | `russian-twist` | `cmrdobqsk001tbohc34i73p1a` | ☑ | ☑ | ☑ | ☑ | ☑ | ☐ |

## Already have media — bought 2026-09-08 (2)

Both are in `media-manifest.json` and attached in the DB. Check whether this
order's clip is a different version before doing anything; if it's the same
file, skip it. Replacing a clip means a new token, not an overwrite.

| # | MoveKit name | Our exercise | Slug | Decision |
|---|---|---|---|---|
| 9 | Chin Ups | Chin Up | `chin-up` | ☐ skip / ☐ replace |
| 10 | Pull Ups | Pull Up | `pull-up` | ☐ skip / ☐ replace |

## Blocked — no exercise in the catalog yet (5)

Each needs an `Exercise` row first: an entry in `prisma/exercise-catalog.ts`
(name leads with the implement), seeded so the row and its write-once slug
exist. Then it joins the "Ready" table.

| # | MoveKit name | Proposed name | Expected slug | Row exists | Then pipeline |
|---|---|---|---|---|---|
| 11 | Kettlebell Renegade Rows | KB Renegade Rows | `kb-renegade-rows` | ☐ | ☐ |
| 12 | Kettlebell Goblet Curl | KB Goblet Curls | `kb-goblet-curls` | ☐ | ☐ |
| 13 | Reverse Crunch | Bodyweight Reverse Crunch | `bodyweight-reverse-crunch` | ☐ | ☐ |
| 14 | Sit-Up | Bodyweight Sit-Up | `bodyweight-sit-up` | ☐ | ☐ |
| 15 | V-Up | Bodyweight V-Up | `bodyweight-v-up` | ☐ | ☐ |

## One-time setup before the first upload

- ☑ Raw MoveKit files kept out of git (moved under the gitignored `media/`)
- ☑ `.env` linked into this worktree
- ☑ `media-manifest.private.json` rebuilt for the 5 September clips — it is
  missing from both checkouts, and without it `media:upload` stops on
  `bench-press` because `media/out/bench-press/` doesn't exist
- ☐ After upload: back up `media-manifest.private.json` next to the raw files

## Notes

- Raw files are in `media/movekit-2026-12-1/` (gitignored), renamed copies in
  `media/raw/`. Deleting this worktree deletes both, so keep the original
  download.
- Single Arm Row, Bicycle Crunches and Russian Twist move wider than the square
  crop, so `normalize.sh` fits them whole (`FIT_SLUGS`) instead of cropping.
- Every new clip was checked through a signed URL (206 for video and poster)
  and refused unsigned (400). "app" = seen playing in the exercise preview.
