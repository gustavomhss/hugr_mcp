import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const burst = contract.sources.bursts.row.shape
const pass = contract.sources.passes.row.shape

const nodeSchema = z.strictObject({
  node: burst.eid,
  key: z.tuple([burst.job, burst.version]),
  postedAt: burst.posted,
  active: z.boolean(),
  ownerId: z.int().min(0).max(9999),
  meter: z.strictObject({
    engine: z.enum(['C', 'G']),
    finish: burst.end,
    micros: z.int().min(1000).max(999999999000).multipleOf(1000),
  }),
})

function decodeNode(raw: unknown): z.input<typeof contract.sources.bursts.row> {
  const { node, key, postedAt, active, ownerId, meter } = nodeSchema.parse(raw)
  return {
    eid: node,
    job: key[0],
    version: key[1],
    posted: postedAt,
    state: active ? 'live' : 'void',
    tenant: String(ownerId).padStart(4, '0'),
    tier: meter.engine === 'C' ? 'CPU' : 'GPU',
    end: meter.finish,
    millis: meter.micros / 1000,
  }
}

const querySchema = z.strictObject({
  event_id: pass.eid,
  pass_id: pass.pass,
  revision: z.string().regex(/^[1-9][0-9]{0,8}$/),
  written: pass.posted,
  status: z.enum(['I', 'X']),
  bill_to: pass.tenant,
  engine: z.enum(['c', 'g', '*']),
  from_sec: pass.start,
  length_sec: z.int().min(1).max(999999999),
  capacity: z.string().regex(/^(?:0|[1-9][0-9]{0,8})cr$/),
})

function decodeQuery(raw: unknown): z.input<typeof contract.sources.passes.row> {
  const row = querySchema.parse(raw)
  return {
    eid: row.event_id,
    pass: row.pass_id,
    version: Number(row.revision),
    posted: row.written,
    state: row.status === 'I' ? 'live' : 'void',
    tenant: row.bill_to,
    tier: row.engine === '*' ? 'ALL' : row.engine === 'c' ? 'CPU' : 'GPU',
    start: row.from_sec,
    stop: row.from_sec + row.length_sec,
    credits: Number(row.capacity.slice(0, -2)),
  }
}

export const feeds = [
  ...provider(contract, 'bursts', 'open_nodes', 'strand-5',
    { 'strand-3': { history: 'latest' } }, decodeNode),
  ...provider(contract, 'passes', 'read_query', 'delta-2',
    { 'delta-8': { subject: 'wallet' } }, decodeQuery),
]
