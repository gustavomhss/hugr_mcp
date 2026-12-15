import { z } from 'zod'
import type { Rows } from './contract.js'

const receipt = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
const total = z.number().int().nonnegative()
const decision = z.strictObject({
  alert: receipt,
  rescuedValue: total,
  saved: total,
  changes: z.array(z.strictObject({
    load: receipt,
    before: z.union([receipt, z.literal('')]),
    after: receipt,
  })),
})
export const output = z.strictObject({ decisions: z.array(decision) })

type Alert = Rows['alerts'][number]
type Train = Rows['trains'][number]
type Option = { train: Train, arrival: number }

function winners<R extends { port: string, posted: number, rev: number }>(
  rows: R[], at: number, label: (row: R) => string,
): R[] {
  const latest = new Map<string, R>()
  for (const row of rows) {
    if (row.posted > at) continue
    const key = JSON.stringify([row.port, label(row)])
    const previous = latest.get(key)
    if (!previous || row.rev > previous.rev) latest.set(key, row)
  }
  return Array.from(latest.values())
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function earlier(a: Option, b: Option | undefined): boolean {
  return !b || (a.arrival - b.arrival || a.train.gate - b.train.gate ||
    compare(a.train.run, b.train.run)) < 0
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const loads = winners(data.loads, at, row => row.box)
    .filter(row => row.state === 'booked')
    .sort((a, b) => compare(a.port, b.port) || compare(a.box, b.box))
  const alerts = winners(data.alerts, at, row => row.bulletin)
    .filter(row => row.state === 'issued')
  const results = new Map<Alert, z.infer<typeof decision>>()
  for (const alert of alerts) {
    results.set(alert, { alert: alert.receipt, rescuedValue: 0, saved: 0, changes: [] })
  }

  const trains = winners(data.trains, at, row => row.run)
    .filter(train => train.state === 'listed' && train.gate >= at && train.slots > 0)
    .map(train => {
      const covering = alerts.filter(alert =>
        alert.port === train.port && (alert.target === '*' || alert.target === train.run) &&
        alert.start <= train.gate && train.gate < alert.end)
      // Keep the deficit so removing a loss only restores actual capacity.
      const balance = covering.reduce((slots, alert) => slots - alert.loss, train.slots)
      const arrival = covering.reduce((eta, alert) => eta + alert.delay, train.eta)
      return { train, covering, balance, arrival }
    })

  for (const load of loads) {
    const candidates = trains.filter(({ train }) => train.port === load.port &&
      train.dest === load.dest && train.gate >= load.ready && train.eta <= load.due)
    let before: Option | undefined
    for (const option of candidates) {
      if (option.balance > 0 && option.arrival <= load.due && earlier(option, before)) {
        before = option
      }
    }

    // Only covered trains can offer a rescue or beat the baseline arrival.
    const improved = new Map<Alert, Option>()
    for (const { train, covering, balance, arrival } of candidates) {
      for (const alert of covering) {
        if (balance + alert.loss <= 0) continue
        const after = { train, arrival: arrival - alert.delay }
        if (after.arrival > load.due || (before && after.arrival >= before.arrival)) continue
        if (earlier(after, improved.get(alert))) improved.set(alert, after)
      }
    }
    for (const [alert, after] of improved) {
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

  const decisions = Array.from(results.entries())
    .sort(([a, left], [b, right]) => right.rescuedValue - left.rescuedValue ||
      right.saved - left.saved || compare(a.port, b.port) || compare(a.bulletin, b.bulletin))
    .map(([, result]) => result)
  return { decisions }
}
