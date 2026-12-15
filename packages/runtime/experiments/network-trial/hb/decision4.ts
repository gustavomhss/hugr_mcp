import type { Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const reference = z.union([id, z.literal('~')])
const run = z.tuple([
  z.int().min(0).max(599),
  z.int().min(1).max(600),
  reference,
  reference,
  z.int().min(0).max(100_000),
])
export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    play: id,
    runs: z.array(run).min(1).max(600),
    cents: z.int().min(0).max(6_000_000),
  })),
})

type Revision = { rev: number, filed: number, state: 'on' | 'off' }
type Licence = Rows['licences'][number]
type Mandate = Rows['mandates'][number]

// A revision wins from filing until the first filing of ANY higher revision.
// Off rows shorten older spans even though they contribute no coverage.
function spans<R extends Revision>(
  rows: R[], limit: number, key: (row: R) => [string, string],
) {
  const deadlines = new Map<string, Map<string, number>>()
  const result: { row: R, from: number, until: number }[] = []
  for (const row of [...rows].sort((a, b) => b.rev - a.rev)) {
    const [a, b] = key(row)
    let group = deadlines.get(a)
    if (!group) {
      group = new Map<string, number>()
      deadlines.set(a, group)
    }
    const until = group.get(b) ?? limit
    if (row.filed >= until) continue
    group.set(b, row.filed)
    if (row.state === 'on') result.push({ row, from: row.filed, until })
  }
  return result
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const limit = input.at + 1
  const plays = spans(data.plays, limit, p => [p.station, p.spin])
    .filter(s => s.until === limit && s.row.aired < limit)
    .map(s => s.row)
    .sort((a, b) => a.aired - b.aired || (a.event < b.event ? -1 : a.event > b.event ? 1 : 0))
  const mandates = spans(data.mandates, limit, m => [m.song, m.area])
  const licences = spans(data.licences, limit, l => [l.issuer, l.permit])

  const decisions = plays.map(play => {
    const { aired, song, area, station } = play
    const end = Math.min(limit, aired + play.seconds)
    const authority = new Array<Mandate | undefined>(end - aired)
    const chosen = new Array<Licence | undefined>(end - aired)
    for (const { row, from, until } of mandates) {
      if (row.song !== song || row.area !== area) continue
      if (from >= end || until <= aired) continue
      authority.fill(row, Math.max(0, from - aired), Math.min(end, until) - aired)
    }

    for (const { row, from, until } of licences) {
      if (row.area !== area || (row.song !== '*' && row.song !== song)
        || (row.station !== '*' && row.station !== station)) continue
      const stop = Math.min(end, until, row.end)
      for (let t = Math.max(aired, from, row.start); t < stop; t++) {
        const i = t - aired
        if (authority[i]?.issuer !== row.issuer) continue
        const best = chosen[i]
        if (!best || row.rate < best.rate || (row.rate === best.rate && row.event < best.event)) {
          chosen[i] = row
        }
      }
    }

    const runs: z.output<typeof run>[] = []
    let cents = 0
    for (let i = 0; i < chosen.length;) {
      let next = i + 1
      while (next < chosen.length && authority[next] === authority[i] && chosen[next] === chosen[i]) {
        next++
      }
      const duration = next - i
      const fee = (chosen[i]?.rate ?? 0) * Math.ceil(duration / 60)
      runs.push([i, duration, authority[i]?.event ?? '~', chosen[i]?.event ?? '~', fee])
      cents += fee
      i = next
    }
    return { play: play.event, runs, cents }
  })
  return { decisions }
}
