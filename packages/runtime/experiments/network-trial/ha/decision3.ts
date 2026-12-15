import type { Rows } from './contract.js'
import { z } from 'zod'

const receipt = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
const decision = z.strictObject({
  alert: receipt,
  rescuedValue: z.int().nonnegative(),
  saved: z.int().nonnegative(),
  changes: z.array(z.strictObject({
    load: receipt,
    before: z.union([receipt, z.literal('')]),
    after: receipt,
  })),
})
export const output = z.strictObject({ decisions: z.array(decision) })

type Train = Rows['trains'][number]
type Alert = Rows['alerts'][number]
type Option = { train: Train, arrival: number }

function snapshot<R extends { port: string, posted: number, rev: number }>(
  rows: R[], at: number, identity: (row: R) => string,
): R[] {
  const ports = new Map<string, Map<string, R>>()
  for (const row of rows) {
    if (row.posted > at) continue
    let winners = ports.get(row.port)
    if (!winners) {
      winners = new Map<string, R>()
      ports.set(row.port, winners)
    }
    const key = identity(row)
    const current = winners.get(key)
    if (!current || current.rev < row.rev) winners.set(key, row)
  }
  return Array.from(ports.values()).flatMap(winners => Array.from(winners.values()))
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function earliest(previous: Option | undefined, candidate: Option): Option {
  if (!previous) return candidate
  const order = candidate.arrival - previous.arrival
    || candidate.train.gate - previous.train.gate
    || compare(candidate.train.run, previous.train.run)
  return order < 0 ? candidate : previous
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const { at } = input
  const loads = snapshot(data.loads, at, row => row.box)
    .filter(row => row.state === 'booked')
    .sort((a, b) => compare(a.port, b.port) || compare(a.box, b.box))
  const alerts = snapshot(data.alerts, at, row => row.bulletin)
    .filter(row => row.state === 'issued')
  const results = new Map<Alert, z.output<typeof decision>>()
  for (const alert of alerts) {
    results.set(alert, { alert: alert.receipt, rescuedValue: 0, saved: 0, changes: [] })
  }

  const trains = snapshot(data.trains, at, row => row.run)
    .filter(row => row.state === 'listed' && row.gate >= at && row.slots > 0)
    .map(train => {
      const covering = alerts.filter(alert =>
        alert.port === train.port && (alert.target === '*' || alert.target === train.run)
        && alert.start <= train.gate && train.gate < alert.end)
      // Keep the full deficit so removing just one loss may still leave no slots.
      const balance = train.slots - covering.reduce((sum, alert) => sum + alert.loss, 0)
      const arrival = train.eta + covering.reduce((sum, alert) => sum + alert.delay, 0)
      return { train, covering, balance, arrival }
    })

  for (const load of loads) {
    let before: Option | undefined
    const alternatives = new Map<Alert, Option>()
    for (const { train, covering, balance, arrival } of trains) {
      if (train.port !== load.port || train.dest !== load.dest || train.gate < load.ready) continue
      if (balance > 0 && arrival <= load.due) before = earliest(before, { train, arrival })

      // Only covered trains can rescue a load or strictly improve its arrival.
      for (const alert of covering) {
        const revised = arrival - alert.delay
        if (balance + alert.loss <= 0 || revised > load.due) continue
        alternatives.set(alert, earliest(alternatives.get(alert), { train, arrival: revised }))
      }
    }
    for (const [alert, after] of alternatives) {
      if (before && after.arrival >= before.arrival) continue
      const result = results.get(alert)!
      if (before) result.saved += before.arrival - after.arrival
      else result.rescuedValue += load.value
      result.changes.push({
        load: load.receipt,
        before: before?.train.receipt ?? '',
        after: after.train.receipt,
      })
    }
  }

  const ranked = Array.from(results.entries()).sort(([a, left], [b, right]) =>
    right.rescuedValue - left.rescuedValue || right.saved - left.saved
    || compare(a.port, b.port) || compare(a.bulletin, b.bulletin))
  return { decisions: ranked.map(([, result]) => result) }
}
