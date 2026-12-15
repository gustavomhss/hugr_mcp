import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const { requests, routes, pools } = contract.sources
const job = requests.row.shape
const edge = routes.row.shape
const fleet = pools.row.shape

const journalRow = z.strictObject({
  key: z.strictObject({ account: job.tenant, service: job.job }),
  revision: z.tuple([job.event, job.at, job.receipt]),
  source: job.home,
  class: z.enum(['urgent', 'normal']),
  intent: z.enum(['move', 'stop']),
  microcores: z.int().multipleOf(1000),
  maxMs: job.limit,
})

function decodeJournal(raw: unknown): z.input<typeof requests.row> {
  const row = journalRow.parse(raw)
  const [event, at, receipt] = row.revision
  return {
    event, at, receipt, tenant: row.key.account, job: row.key.service, home: row.source,
    tier: row.class === 'urgent' ? 'P1' : 'P2',
    state: row.intent === 'move' ? 'RUN' : 'HOLD',
    need: job.need.parse(row.microcores / 1000), limit: row.maxMs,
  }
}

const auditRow = z.strictObject({
  row: edge.event,
  posting: edge.receipt,
  valid: edge.at,
  path: z.tuple([edge.tenant, edge.region, edge.pool]),
  denied: z.boolean(),
  metrics: z.tuple([edge.delay, z.string().regex(/^(?:0|[1-9]\d*)\.\d{2}%$/)]),
})

function decodeAudit(raw: unknown): z.input<typeof routes.row> {
  const row = auditRow.parse(raw)
  const [tenant, region, pool] = row.path
  const [delay, percent] = row.metrics
  const extra = edge.extra.parse(Number(percent.slice(0, -1).replace('.', '')))
  return {
    event: row.row, receipt: row.posting, at: row.valid, tenant, region, pool,
    state: row.denied ? 'BLOCK' : 'ALLOW', delay, extra,
  }
}

const fleetRow = z.strictObject({
  record: z.tuple([fleet.receipt, fleet.event]),
  when: fleet.at,
  location: z.strictObject({ region: fleet.region, rack: fleet.pool }),
  status: z.enum(['ready', 'evacuating']),
  milli: fleet.spare,
})

function decodeFleet(raw: unknown): z.input<typeof pools.row> {
  const row = fleetRow.parse(raw)
  const [receipt, event] = row.record
  return {
    event, receipt, at: row.when, region: row.location.region, pool: row.location.rack,
    state: row.status === 'ready' ? 'OPEN' : 'DRAIN', spare: row.milli,
  }
}

export const feeds = [
  ...provider(contract, 'requests', 'open_nodes', 'work-journal',
    { 'work-pods': { cpu: 'per_replica' } }, decodeJournal),
  ...provider(contract, 'routes', 'read_query', 'edge-audit',
    { 'edge-site': { scope: 'regional_default' } }, decodeAudit),
  ...provider(contract, 'pools', 'read_text_file', 'fleet-changes',
    { 'fleet-live': { history: 'open_only' } }, decodeFleet),
]
