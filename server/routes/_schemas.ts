/**
 * Centralized OpenAPI component schemas.
 *
 * Registered via Nitro's `defineRouteMeta` with `$global` so that all
 * reusable `components.schemas` are available across routes.
 *
 * Lives in `server/routes/` (not `server/api/`) so it is still scanned by
 * Nitro (required for `$global` to work) but does not appear under the
 * "API Routes" tag in generated docs.
 */
defineRouteMeta({
	openAPI: {
		$global: {
			components: {
				schemas: {
					ExerciseSet: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123set01',
							},
							programExerciseId: {
								type: 'string',
								example: 'cm5abc123ex01',
							},
							setNumber: {
								type: 'integer',
								example: 1,
							},
							reps: {
								type: [
									'integer',
									'null',
								],
								example: 8,
							},
							weight: {
								type: [
									'number',
									'null',
								],
								example: 185.0,
							},
							rpe: {
								type: [
									'number',
									'null',
								],
								example: 8.5,
							},
							notes: {
								type: [
									'string',
									'null',
								],
								example: 'Focus on slow eccentric; pointed toes on extensions',
							},
							effortTarget: {
								type: [
									'string',
									'null',
								],
								example: '60% of Bench 1RM',
							},
						},
					},
					Exercise: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123exr01',
							},
							name: {
								type: 'string',
								example: 'Barbell Back Squat',
							},
							description: {
								type: [
									'string',
									'null',
								],
								example: null,
							},
							// Catalog details. Returned by GET /api/exercises; other routes that
							// embed an Exercise may omit them.
							muscleFocus: {
								type: 'array',
								description: 'Primary muscles, most-targeted first',
								items: { type: 'string', enum: ['CHEST', 'SHOULDERS', 'TRICEPS', 'BICEPS', 'FOREARMS', 'LATS', 'UPPER_BACK', 'TRAPS', 'LOWER_BACK', 'ABS', 'OBLIQUES', 'GLUTES', 'QUADS', 'HAMSTRINGS', 'ADDUCTORS', 'CALVES'] },
								example: ['QUADS', 'GLUTES'],
							},
							equipment: {
								type: 'array',
								description: 'Every implement the exercise names or needs; an "X or Y" name lists both',
								items: { type: 'string', enum: ['BARBELL', 'EZ_BAR', 'DUMBBELL', 'KETTLEBELL', 'CABLE', 'BAND', 'WEIGHT_PLATE', 'BODYWEIGHT', 'BENCH', 'PULL_UP_BAR', 'DIP_STATION', 'HYPEREXTENSION_BENCH', 'AB_WHEEL'] },
								example: ['BARBELL'],
							},
							movementPattern: {
								type: ['string', 'null'],
								enum: ['SQUAT', 'HINGE', 'LUNGE', 'HORIZONTAL_PUSH', 'VERTICAL_PUSH', 'HORIZONTAL_PULL', 'VERTICAL_PULL', 'CARRY', 'CORE', 'ISOLATION', null],
								example: 'SQUAT',
							},
							measuredBy: {
								type: 'string',
								enum: ['REPS', 'TIME', 'DISTANCE'],
								example: 'REPS',
							},
							loadType: {
								type: 'string',
								description: 'Only EXTERNAL sets log weight and trend on e1RM. BODYWEIGHT and BAND (band-only): clients hide the weight field and trend on the most reps in a set (bestReps). Decode unknown values as EXTERNAL',
								enum: ['EXTERNAL', 'BODYWEIGHT', 'BAND'],
								example: 'EXTERNAL',
							},
						},
					},
					ExerciseInfo: {
						type: 'object',
						required: [
							'id',
							'name',
							'videoUrl',
							'animationUrl',
							'posterUrl',
							'mediaExpiresAt',
						],
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123exr01',
							},
							name: {
								type: 'string',
								example: 'Barbell Back Squat',
							},
							videoUrl: {
								type: [
									'string',
									'null',
								],
								example: 'https://youtu.be/dQw4w9WgXcQ',
							},
							animationUrl: {
								type: [
									'string',
									'null',
								],
								description: 'Short-lived signed URL for the hosted 720x720 demo clip (H.264 MP4, no audio). Valid until mediaExpiresAt (about 15 minutes); re-request this route to refresh. Stream inline only — never offer it for download or sharing.',
								example: 'https://<project>.supabase.co/storage/v1/object/sign/exercise-media/exercises/bench-press/<key>/demo.mp4?token=<signature>',
							},
							posterUrl: {
								type: [
									'string',
									'null',
								],
								description: 'Short-lived signed URL for the still frame of animationUrl, same dimensions and expiry.',
								example: 'https://<project>.supabase.co/storage/v1/object/sign/exercise-media/exercises/bench-press/<key>/poster.webp?token=<signature>',
							},
							mediaExpiresAt: {
								type: [
									'string',
									'null',
								],
								format: 'date-time',
								description: 'When animationUrl and posterUrl stop working. Null when the exercise has no hosted media.',
								example: '2026-09-10T15:15:00.000Z',
							},
						},
					},
					ProgramExercise: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123ex01',
							},
							exerciseGroupId: {
								type: 'string',
								example: 'cm5abc123grp01',
							},
							exerciseId: {
								type: 'string',
								example: 'cm5abc123exr01',
							},
							order: {
								type: 'integer',
								example: 1,
							},
							exercise: {
								$ref: '#/components/schemas/Exercise',
							},
							sets: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/ExerciseSet',
								},
							},
						},
					},
					ExerciseGroup: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123grp01',
							},
							programDayId: {
								type: 'string',
								example: 'cm5abc123day01',
							},
							order: {
								type: 'integer',
								example: 1,
							},
							type: {
								type: 'string',
								enum: [
									'STANDARD',
									'SUPERSET',
								],
								example: 'STANDARD',
							},
							restSeconds: {
								type: [
									'integer',
									'null',
								],
								example: 90,
							},
							exercises: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/ProgramExercise',
								},
							},
						},
					},
					ProgramDay: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123day01',
							},
							programWeekId: {
								type: 'string',
								example: 'cm5abc123week01',
							},
							dayNumber: {
								type: 'integer',
								example: 1,
							},
							name: {
								type: [
									'string',
									'null',
								],
								example: 'Lower Body',
							},
							warmUp: {
								type: [
									'string',
									'null',
								],
								example: '5 min bike + dynamic stretches',
							},
							exerciseGroups: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/ExerciseGroup',
								},
							},
						},
					},
					ProgramWeek: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123week01',
							},
							programId: {
								type: 'string',
								example: 'cm5abc123prog01',
							},
							weekNumber: {
								type: 'integer',
								example: 1,
							},
							days: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/ProgramDay',
								},
							},
						},
					},
					ProgramWeekSummary: {
						type: 'object',
						properties: {
							id: { type: 'string', example: 'cm5abc123week01' },
							programId: {
								type: 'string',
								example: 'cm5abc123prog01',
							},
							weekNumber: {
								type: 'integer',
								example: 1,
							},
							days: {
								type: 'array',
								items: { type: 'string' },
								description: 'Array of ProgramDay CUIDs',
							},
						},
					},
					ProgramDetail: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123prog01',
							},
							name: {
								type: 'string',
								example: 'Brick House',
							},
							description: {
								type: [
									'string',
									'null',
								],
								example: 'A 4-week, 5-day/week strength program.',
							},
							createdAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-01-15T12:00:00.000Z',
							},
							weeks: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/ProgramWeekSummary',
								},
							},
						},
					},
					ProgramSummary: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123prog01',
							},
							name: {
								type: 'string',
								example: 'Brick House',
							},
							description: {
								type: [
									'string',
									'null',
								],
								example: 'A 4-week, 5-day/week strength program.',
							},
							createdAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-01-15T12:00:00.000Z',
							},
							_count: {
								type: 'object',
								properties: {
									weeks: {
										type: 'integer',
										example: 4,
									},
								},
							},
						},
					},
					TokenResponse: {
						type: 'object',
						required: ['accessToken'],
						properties: {
							accessToken: {
								type: 'string',
								description: 'Short-lived HS256 access token (15 min)',
								example: 'eyJhbGciOiJIUzI1NiJ9...',
							},
							refreshToken: {
								type: 'string',
								description: 'Long-lived refresh token (30 days). Present on sign-in; present on refresh only when rotation is enabled.',
								example: 'a1b2c3d4e5f6...',
							},
						},
					},
					SuccessResponse: {
						type: 'object',
						required: ['success'],
						properties: {
							success: {
								type: 'boolean',
								example: true,
							},
						},
					},
					UserExerciseNote: {
						type: 'object',
						required: ['id', 'userId', 'exerciseId', 'notes', 'createdAt', 'updatedAt'],
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123note01',
							},
							userId: {
								type: 'string',
								example: 'cm5abc123user01',
							},
							exerciseId: {
								type: 'string',
								example: 'cm5abc123exr01',
							},
							notes: {
								type: 'string',
								example: 'Keep elbows tucked; pause at chest',
							},
							createdAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-01-15T12:00:00.000Z',
							},
							updatedAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-03-01T08:30:00.000Z',
							},
						},
					},
					PtRoutineExercise: {
						type: 'object',
						required: ['id', 'ptRoutineId', 'order', 'title', 'durationSeconds', 'reps'],
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123ptex01',
							},
							ptRoutineId: {
								type: 'string',
								example: 'cm5abc123ptrt01',
							},
							order: {
								type: 'integer',
								example: 1,
							},
							title: {
								type: 'string',
								example: 'Clamshells',
							},
							durationSeconds: {
								type: ['integer', 'null'],
								example: null,
							},
							reps: {
								type: ['integer', 'null'],
								example: 15,
							},
						},
					},
					PtRoutineExerciseInput: {
						type: 'object',
						required: ['title'],
						description: 'Exercise payload for creating/replacing a routine\'s list. Titles are limited to 100 characters. Provide exactly one of durationSeconds or reps (the other must be null or absent); order is derived from the array index.',
						properties: {
							title: {
								type: 'string',
								example: 'Clamshells',
							},
							durationSeconds: {
								type: ['integer', 'null'],
								minimum: 1,
								maximum: 3600,
								example: null,
							},
							reps: {
								type: ['integer', 'null'],
								minimum: 1,
								maximum: 1000,
								example: 15,
							},
						},
						oneOf: [
							{
								type: 'object',
								required: ['durationSeconds'],
								properties: {
									durationSeconds: { type: 'integer' },
									reps: { type: 'null' },
								},
							},
							{
								type: 'object',
								required: ['reps'],
								properties: {
									reps: { type: 'integer' },
									durationSeconds: { type: 'null' },
								},
							},
						],
					},
					PtRoutine: {
						type: 'object',
						required: ['id', 'userId', 'name', 'createdAt', 'updatedAt', 'exercises'],
						properties: {
							id: {
								type: 'string',
								example: 'cm5abc123ptrt01',
							},
							userId: {
								type: 'string',
								example: 'cm5abc123user01',
							},
							name: {
								type: 'string',
								example: 'Knee Rehab',
							},
							createdAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-01-15T12:00:00.000Z',
							},
							updatedAt: {
								type: 'string',
								format: 'date-time',
								example: '2026-03-01T08:30:00.000Z',
							},
							exercises: {
								type: 'array',
								items: {
									$ref: '#/components/schemas/PtRoutineExercise',
								},
							},
						},
					},
				},
			},
		},
	},
});

export default defineEventHandler(() => null);
