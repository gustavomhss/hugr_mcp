import {define, source, z} from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9:_-]+$/)
const tick = z.int().min(0).max(1_000_000)
const minute = z.int().min(0).max(1440)
const input = z.strictObject({asOf: tick, allowAlt: z.boolean()})
const history = {event: id, site: id, tick, ref: id}

const orderRow = z.strictObject({
  ...history, job: id, part: id, ready: minute, due: minute,
  tier: z.enum(['rush', 'normal']), state: z.enum(['live', 'void']),
}).refine(row => row.ready < row.due)

const routeRow = z.strictObject({
  ...history, part: id, model: id, seconds: z.int().min(1).max(86400),
  mode: z.enum(['main', 'alt', 'off']),
})

const slotRow = z.strictObject({
  ...history, press: id, slot: id, model: id, open: minute, close: minute,
  speed: z.int().min(1).max(400), state: z.enum(['free', 'hold']),
}).refine(row => row.open < row.close)

const sources = {
  orders: source(
    {scope: 'site_job', history: 'including_void', due: 'inclusive_finish'},
    orderRow, {event: ['event'], business: ['site', 'job', 'tick'], ref: ['ref']},
  ),
  routes: source(
    {scope: 'site_part_model', history: 'including_off', duration: 'nominal_seconds'},
    routeRow, {event: ['event'], business: ['site', 'part', 'model', 'tick'], ref: ['ref']},
  ),
  slots: source(
    {scope: 'site_press_slot', history: 'including_hold', speed: 'percent_of_nominal'},
    slotRow, {event: ['event'], business: ['site', 'press', 'slot', 'tick'], ref: ['ref']},
  ),
}

const decision = z.union([
  z.strictObject({
    order: id, status: z.literal('BOOK'), route: id, slot: id, start: minute, finish: minute,
  }),
  z.strictObject({
    order: id, status: z.enum(['VOID', 'NO_ROUTE', 'NO_FIT', 'BUMPED']),
    route: z.null(), slot: z.null(), start: z.null(), finish: z.null(),
  }),
])
const output = z.strictObject({decisions: z.array(decision)})

type Order = z.output<typeof orderRow>
type Route = z.output<typeof routeRow>
type Slot = z.output<typeof slotRow>
type Decision = z.input<typeof decision>
type Rows = {orders: Order[], routes: Route[], slots: Slot[]}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

// Sort a copy, newest first inside each identity. State filters apply only afterwards.
function latest<T extends {tick: number}>(
  rows: T[], asOf: number, byIdentity: (a: T, b: T) => number,
): T[] {
  return rows.filter(row => row.tick <= asOf)
    .sort((a, b) => byIdentity(a, b) || b.tick - a.tick)
    .filter((row, index, all) => index === 0 || byIdentity(all[index - 1]!, row) !== 0)
}

function group<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const name = key(row)
    const list = groups.get(name)
    if (list) list.push(row)
    else groups.set(name, [row])
  }
  return groups
}

type Run = {
  route: Route
  slot: Slot
  start: number
  finish: number
  bit: bigint
  blocks: bigint
}
type Job = {order: Order, runs: Run[], mask: bigint, omitted: Decision}
type Plan = {
  rush: number
  booked: number
  alt: number
  finishSum: number
  previous?: Plan
  choice?: Decision
}

function better(a: Plan, b: Plan): boolean {
  if (a.rush !== b.rush) return a.rush > b.rush
  if (a.booked !== b.booked) return a.booked > b.booked
  if (a.alt !== b.alt) return a.alt < b.alt
  return a.finishSum < b.finishSum
}

function optimize(jobs: Job[]): Decision[] {
  // A state lists only blocked future runs. Equal states have identical
  // continuations, so we retain the best prefix for each one.
  let states = new Map<bigint, Plan>([[0n, {rush: 0, booked: 0, alt: 0, finishSum: 0}]])
  for (const {order, runs, mask, omitted} of jobs) {
    const next = new Map<bigint, Plan>()
    const options = [...runs, null]
    for (const [blocked, plan] of states) {
      for (const run of options) {
        if (run && (blocked & run.bit) !== 0n) continue
        const remaining = (blocked & ~mask) | (run?.blocks ?? 0n)
        const candidate: Plan = {
          rush: plan.rush + (run && order.tier === 'rush' ? 1 : 0),
          booked: plan.booked + (run ? 1 : 0),
          alt: plan.alt + (run?.route.mode === 'alt' ? 1 : 0),
          finishSum: plan.finishSum + (run?.finish ?? 0),
          previous: plan,
          choice: run ? {
            order: order.event, status: 'BOOK', route: run.route.event, slot: run.slot.event,
            start: run.start, finish: run.finish,
          } : omitted,
        }
        const prior = next.get(remaining)
        if (prior && !better(candidate, prior)) continue
        // Prefixes and options traverse tuple order, with omission last.
        // Reinsert improvements at the end to preserve that order for ties.
        next.delete(remaining)
        next.set(remaining, candidate)
      }
    }
    states = next
  }
  const decisions: Decision[] = []
  let plan = states.get(0n)
  while (plan?.choice) {
    decisions.push(plan.choice)
    plan = plan.previous
  }
  return decisions.reverse()
}

function planSite(orders: Order[], routes: Route[], slots: Slot[]): Decision[] {
  const byPart = group(routes, r => r.part)
  const byModel = group(slots, s => s.model)
  const byPress = new Map<string, Run[]>()
  const jobs: Job[] = []
  let bit = 1n
  for (const order of orders) {
    const permitted = order.state === 'void' ? [] : byPart.get(order.part) ?? []
    const runs: Run[] = []
    let mask = 0n
    for (const route of permitted) {
      for (const slot of byModel.get(route.model) ?? []) {
        const start = Math.max(order.ready, slot.open)
        const finish = start + Math.ceil(route.seconds * 100 / (60 * slot.speed))
        if (finish > order.due || finish > slot.close) continue
        const run = {route, slot, start, finish, bit, blocks: 0n}
        for (const earlier of byPress.get(slot.press) ?? []) {
          if (earlier.slot.event === slot.event ||
              (earlier.start < finish && start < earlier.finish)) {
            earlier.blocks |= bit
          }
        }
        runs.push(run)
        mask |= bit
        bit <<= 1n
      }
    }
    // Only a later order can be blocked by this one.
    for (const run of runs) {
      const press = run.slot.press
      const list = byPress.get(press)
      if (list) list.push(run)
      else byPress.set(press, [run])
    }
    runs.sort((a, b) => compare(a.route.event, b.route.event) || compare(a.slot.event, b.slot.event))
    const omitted: Decision = {
      order: order.event,
      status: order.state === 'void' ? 'VOID' : !permitted.length ? 'NO_ROUTE'
        : !runs.length ? 'NO_FIT' : 'BUMPED',
      route: null, slot: null, start: null, finish: null,
    }
    jobs.push({order, runs, mask, omitted})
  }
  return optimize(jobs)
}

function decide(rows: Rows, {asOf, allowAlt}: z.output<typeof input>): z.input<typeof output> {
  const orders = latest(rows.orders, asOf, (a, b) =>
    compare(a.site, b.site) || compare(a.job, b.job))
  const routes = latest(rows.routes, asOf, (a, b) =>
    compare(a.site, b.site) || compare(a.part, b.part) || compare(a.model, b.model))
    .filter(r => r.mode === 'main' || (allowAlt && r.mode === 'alt'))
  const slots = latest(rows.slots, asOf, (a, b) =>
    compare(a.site, b.site) || compare(a.press, b.press) || compare(a.slot, b.slot))
    .filter(s => s.state === 'free')

  // Sites share no resources. All four scores add across sites, and the
  // final tie-break concatenates their decisions in ascending site order.
  const siteRoutes = group(routes, r => r.site)
  const siteSlots = group(slots, s => s.site)
  const decisions: Decision[] = []
  for (const [site, jobs] of group(orders, o => o.site)) {
    for (const choice of planSite(jobs, siteRoutes.get(site) ?? [], siteSlots.get(site) ?? [])) {
      decisions.push(choice)
    }
  }
  return {decisions}
}

export const contract = define('forge/press@1', input, sources, output, decide)
