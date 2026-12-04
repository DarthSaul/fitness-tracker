import { Equipment, MeasuredBy, MovementPattern, MuscleGroup } from '@prisma/client'
import type { Prisma } from '@prisma/client'

// defineRouteMeta is extracted statically at build time, so the value lists
// below are literals: keep them in step with the enums in schema.prisma.
defineRouteMeta({
  openAPI: {
    tags: ['Exercises'],
    summary: 'List exercises',
    description: 'Returns all non-core exercises with their catalog details, optionally filtered by name search and by catalog fields. Each filter matches any of its values; different filters must all match. Core exercises are served by GET /api/exercises/core.',
    parameters: [
      { name: 'search', in: 'query', required: false, schema: { type: 'string' }, description: 'Case-insensitive name filter' },
      { name: 'muscle', in: 'query', required: false, schema: { type: 'string', example: 'SHOULDERS,BICEPS' }, description: 'Primary muscle (muscleFocus): CHEST, SHOULDERS, TRICEPS, BICEPS, FOREARMS, LATS, UPPER_BACK, TRAPS, LOWER_BACK, ABS, OBLIQUES, GLUTES, QUADS, HAMSTRINGS, ADDUCTORS, CALVES. Comma-separated, or repeat the parameter; matches any of the values. Case-insensitive. An unknown value is a 400.' },
      { name: 'equipment', in: 'query', required: false, schema: { type: 'string', example: 'DUMBBELL' }, description: 'Equipment: BARBELL, EZ_BAR, DUMBBELL, KETTLEBELL, CABLE, BAND, WEIGHT_PLATE, BODYWEIGHT, BENCH, PULL_UP_BAR, DIP_STATION, HYPEREXTENSION_BENCH, AB_WHEEL. Comma-separated, or repeat the parameter; matches any of the values. Case-insensitive. An unknown value is a 400.' },
      { name: 'pattern', in: 'query', required: false, schema: { type: 'string', example: 'VERTICAL_PUSH' }, description: 'Movement pattern: SQUAT, HINGE, LUNGE, HORIZONTAL_PUSH, VERTICAL_PUSH, HORIZONTAL_PULL, VERTICAL_PULL, CARRY, CORE, ISOLATION. Comma-separated, or repeat the parameter; matches any of the values. Case-insensitive. An unknown value is a 400.' },
      { name: 'measuredBy', in: 'query', required: false, schema: { type: 'string', example: 'REPS' }, description: 'How a set is counted: REPS, TIME, DISTANCE. Comma-separated, or repeat the parameter; matches any of the values. Case-insensitive. An unknown value is a 400.' },
    ],
    responses: {
      200: { description: 'Array of exercises', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Exercise' } } } } },
      400: { description: 'Unknown filter value' },
      401: { description: 'Unauthorized' },
      500: { description: 'Internal server error' },
    },
  },
})

/**
 * Read one enum filter from the query: a comma list and/or a repeated
 * parameter, upper-cased, trimmed and de-duplicated. Returns null when the
 * parameter is absent or empty, so the filter is skipped. Throws 400 naming
 * the unknown values and the allowed ones.
 */
function parseEnumFilter<T extends string>(raw: unknown, param: string, allowed: readonly T[]): T[] | null {
  const parts = (Array.isArray(raw) ? raw : [raw])
    .filter((v): v is string => typeof v === 'string')
    .flatMap(v => v.split(','))
    .map(v => v.trim().toUpperCase())
    .filter(Boolean)
  if (parts.length === 0) return null

  const values = [...new Set(parts)]
  const invalid = values.filter(v => !(allowed as readonly string[]).includes(v))
  if (invalid.length) {
    throw createError({
      statusCode: 400,
      statusMessage: `Unknown ${param} value: ${invalid.join(', ')}`,
      data: { param, invalid, allowed },
    })
  }
  return values as T[]
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  // Validated before the try so a 400 isn't turned into a 500.
  const muscle = parseEnumFilter(query.muscle, 'muscle', Object.values(MuscleGroup))
  const equipment = parseEnumFilter(query.equipment, 'equipment', Object.values(Equipment))
  const pattern = parseEnumFilter(query.pattern, 'pattern', Object.values(MovementPattern))
  const measuredBy = parseEnumFilter(query.measuredBy, 'measuredBy', Object.values(MeasuredBy))

  const where: Prisma.ExerciseWhereInput = {
    isCore: false,
    ...(search ? { name: { contains: search, mode: 'insensitive' as const } } : {}),
    ...(muscle ? { muscleFocus: { hasSome: muscle } } : {}),
    ...(equipment ? { equipment: { hasSome: equipment } } : {}),
    ...(pattern ? { movementPattern: { in: pattern } } : {}),
    ...(measuredBy ? { measuredBy: { in: measuredBy } } : {}),
  }

  try {
    return await prisma.exercise.findMany({
      where,
      select: {
        id: true,
        name: true,
        description: true,
        muscleFocus: true,
        equipment: true,
        movementPattern: true,
        measuredBy: true,
        loadType: true,
      },
      orderBy: { name: 'asc' },
    })
  } catch (error) {
    ;(event.context.logger ?? logger).error({ err: error, route: 'GET /api/exercises' }, '[GET /api/exercises] Failed to fetch exercises')
    throw createError({ statusCode: 500, statusMessage: 'Failed to fetch exercises' })
  }
})
