import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const natural = z.int().nonnegative()
const id = z.string().min(1)
const job = z.strictObject({ id, queued: natural, weight: natural })
const receipt = z.strictObject({
  id,
  job: id,
  at: natural,
  status: z.enum(['success', 'failed']),
})

function configuration() {
  const { ORIGIN, TEAM, TOKEN } = process.env
  if (!ORIGIN || !TEAM || !TOKEN || !/^[a-zA-Z0-9_-]+$/.test(TEAM) || /\s/.test(TOKEN)) {
    throw new Error('Invalid configuration')
  }
  const match = /^http:\/\/(localhost|127\.\d+\.\d+\.\d+|\[::1\]):(\d+)$/i.exec(ORIGIN)
  if (!match || Number(match[2]) === 0 || new URL(ORIGIN).hostname !== match[1].toLowerCase()) {
    throw new Error('Invalid origin')
  }
  return { base: `${ORIGIN}/teams/${TEAM}/`, token: TOKEN }
}

async function getPage(url, token, signal) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
    })
    if (response.ok) return response.json()
    await response.body?.cancel()
    if (attempt !== 0 || ![429, 503].includes(response.status)) {
      throw new Error('Page unavailable')
    }
  }
}

async function readStream({ base, token }, stream, itemSchema, signal) {
  const pageSchema = z.strictObject({
    items: z.array(itemSchema),
    next: z.string().min(1).nullable(),
  })
  const records = new Map()
  const cursors = new Set()
  const url = new URL(stream, base)
  for (let page = 0; page < 3; page++) {
    const { items, next } = pageSchema.parse(await getPage(url, token, signal))
    for (const item of items) {
      const previous = records.get(item.id)
      if (previous && Object.keys(item).some(key => item[key] !== previous[key])) {
        throw new Error('Conflicting records')
      }
      records.set(item.id, item)
    }
    if (next === null) return records
    if (cursors.has(next)) throw new Error('Cursor loop')
    cursors.add(next)
    url.searchParams.set('cursor', next)
  }
  throw new Error('Too many pages')
}

function backlog({ asOf, grace }, jobs, receipts) {
  const delivered = new Set()
  for (const entry of receipts.values()) {
    const source = jobs.get(entry.job)
    if (!source) throw new Error('Unknown job')
    if (entry.status !== 'success') continue
    if (entry.at < source.queued) throw new Error('Invalid delivery time')
    if (entry.at <= asOf) delivered.add(entry.job)
  }

  const overdue = []
  let weight = 0
  let oldest = null
  for (const { id, queued, weight: amount } of jobs.values()) {
    if (queued > asOf || asOf - queued < grace || delivered.has(id)) continue
    overdue.push(id)
    weight += amount
    if (!Number.isSafeInteger(weight)) throw new Error('Unsafe total')
    oldest = oldest === null ? queued : Math.min(oldest, queued)
  }
  return { overdue: overdue.sort(), weight, oldest }
}

const server = new McpServer({ name: 'delivery', version: '1.0.0' })
server.registerTool('delivery_backlog', {
  description: 'List undelivered jobs whose age reaches the grace period, with total weight and earliest queue time.',
  annotations: { readOnlyHint: true },
  inputSchema: z.strictObject({ asOf: natural, grace: natural }),
  outputSchema: z.strictObject({
    overdue: z.array(id),
    weight: natural,
    oldest: natural.nullable(),
  }),
}, async (input, { signal }) => {
  try {
    const config = configuration()
    const jobs = await readStream(config, 'jobs', job, signal)
    const receipts = await readStream(config, 'receipts', receipt, signal)
    const result = backlog(input, jobs, receipts)
    return {
      structuredContent: result,
      content: [{ type: 'text', text: JSON.stringify(result) }],
    }
  } catch {
    return { isError: true, content: [{ type: 'text', text: 'Backlog unavailable' }] }
  }
})

await server.connect(new StdioServerTransport())
