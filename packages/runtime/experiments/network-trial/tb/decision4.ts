import type { Rows } from './contract.js'
import { z } from 'zod'

const event = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const reference = z.union([event, z.literal('~')])
const run = z.tuple([
  z.int().min(0).max(599),
  z.int().min(1).max(600),
  reference,
  reference,
  z.int().min(0).max(100_000),
])

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    play: event,
    runs: z.array(run).min(1).max(600),
    cents: z.int().min(0).max(6_000_000),
  })),
})

type Mandate = Rows['mandates'][number]
type Licence = Rows['licences'][number]
type Play = Rows['plays'][number]
type Period<R> = { row: R, from: number, until: number }
type Revision = { rev: number, filed: number, state: 'on' | 'off' }

const key = (a: string, b: string) => JSON.stringify([a, b])
const byEvent = (a: { event: string }, b: { event: string }) =>
  a.event < b.event ? -1 : a.event > b.event ? 1 : 0

// A revision wins from filing until the first filing of any higher revision,
// including cancellations and revisions that change the scope of a licence.
function* periods<R extends Revision>(
  rows: R[], identity: (row: R) => string, at: number,
): Generator<Period<R>> {
  const next = new Map<string, number>()
  for (const row of [...rows].sort((a, b) => b.rev - a.rev)) {
    const id = identity(row)
    const until = next.get(id) ?? at + 1
    if (row.filed >= until) continue
    next.set(id, row.filed)
    if (row.state === 'on') yield { row, from: row.filed, until }
  }
}

function index<R>(periods: Iterable<Period<R>>, scope: (row: R) => string) {
  const result = new Map<string, Period<R>[]>()
  for (const period of periods) {
    const id = scope(period.row)
    const group = result.get(id)
    if (group) group.push(period)
    else result.set(id, [period])
  }
  return result
}

function meter(
  play: Play, at: number, mandates: Period<Mandate>[], licences: Map<string, Period<Licence>[]>,
) {
  const stop = Math.min(at + 1, play.aired + play.seconds)
  const seconds = Array.from({ length: stop - play.aired }, (): {
    mandate?: string, licence?: Licence
  } => ({}))

  for (const mandate of mandates) {
    const from = Math.max(play.aired, mandate.from)
    const until = Math.min(stop, mandate.until)
    if (from >= until) continue
    for (let t = from; t < until; t++) seconds[t - play.aired]!.mandate = mandate.row.event

    // Candidates are in price and event order. Each second takes its first match.
    let remaining = until - from
    for (const candidate of licences.get(key(mandate.row.issuer, play.area)) ?? []) {
      const licence = candidate.row
      if (licence.song !== '*' && licence.song !== play.song) continue
      if (licence.station !== '*' && licence.station !== play.station) continue
      const start = Math.max(from, candidate.from, licence.start)
      const end = Math.min(until, candidate.until, licence.end)
      for (let t = start; t < end; t++) {
        const second = seconds[t - play.aired]!
        if (!second.licence) {
          second.licence = licence
          remaining--
        }
      }
      if (remaining === 0) break
    }
  }

  const runs: z.infer<typeof run>[] = []
  let cents = 0
  for (let offset = 0; offset < seconds.length;) {
    const { mandate, licence } = seconds[offset]!
    let end = offset + 1
    while (end < seconds.length && seconds[end]!.mandate === mandate &&
      seconds[end]!.licence?.event === licence?.event) end++
    const duration = end - offset
    const fee = (licence?.rate ?? 0) * Math.ceil(duration / 60)
    runs.push([offset, duration, mandate ?? '~', licence?.event ?? '~', fee])
    cents += fee
    offset = end
  }
  return { play: play.event, runs, cents }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const { at } = input
  const songArea = (row: Mandate | Play) => key(row.song, row.area)
  const mandates = index(periods(data.mandates, songArea, at), songArea)
  const licences = index(
    periods(data.licences, row => key(row.issuer, row.permit), at),
    row => key(row.issuer, row.area),
  )
  for (const group of licences.values()) {
    group.sort((a, b) => a.row.rate - b.row.rate || byEvent(a.row, b.row))
  }

  const plays = [...periods(data.plays, row => key(row.station, row.spin), at)]
    .filter(period => period.until > at && period.row.aired <= at)
    .map(period => period.row)
    .sort((a, b) => a.aired - b.aired || byEvent(a, b))
  return {
    decisions: plays.map(play => meter(play, at, mandates.get(songArea(play)) ?? [], licences)),
  }
}
