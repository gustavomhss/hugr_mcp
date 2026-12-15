import { define, source, z } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9_:-]{1,40}$/)
const time = z.int().min(0).max(4_000_000_000)
const latency = z.int().min(0).max(100_000)
const target = { tenant: id, job: id }
const change = { event: id, receipt: id, at: time }
const destination = { region: id, pool: id }

const input = z.strictObject({
  at: time,
  targets: z.array(z.strictObject(target)).min(1).max(8).refine(items =>
    items.every((item, i) => items.findIndex(other =>
      other.tenant === item.tenant && other.job === item.job) === i),
    'Duplicate tenant and job'),
})

const requests = source(
  { scope: 'tenant_job', history: 'including_holds', cpu: 'whole_job' },
  z.strictObject({
    ...change, ...target, home: id, tier: z.enum(['P1', 'P2']),
    state: z.enum(['RUN', 'HOLD']), need: z.int().min(1).max(1_000_000), limit: latency,
  }),
  { event: ['event'], history: ['tenant', 'job', 'at'], receipt: ['receipt'] },
)
const routes = source(
  { scope: 'tenant_destination', history: 'including_blocks', delay: 'round_trip' },
  z.strictObject({
    ...change, tenant: id, ...destination, state: z.enum(['ALLOW', 'BLOCK']),
    delay: latency, extra: z.int().min(0).max(10_000),
  }),
  { event: ['event'], history: ['tenant', 'region', 'pool', 'at'], receipt: ['receipt'] },
)
const pools = source(
  { scope: 'regional_pool', history: 'including_drains', cpu: 'net_spare' },
  z.strictObject({
    ...change, ...destination, state: z.enum(['OPEN', 'DRAIN']),
    spare: z.int().min(0).max(10_000_000),
  }),
  { event: ['event'], history: ['region', 'pool', 'at'], receipt: ['receipt'] },
)

const placed = z.strictObject({
  ...target, status: z.literal('PLACED'), request: id, ...destination,
  route: id, capacity: id, charged: z.int().min(1).max(2_000_000),
})
const unplaced = {
  ...target, region: z.null(), pool: z.null(), route: z.null(), capacity: z.null(),
  charged: z.literal(0),
}
const decision = z.union([
  placed,
  z.strictObject({ ...unplaced, status: z.literal('MISSING'), request: z.null() }),
  z.strictObject({
    ...unplaced, status: z.enum(['HELD', 'UNREACHABLE', 'OVERSIZE', 'DEFERRED']), request: id,
  }),
])
const output = z.strictObject({ decisions: z.array(decision).min(1).max(8) })

type Pool = z.output<typeof pools.row>
type Placement = z.output<typeof placed>
type Decision = z.output<typeof decision>

function latest<T extends { at: number }>(
  rows: T[], at: number, key: (row: T) => [string, string],
): Map<string, Map<string, T>> {
  const result = new Map<string, Map<string, T>>()
  for (const row of rows) {
    if (row.at > at) continue
    const [a, b] = key(row)
    let group = result.get(a)
    if (!group) result.set(a, group = new Map<string, T>())
    const previous = group.get(b)
    if (!previous || previous.at < row.at) group.set(b, row)
  }
  return result
}

type Option = { index: number, tier: 'P1' | 'P2', delay: number, placement: Placement }
type Plan = {
  mask: number
  p1: number
  p2: number
  charged: number
  delay: number
  assignments: (Placement | null)[]
}

function better(a: Plan, b: Plan): boolean {
  if (a.p1 !== b.p1) return a.p1 > b.p1
  if (a.p2 !== b.p2) return a.p2 > b.p2
  if (a.charged !== b.charged) return a.charged < b.charged
  if (a.delay !== b.delay) return a.delay < b.delay
  for (let i = 0; i < a.assignments.length; i++) {
    const x = a.assignments[i]
    const y = b.assignments[i]
    if (!x || !y) {
      if (x !== y) return !!x
      continue
    }
    if (x.region !== y.region) return x.region < y.region
    if (x.pool !== y.pool) return x.pool < y.pool
  }
  return false
}

// Once a pool is processed, future choices depend only on which jobs are
// placed. Keep the best prefix for each of at most 256 such subsets.
function optimize(count: number, byPool: Map<Pool, Option[]>): Plan {
  const empty: Plan = {
    mask: 0, p1: 0, p2: 0, charged: 0, delay: 0, assignments: Array(count).fill(null),
  }
  let plans = new Map<number, Plan>([[0, empty]])
  for (const [pool, options] of byPool) {
    const next = new Map(plans)
    function extend(plan: Plan, start: number, remaining: number): void {
      for (let i = start; i < options.length; i++) {
        const { index, tier, placement, delay } = options[i]!
        const bit = 1 << index
        if ((plan.mask & bit) || placement.charged > remaining) continue
        const candidate: Plan = {
          mask: plan.mask | bit,
          p1: plan.p1 + Number(tier === 'P1'),
          p2: plan.p2 + Number(tier === 'P2'),
          charged: plan.charged + placement.charged,
          delay: plan.delay + delay,
          assignments: plan.assignments.slice(),
        }
        candidate.assignments[index] = placement
        const incumbent = next.get(candidate.mask)
        if (!incumbent || better(candidate, incumbent)) next.set(candidate.mask, candidate)
        // Even a losing prefix may have used less of this particular pool.
        extend(candidate, i + 1, remaining - placement.charged)
      }
    }
    for (const plan of plans.values()) extend(plan, 0, pool.spare)
    plans = next
  }
  let best = empty
  for (const plan of plans.values()) if (better(plan, best)) best = plan
  return best
}

export const contract = define('rackshift/failover@1', input, { requests, routes, pools }, output,
  (rows, { at, targets }) => {
    const current = latest(rows.requests, at, r => [r.tenant, r.job])
    const capacity = latest(rows.pools, at, p => [p.region, p.pool])
    const byPool = new Map<Pool, Option[]>()
    const defaults = targets.map((item, index): Decision => {
      const blank = {
        ...item, region: null, pool: null, route: null, capacity: null, charged: 0 as const,
      }
      const request = current.get(item.tenant)?.get(item.job)
      if (!request) return { ...blank, status: 'MISSING', request: null }
      if (request.state === 'HOLD') return { ...blank, status: 'HELD', request: request.event }

      const policies = latest(rows.routes.filter(r => r.tenant === item.tenant), at,
        r => [r.region, r.pool])
      let reachable = false
      let fits = false
      for (const [region, group] of policies) {
        if (region === request.home) continue
        for (const [pool, route] of group) {
          if (route.state !== 'ALLOW' || route.delay > request.limit) continue
          const available = capacity.get(region)?.get(pool)
          if (available?.state !== 'OPEN') continue
          reachable = true
          const charged = Math.ceil(request.need * (10_000 + route.extra) / 10_000)
          if (charged > available.spare) continue
          fits = true
          const options = byPool.get(available) ?? []
          options.push({
            index, tier: request.tier, delay: route.delay,
            placement: {
              ...item, status: 'PLACED', request: request.event, region, pool,
              route: route.event, capacity: available.event, charged,
            },
          })
          byPool.set(available, options)
        }
      }
      const status = fits ? 'DEFERRED' : reachable ? 'OVERSIZE' : 'UNREACHABLE'
      return { ...blank, request: request.event, status }
    })
    const best = optimize(targets.length, byPool)
    return { decisions: defaults.map((fallback, i) => best.assignments[i] ?? fallback) }
  })
