import { define, source, z } from './sdk.js'

const token = z.string().regex(/^[A-Z][A-Z0-9]{0,15}$/)
const amount = z.int().min(0).max(999999999)
const positive = amount.min(1)
const requestSchema = z.strictObject({
  asOf: amount,
  requests: z.array(token).min(1).refine((jobs: string[]) => new Set(jobs).size === jobs.length),
})

const revision = {
  eid: token,
  version: positive,
  posted: amount,
  state: z.enum(['live', 'void']),
  tenant: z.string().regex(/^[0-9]{4}$/),
}
const burst = z.strictObject({
  ...revision,
  job: token,
  tier: z.enum(['CPU', 'GPU']),
  end: amount,
  millis: positive,
})
const pass = z.strictObject({
  ...revision,
  pass: token,
  tier: z.enum(['CPU', 'GPU', 'ALL']),
  start: amount,
  stop: amount,
  credits: amount,
}).refine((row: { start: number, stop: number }) => row.start < row.stop)

const decision = z.strictObject({
  job: token,
  status: z.enum(['missing', 'withdrawn', 'pending', 'offset', 'short', 'uncovered']),
  cost: amount,
  using: token.nullable(),
  evidence: z.array(token),
})
const output = z.strictObject({ decisions: z.array(decision).min(1) })

type Burst = z.infer<typeof burst>
type Pass = z.infer<typeof pass>
type Decision = z.infer<typeof decision>

function latest<T extends { posted: number, version: number }>(
  rows: T[], asOf: number, id: (row: T) => string,
): Map<string, T> {
  const result = new Map<string, T>()
  for (const row of rows) {
    if (row.posted > asOf) continue
    const key = id(row)
    const current = result.get(key)
    if (!current || row.version > current.version) result.set(key, row)
  }
  return result
}

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function decide(rows: { bursts: Burst[], passes: Pass[] }, input: z.infer<typeof requestSchema>) {
  const { asOf, requests } = input
  const jobs = latest(rows.bursts, asOf, (row: Burst) => row.job)
  const grants = latest(rows.passes, asOf, (row: Pass) => row.pass)
  // Filtering this ordered list for a job preserves its candidate order.
  const available = [...grants.values()]
    .filter((p: Pass) => p.state === 'live')
    .sort((a: Pass, b: Pass) => a.stop - b.stop ||
      Number(a.tier === 'ALL') - Number(b.tier === 'ALL') || compareId(a.pass, b.pass))
    .map((p: Pass) => ({ ...p, remaining: p.credits }))

  const ready: Burst[] = []
  const results = new Map<string, Decision>()
  for (const job of requests) {
    const row = jobs.get(job)
    if (row && row.state === 'live' && row.end <= asOf) {
      ready.push(row)
      continue
    }
    results.set(job, {
      job,
      status: !row ? 'missing' : row.state === 'void' ? 'withdrawn' : 'pending',
      cost: 0,
      using: null,
      evidence: row ? [row.eid] : [],
    })
  }

  ready.sort((a: Burst, b: Burst) => a.end - b.end || compareId(a.job, b.job))
  for (const row of ready) {
    const cost = Math.ceil(row.millis * (row.tier === 'GPU' ? 3 : 1) / 1000)
    const evidence = [row.eid]
    let using: string | null = null
    for (const p of available) {
      if (p.tenant !== row.tenant || (p.tier !== 'ALL' && p.tier !== row.tier) ||
          row.end < p.start || row.end >= p.stop) continue
      evidence.push(p.eid)
      if (using === null && p.remaining >= cost) {
        p.remaining -= cost
        using = p.eid
      }
    }
    results.set(row.job, {
      job: row.job,
      status: using !== null ? 'offset' : evidence.length > 1 ? 'short' : 'uncovered',
      cost, using, evidence,
    })
  }
  return { decisions: requests.map((job: string) => results.get(job)!) }
}

export const contract = define('edge/offset@1', requestSchema, {
  bursts: source(
    { subject: 'job', history: 'revisions', meter: 'elapsed' },
    burst, (row: Burst) => [row.eid, `${row.job}#${row.version}`],
  ),
  passes: source(
    { subject: 'pass', history: 'revisions', balance: 'issued' },
    pass, (row: Pass) => [row.eid, `${row.pass}#${row.version}`],
  ),
}, output, decide)
