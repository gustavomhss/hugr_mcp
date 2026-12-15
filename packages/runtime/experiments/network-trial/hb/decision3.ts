import type { Rows } from './contract.js'
import { z } from 'zod'

const event = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const reference = z.union([event, z.literal('~')])

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    withdraw: event,
    changes: z.array(z.tuple([event, reference, reference])),
    lost: z.int(),
    delta: z.int(),
  })),
})

type Decision = z.infer<typeof output>['decisions'][number]

function winners<R extends { filed: number, rev: number, state: string }>(
  rows: R[], at: number, identity: (row: R) => [string, string],
): R[] {
  const latest = new Map<string, Map<string, R>>()
  for (const row of rows) {
    if (row.filed > at) continue
    const [first, second] = identity(row)
    let group = latest.get(first)
    if (!group) {
      group = new Map<string, R>()
      latest.set(first, group)
    }
    const prior = group.get(second)
    if (!prior || row.rev > prior.rev) group.set(second, row)
  }
  const active: R[] = []
  for (const group of latest.values()) {
    for (const row of group.values()) {
      if (row.state === 'on') active.push(row)
    }
  }
  return active
}

function byEvent(a: { event: string }, b: { event: string }): number {
  return a.event < b.event ? -1 : a.event > b.event ? 1 : 0
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const mandates = winners(data.mandates, at, m => [m.song, m.area])
  const licences = winners(data.licences, at, l => [l.issuer, l.permit]).sort(byEvent)
  const plays = winners(data.plays, at, p => [p.station, p.spin])
    .filter(p => p.aired <= at)
    .sort((a, b) => a.aired - b.aired || byEvent(a, b))

  // The started-minute multiplier is the same for all offers on a play.
  const offers = [...licences].sort((a, b) => a.rate - b.rate || byEvent(a, b))
  const schedule = plays.map(play => {
    const issuer = mandates.find(m => m.song === play.song && m.area === play.area)?.issuer
    const candidates = offers.filter(l =>
      l.issuer === issuer && l.area === play.area &&
      (l.song === '*' || l.song === play.song) &&
      (l.station === '*' || l.station === play.station) &&
      l.start <= play.aired && play.aired < l.end
    )
    return { play, candidates, minutes: Math.ceil(play.seconds / 60) }
  })

  function allocate(withdraw?: string) {
    const used = new Map<string, number>()
    const assignments = new Map<string, string>()
    let covered = 0
    let cost = 0
    for (const { play, candidates, minutes } of schedule) {
      const chosen = candidates.find(l =>
        l.event !== withdraw && (used.get(l.event) ?? 0) < l.slots
      )
      if (!chosen) continue
      used.set(chosen.event, (used.get(chosen.event) ?? 0) + 1)
      assignments.set(play.event, chosen.event)
      covered += play.seconds
      cost += minutes * chosen.rate
    }
    return { used, assignments, covered, cost }
  }

  const baseline = allocate()
  const decisions = licences.map(({ event: withdraw }): Decision => {
    const changes: Decision['changes'] = []
    // Removing an unused offer leaves every greedy choice unchanged.
    if (!baseline.used.has(withdraw)) return { withdraw, changes, lost: 0, delta: 0 }
    const next = allocate(withdraw)
    for (const play of plays) {
      const before = baseline.assignments.get(play.event) ?? '~'
      const after = next.assignments.get(play.event) ?? '~'
      if (before !== after) changes.push([play.event, before, after])
    }
    return { withdraw, changes, lost: baseline.covered - next.covered, delta: next.cost - baseline.cost }
  })
  return { decisions }
}
