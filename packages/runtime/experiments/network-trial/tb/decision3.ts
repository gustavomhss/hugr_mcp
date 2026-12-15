import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const reference = z.union([id, z.literal('~')])

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    withdraw: id,
    changes: z.array(z.tuple([id, reference, reference])),
    lost: z.int(),
    delta: z.int(),
  })),
})

type Licence = Rows['licences'][number]

function winners<R extends { filed: number, rev: number, state: 'on' | 'off' }>(
  rows: R[], at: number, key: (row: R) => string,
): R[] {
  const latest = new Map<string, R>()
  for (const row of rows) {
    if (row.filed > at) continue
    const identity = key(row)
    const prior = latest.get(identity)
    if (!prior || row.rev > prior.rev) latest.set(identity, row)
  }
  return [...latest.values()].filter(row => row.state === 'on')
}

function byEvent(a: { event: string }, b: { event: string }): number {
  return a.event < b.event ? -1 : a.event > b.event ? 1 : 0
}

function scope(row: { song: string, area: string }): string {
  return JSON.stringify([row.song, row.area])
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const issuers = new Map<string, string>()
  for (const mandate of winners(data.mandates, at, scope)) {
    issuers.set(scope(mandate), mandate.issuer)
  }
  const licences = winners(data.licences, at, l => JSON.stringify([l.issuer, l.permit]))
    .sort(byEvent)
  // For any one play, every candidate has the same positive minute multiplier.
  const cheapestFirst = [...licences].sort((a, b) => a.rate - b.rate || byEvent(a, b))
  const plays = winners(data.plays, at, p => JSON.stringify([p.station, p.spin]))
    .filter(p => p.aired <= at)
    .sort((a, b) => a.aired - b.aired || byEvent(a, b))
    .map(play => {
      const issuer = issuers.get(scope(play))
      const candidates = cheapestFirst.filter(l =>
        l.issuer === issuer && l.area === play.area &&
        (l.song === '*' || l.song === play.song) &&
        (l.station === '*' || l.station === play.station) &&
        l.start <= play.aired && play.aired < l.end)
      return { play, candidates, minutes: Math.ceil(play.seconds / 60) }
    })

  function allocate(withdrawn?: Licence) {
    const used = new Map<Licence, number>()
    return plays.map(({ candidates }) => {
      const choice = candidates.find(l => l !== withdrawn && (used.get(l) ?? 0) < l.slots)
      if (choice) used.set(choice, (used.get(choice) ?? 0) + 1)
      return choice
    })
  }

  const baseline = allocate()
  const assigned = new Set(baseline)
  const decisions = licences.map(licence => {
    const changes: [string, string, string][] = []
    let lost = 0
    let delta = 0
    if (assigned.has(licence)) {
      const revised = allocate(licence)
      plays.forEach(({ play, minutes }, index) => {
        const before = baseline[index]
        const after = revised[index]
        if (before === after) return
        changes.push([play.event, before?.event ?? '~', after?.event ?? '~'])
        lost += (before ? play.seconds : 0) - (after ? play.seconds : 0)
        delta += ((after?.rate ?? 0) - (before?.rate ?? 0)) * minutes
      })
    }
    return { withdraw: licence.event, changes, lost, delta }
  })
  return { decisions }
}
