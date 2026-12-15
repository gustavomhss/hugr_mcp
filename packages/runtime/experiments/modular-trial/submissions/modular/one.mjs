import { get } from 'node:http'
import { capability } from '@hugr/contracts'
import { index } from '@hugr/data'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { ListToolsRequestSchema, CallToolRequestSchema, McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

// Zod omits this key during object parsing, even on strict schemas.
const hasIgnoredKey = value => value != null && Object.hasOwn(value, '__proto__')
const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/)
const minute = z.int().min(0).max(100000000)
const input = z.strictObject({
  depot: id, start: minute, end: minute,
  bays: z.int().min(1).max(500), duration: z.int().min(1).max(1440)
}).refine(q => q.duration <= q.end - q.start && q.end - q.start <= 1440)

const output = z.strictObject({
  decision: z.enum(['BOOK', 'CHECK', 'FULL']),
  first: minute.nullable(),
  unknown: z.int().min(0).max(1440),
  segments: z.array(z.strictObject({ start: minute, end: minute, free: z.int().nullable() }))
})

class YardError extends Error {}

function config() {
  const { YARD_ORIGIN: origin, YARD_PASS: pass } = process.env
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})$/.exec(origin ?? '')
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535 ||
      !/^[A-Za-z0-9_-]{12,80}$/.test(pass ?? '')) throw new YardError('CONFIG')
  return { origin, pass }
}

// Use a fresh socket and a wall-clock deadline spanning the entire body.
function readPage(url, pass, parent) {
  const deadline = AbortSignal.timeout(4000)
  const signal = parent ? AbortSignal.any([parent, deadline]) : deadline
  return new Promise((resolve, reject) => {
    const fail = () => reject(new YardError('UPSTREAM'))
    const request = get(url, { agent: false, signal, headers: { Authorization: 'Bearer ' + pass } }, response => {
      response.on('error', fail)
      if (response.statusCode !== 200) {
        response.destroy()
        return fail()
      }
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => {
        if (!response.complete || signal.aborted) return fail()
        try {
          const body = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
          resolve(JSON.parse(body))
        } catch {
          reject(new YardError('EVIDENCE'))
        }
      })
    })
    request.on('error', fail)
    // HTTP 101 bypasses the ordinary response callback.
    request.on('upgrade', (_response, socket) => {
      socket.destroy()
      fail()
    })
  })
}

async function collect(depot, signal) {
  const { origin, pass } = config()
  let snapshot
  async function stream(path, minimum) {
    const row = z.strictObject({
      depot: z.literal(depot), id, rev: z.int().min(0).max(1000000),
      start: minute, end: minute, void: z.boolean(), bays: z.int().min(minimum).max(500)
    }).refine(r => r.start < r.end)
    const schema = z.strictObject({ snapshot: id, rows: z.array(row).max(1000), next: id.nullable() })
    const rows = []
    const seen = new Set()
    let cursor
    for (let page = 1; page <= 10; page++) {
      const url = new URL(path, origin)
      url.searchParams.set('depot', depot)
      if (snapshot) url.searchParams.set('snapshot', snapshot)
      if (cursor) url.searchParams.set('cursor', cursor)
      const raw = await readPage(url, pass, signal)
      if (hasIgnoredKey(raw) || (Array.isArray(raw?.rows) && raw.rows.some(hasIgnoredKey))) {
        throw new YardError('EVIDENCE')
      }
      const result = schema.safeParse(raw)
      if (!result.success) throw new YardError('EVIDENCE')
      snapshot ??= result.data.snapshot
      if (result.data.snapshot !== snapshot) throw new YardError('EVIDENCE')
      rows.push(...result.data.rows)
      cursor = result.data.next
      if (cursor === null) return rows
      if (seen.has(cursor)) throw new YardError('EVIDENCE')
      seen.add(cursor)
    }
    throw new YardError('EVIDENCE')
  }
  const limits = await stream('/limits', 0)
  const jobs = await stream('/jobs', 1)
  return { limits, jobs }
}

function current(rows) {
  // Do not test for conflicts until all superseded revisions have been removed.
  const latest = new Map()
  for (const r of rows) latest.set(r.id, Math.max(latest.get(r.id) ?? 0, r.rev))
  const winners = rows.filter(r => r.rev === latest.get(r.id))
  try {
    const unique = index(winners, r => r.id, (a, b) => Object.keys(a).every(k => a[k] === b[k]))
    return [...unique.values()].filter(r => !r.void)
  } catch {
    throw new YardError('EVIDENCE')
  }
}

async function plan({ depot, start, end, bays, duration }, { signal }) {
  const { limits, jobs } = await collect(depot, signal)
  // The query is bounded to one day. Infinity represents missing coverage.
  const remaining = new Float64Array(end - start).fill(Infinity)
  for (const r of current(limits)) {
    for (let t = Math.max(start, r.start); t < Math.min(end, r.end); t++) {
      remaining[t - start] = Math.min(remaining[t - start], r.bays)
    }
  }
  for (const r of current(jobs)) {
    for (let t = Math.max(start, r.start); t < Math.min(end, r.end); t++) {
      remaining[t - start] -= r.bays
    }
  }

  const segments = []
  let unknown = 0, confirmed = 0, possible = 0, first = null, canFit = false
  for (let t = start; t < end; t++) {
    const n = remaining[t - start]
    const free = n === Infinity ? null : n
    const last = segments.at(-1)
    if (last?.free === free) last.end++
    else segments.push({ start: t, end: t + 1, free })
    if (free === null) unknown++
    confirmed = free !== null && free >= bays ? confirmed + 1 : 0
    possible = n >= bays ? possible + 1 : 0
    if (confirmed === duration && first === null) first = t + 1 - duration
    if (possible >= duration) canFit = true
  }
  return { decision: first !== null ? 'BOOK' : canFit ? 'CHECK' : 'FULL', first, unknown, segments }
}

const tool = capability({
  name: 'yard_window',
  description: 'Find the earliest uninterrupted bay window from a single depot snapshot and report remaining capacity and unknown minutes. Makes no reservation.',
  input, output, run: plan
})
const descriptor = tool.descriptor
descriptor.annotations.destructiveHint = false
const server = new Server({ name: descriptor.name, version: '1.0.0' }, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [descriptor] }))
// Preserve raw argument keys until strict tool validation. Server also
// validates the protocol envelope with its built-in CallToolRequestSchema.
const request = CallToolRequestSchema.extend({
  params: CallToolRequestSchema.shape.params.extend({ arguments: z.unknown().optional() })
})
server.setRequestHandler(request, async ({ params }, { signal }) => {
  if (params.name !== descriptor.name) throw new McpError(ErrorCode.InvalidParams, 'Unknown tool')
  if (hasIgnoredKey(params.arguments)) throw new McpError(ErrorCode.InvalidParams, 'Invalid yard window')
  try {
    const result = await tool.invoke(params.arguments, { signal })
    const text = result.first === null ? result.decision : 'BOOK from UTC minute ' + result.first
    return { structuredContent: result, content: [{ type: 'text', text }] }
  } catch (err) {
    if (err instanceof z.ZodError) throw new McpError(ErrorCode.InvalidParams, 'Invalid yard window')
    const text = err instanceof YardError ? err.message : 'UPSTREAM'
    return { isError: true, content: [{ type: 'text', text }] }
  }
})
await server.connect(new StdioServerTransport())
