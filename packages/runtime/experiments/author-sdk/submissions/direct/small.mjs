import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const seconds = z.int().nonnegative()
const point = z.strictObject({ at: seconds, ok: z.boolean() })
const server = new McpServer({ name: 'recovery', version: '1.0.0' })

server.registerTool('recovery_gap', {
  description: 'Find the latest successful recovery point through now and compare its age to the limit in seconds.',
  annotations: { readOnlyHint: true },
  inputSchema: z.strictObject({
    now: seconds,
    limit: seconds,
    points: z.array(point).max(100),
  }),
  outputSchema: z.strictObject({
    latest: seconds.nullable(),
    age: seconds.nullable(),
    verdict: z.enum(['unknown', 'late', 'ok']),
  }),
}, ({ now, limit, points }) => {
  let latest = null
  for (const { at, ok } of points) {
    if (ok && at <= now && (latest === null || at > latest)) latest = at
  }

  const age = latest === null ? null : now - latest
  const verdict = age === null ? 'unknown' : age > limit ? 'late' : 'ok'
  const result = { latest, age, verdict }
  return {
    structuredContent: result,
    content: [{ type: 'text', text: JSON.stringify(result) }],
  }
})

await server.connect(new StdioServerTransport())
