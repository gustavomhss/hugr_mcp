import type { Rows } from './contract.js'
import { z } from 'zod'

const event = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const reference = z.union([event, z.literal('~')])
const triple = z.tuple([reference, reference, z.int().min(0).max(100_000)])

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    play: event,
    then: triple,
    now: triple,
    delta: z.int().min(-100_000).max(100_000),
  })),
})

type Play = Rows['plays'][number]
type Quote = z.output<typeof triple>

// Advance monotonically, retaining off winners so late lower revisions stay suppressed.
function journal<R extends { filed: number, rev: number }>(
  rows: readonly R[],
  identity: (row: R) => [string, string],
) {
  const ordered = [...rows].sort((a, b) => a.filed - b.filed)
  const winners = new Map<string, Map<string, R>>()
  let next = 0
  return (at: number) => {
    while (next < ordered.length && ordered[next]!.filed <= at) {
      const row = ordered[next++]!
      const [first, second] = identity(row)
      let group = winners.get(first)
      if (!group) {
        group = new Map<string, R>()
        winners.set(first, group)
      }
      const previous = group.get(second)
      if (!previous || row.rev > previous.rev) group.set(second, row)
    }
    return winners
  }
}

export function decide(data: Rows, input: { at: number }): z.output<typeof output> {
  const playsAt = journal(data.plays, p => [p.station, p.spin])
  const mandatesAt = journal(data.mandates, m => [m.song, m.area])
  const licencesAt = journal(data.licences, l => [l.issuer, l.permit])

  const plays = [...playsAt(input.at).values()]
    .flatMap(group => [...group.values()])
    .filter(p => p.state === 'on' && p.aired <= input.at)
    .sort((a, b) => a.aired - b.aired || (a.event < b.event ? -1 : a.event > b.event ? 1 : 0))

  function quote(play: Play, at: number): Quote {
    const mandate = mandatesAt(at).get(play.song)?.get(play.area)
    if (mandate?.state !== 'on') return ['~', '~', 0]

    const permits = licencesAt(at).get(mandate.issuer)
    let best: Rows['licences'][number] | undefined
    for (const licence of permits?.values() ?? []) {
      if (licence.state !== 'on' || licence.area !== play.area) continue
      if (licence.song !== '*' && licence.song !== play.song) continue
      if (licence.station !== '*' && licence.station !== play.station) continue
      if (play.aired < licence.start || play.aired >= licence.end) continue
      // Each candidate bills the same number of started minutes.
      if (!best || licence.rate < best.rate ||
          (licence.rate === best.rate && licence.event < best.event)) {
        best = licence
      }
    }
    return [mandate.event, best?.event ?? '~', (best?.rate ?? 0) * Math.ceil(play.seconds / 60)]
  }

  // Finish all historical quotes before advancing either rights journal to T.
  const historical = plays.map(play => quote(play, play.aired))
  return {
    decisions: plays.map((play, index) => {
      const then = historical[index]!
      const now = quote(play, input.at)
      return { play: play.event, then, now, delta: now[2] - then[2] }
    }),
  }
}
