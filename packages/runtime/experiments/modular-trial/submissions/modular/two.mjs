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
const uniqueIds = max => z.array(id).min(1).max(max).refine(ids => new Set(ids).size === ids.length)
const claim = z.strictObject({
  id, version: z.int().min(1).max(9999), node: id,
  market: z.union([id, z.literal('*')]), start: minute, end: minute,
  effect: z.enum(['ALLOW', 'DENY', 'RETRACT'])
}).refine(c => c.start < c.end)
const input = z.strictObject({
  start: minute, end: minute, works: uniqueIds(40), markets: uniqueIds(20),
  catalog: z.array(z.strictObject({ id, parent: id.nullable() })).min(1).max(3000),
  claims: z.array(claim).max(5000)
}).refine(q => q.start < q.end && q.end - q.start <= 525600)

const count = z.int().nonnegative()
const span = z.strictObject({
  start: minute, end: minute,
  status: z.enum(['OPEN', 'CLOSED', 'DISPUTED', 'UNKNOWN']), ids: z.array(id)
})
const output = z.strictObject({
  decision: z.enum(['HOLD', 'REVIEW', 'PUBLISH']),
  totals: z.strictObject({ OPEN: count, CLOSED: count, DISPUTED: count, UNKNOWN: count }),
  schedules: z.array(z.strictObject({ work: id, market: id, spans: z.array(span) }))
})

class ClearanceError extends Error {}

function validateCatalog({ catalog, works, claims }) {
  let nodes
  try {
    nodes = index(catalog, n => n.id, () => false)
  } catch {
    throw new ClearanceError('CATALOG')
  }
  // Validate every branch iteratively, including branches unrelated to this query.
  const complete = new Set()
  for (const id of nodes.keys()) {
    if (complete.has(id)) continue
    const path = new Set()
    let node = id
    while (node !== null && !complete.has(node)) {
      if (!nodes.has(node) || path.has(node)) throw new ClearanceError('CATALOG')
      path.add(node)
      node = nodes.get(node).parent
    }
    for (const visited of path) complete.add(visited)
  }
  if (works.some(w => !nodes.has(w)) || claims.some(c => !nodes.has(c.node))) {
    throw new ClearanceError('CATALOG')
  }
  return nodes
}

function changePoints({ claims, start, end }) {
  const latest = new Map()
  for (const c of claims) latest.set(c.id, Math.max(latest.get(c.id) ?? 0, c.version))
  const winners = claims.filter(c => c.version === latest.get(c.id))
  let unique
  try {
    unique = index(winners, c => c.id, (a, b) => Object.keys(a).every(k => a[k] === b[k]))
  } catch {
    throw new ClearanceError('CONFLICT')
  }
  const events = []
  for (const c of unique.values()) {
    if (c.effect === 'RETRACT' || c.end <= start || c.start >= end) continue
    events.push({ time: Math.max(start, c.start), claim: c, add: true })
    if (c.end < end) events.push({ time: c.end, claim: c, add: false })
  }
  return events.sort((a, b) => a.time - b.time)
}

// Each level owns two consecutive ranks: exact before wildcard. A binary tree
// tracks which ranks are active, so finding the nearest takes logarithmic time.
function activeClaims(depth) {
  const base = 2 ** Math.ceil(Math.log2(2 * depth))
  const occupied = new Uint8Array(2 * base)
  const groups = new Map()
  const unknown = { status: 'UNKNOWN', ids: [] }

  function update({ rank, claim, add }) {
    let group = groups.get(rank)
    if (!group) {
      group = { claims: new Map() }
      groups.set(rank, group)
    }
    if (add) group.claims.set(claim.id, claim.effect)
    else group.claims.delete(claim.id)
    group.result = undefined
    let i = base + rank
    const present = Number(group.claims.size > 0)
    if (occupied[i] === present) return
    occupied[i] = present
    while (i > 1) {
      i >>= 1
      occupied[i] = occupied[2 * i] | occupied[2 * i + 1]
    }
  }

  function winner() {
    if (!occupied[1]) return unknown
    let i = 1
    while (i < base) i = occupied[2 * i] ? 2 * i : 2 * i + 1
    const group = groups.get(i - base)
    if (!group.result) {
      const effects = new Set(group.claims.values())
      const status = effects.size > 1 ? 'DISPUTED' : effects.has('ALLOW') ? 'OPEN' : 'CLOSED'
      group.result = { status, ids: [...group.claims.keys()].sort() }
    }
    return group.result
  }
  return { update, winner }
}

function schedule(events, depth, start, end) {
  const active = activeClaims(depth)
  const spans = []
  let i = 0
  for (let t = start; t < end;) {
    // Apply every simultaneous change before observing this half-open span.
    while (events[i]?.time === t) active.update(events[i++])
    const next = events[i]?.time ?? end
    const result = active.winner()
    // Each winning ID has one interval, so an update to its group must
    // change the ID set. Unchanged groups reuse the cached sorted array.
    if (spans.at(-1)?.ids === result.ids) spans.at(-1).end = next
    else spans.push({ start: t, end: next, ...result })
    t = next
  }
  return spans
}

function clearance(query) {
  const nodes = validateCatalog(query)
  const events = changePoints(query)
  const totals = { OPEN: 0, CLOSED: 0, DISPUTED: 0, UNKNOWN: 0 }
  const schedules = []
  const markets = query.markets.toSorted()
  for (const work of query.works.toSorted()) {
    const distance = new Map()
    for (let node = work; node !== null; node = nodes.get(node).parent) {
      distance.set(node, distance.size)
    }
    const relevant = events.filter(e => distance.has(e.claim.node)).map(e => ({
      ...e, rank: 2 * distance.get(e.claim.node) + Number(e.claim.market === '*')
    }))
    // Markets without a specific claim on this path share a wildcard schedule.
    const specified = new Set(relevant.map(e => e.claim.market))
    let wildcard
    for (const market of markets) {
      const specific = specified.has(market)
      let spans = specific ? undefined : wildcard
      if (!spans) {
        const matching = relevant.filter(e => e.claim.market === '*' || e.claim.market === market)
        spans = schedule(matching, distance.size, query.start, query.end)
        if (!specific) wildcard = spans
      }
      for (const s of spans) totals[s.status] += s.end - s.start
      schedules.push({ work, market, spans })
    }
  }
  const decision = totals.CLOSED ? 'HOLD' : totals.UNKNOWN || totals.DISPUTED ? 'REVIEW' : 'PUBLISH'
  return { decision, totals, schedules }
}

const tool = capability({
  name: 'exhibit_clearance',
  description: 'Compute publication clearance per work and market from catalog ancestry and amended rights claims, with winning IDs, time spans and minute totals.',
  input, output, run: clearance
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
  const args = params.arguments
  if (hasIgnoredKey(args) || [args?.catalog, args?.claims].some(rows => Array.isArray(rows) && rows.some(hasIgnoredKey))) {
    throw new McpError(ErrorCode.InvalidParams, 'Invalid exhibit request')
  }
  try {
    const result = await tool.invoke(args, { signal })
    const text = result.decision + ' across ' + result.schedules.length + ' work-market pairs.'
    return { structuredContent: result, content: [{ type: 'text', text }] }
  } catch (err) {
    if (err instanceof z.ZodError) throw new McpError(ErrorCode.InvalidParams, 'Invalid exhibit request')
    const text = err instanceof ClearanceError ? err.message : 'INTERNAL'
    return { isError: true, content: [{ type: 'text', text }] }
  }
})
await server.connect(new StdioServerTransport())
