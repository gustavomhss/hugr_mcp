import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const { requests, routes, pools } = contract.sources
const timestamp = z.int().min(0).max(4_000_000_000_000).multipleOf(1000)
const text = z.string()

const ledger = z.strictObject({
  id: text, ack: text, ts: timestamp, owner: z.tuple([text, text]), from: text,
  priority: z.union([z.literal(1), z.literal(2)]), paused: z.boolean(),
  cpu: z.string().regex(/^[1-9][0-9]{0,6}m$/), rtt: z.int(),
})
const policy = z.strictObject({
  commit: z.tuple([text, text, timestamp]), account: text,
  to: z.strictObject({ site: text, name: text }), access: z.enum(['yes', 'no']),
  micros: z.int().min(0).max(100_000_000).multipleOf(1000), tax: z.int(),
})
const headroom = z.strictObject({
  node: z.tuple([text, text]), change: z.strictObject({ ref: text, ticket: text, ts: timestamp }),
  mode: z.union([z.literal(1), z.literal(0)]),
  free: z.tuple([z.int().min(0).max(10_000), z.int().min(0).max(999)]),
})

function decodeRequest(raw: unknown): z.input<typeof requests.row> {
  const r = ledger.parse(raw)
  const [tenant, job] = r.owner
  return {
    event: r.id, receipt: r.ack, at: r.ts / 1000, tenant, job, home: r.from,
    tier: r.priority === 1 ? 'P1' : 'P2', state: r.paused ? 'HOLD' : 'RUN',
    need: Number(r.cpu.slice(0, -1)), limit: r.rtt,
  }
}

function decodeRoute(raw: unknown): z.input<typeof routes.row> {
  const r = policy.parse(raw)
  const [event, receipt, ts] = r.commit
  return {
    event, receipt, at: ts / 1000, tenant: r.account, region: r.to.site, pool: r.to.name,
    state: r.access === 'yes' ? 'ALLOW' : 'BLOCK', delay: r.micros / 1000, extra: r.tax,
  }
}

function decodePool(raw: unknown): z.input<typeof pools.row> {
  const r = headroom.parse(raw)
  const [region, pool] = r.node
  const [cores, remainder] = r.free
  return {
    event: r.change.ref, receipt: r.change.ticket, at: r.change.ts / 1000,
    region, pool, state: r.mode === 1 ? 'OPEN' : 'DRAIN', spare: cores * 1000 + remainder,
  }
}

export const feeds = [
  ...provider(contract, 'requests', 'read_text_file', 'rq-ledger',
    { 'rq-active': { history: 'running_only' } }, decodeRequest),
  ...provider(contract, 'routes', 'git_show', 'rt-policy',
    { 'rt-ping': { delay: 'one_way' } }, decodeRoute),
  ...provider(contract, 'pools', 'open_nodes', 'cp-headroom',
    { 'cp-size': { cpu: 'installed' } }, decodePool),
]
