import { serve } from '@hugr/author-preview'
import { z } from 'zod'

const seconds = z.int().nonnegative()
const point = z.strictObject({ at: seconds, ok: z.boolean() })

function recoveryGap({ now, limit, points }) {
  let latest = null
  for (const { at, ok } of points) {
    if (ok && at <= now && (latest === null || at > latest)) latest = at
  }
  if (latest === null) return { latest, age: null, verdict: 'unknown' }
  const age = now - latest
  return { latest, age, verdict: age > limit ? 'late' : 'ok' }
}

await serve({
  name: 'recovery',
  tools: [{
    name: 'recovery_gap',
    description: 'Check whether the latest successful recovery point exceeds the age limit in seconds.',
    input: z.strictObject({
      now: seconds,
      limit: seconds,
      points: z.array(point).max(100)
    }),
    output: z.strictObject({
      latest: seconds.nullable(),
      age: seconds.nullable(),
      verdict: z.enum(['ok', 'late', 'unknown'])
    }),
    run: recoveryGap
  }]
})
