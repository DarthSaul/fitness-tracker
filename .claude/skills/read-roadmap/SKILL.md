---
name: read-roadmap
description: Print the open work from the CLAUDE.md roadmap, grouped by area.
allowed-tools: "Read"
---

# Read Roadmap

## Arguments

- `with detail` (optional) — When provided, print the detailed view instead of the summary view.

## Instructions

1. Use the Read tool to read `CLAUDE.md`.
2. Extract the `## Roadmap` section (everything from `## Roadmap` up to the next `##` heading).
3. Check whether the user passed `with detail` as an argument. If so, use the **Detailed format**. Otherwise, use the **Summary format**.

The Roadmap lists open work only, under `###` area headings (finished work is
deleted, not ticked).

### Summary format (default)

For each area, print one line with its open-item count, then the first line of
each item's text (its bold title if it has one), one per line:

```
Web client (11)
  - Exercise skip UI
  - Core workouts (Beta)
  ...
API and data (12)
  ...
```

### Detailed format (`with detail`)

Print each area heading, then every item in full, as written.

Keep the output compact — no extra blank lines, no explanations, no tool calls.
