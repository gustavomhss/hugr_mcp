import type { Rows } from './contract.js'
import { z } from 'zod'

const reference = z.union([z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/), z.literal('~')])
const quoteSchema = z.tuple([reference, reference, z.int().min(0).max(100_000)])

export const output = z.strictObject({
  decisions: z.array(z.strictObject({
    play: z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/),
    then: quoteSchema,
    now: quoteSchema,
    delta: z.int().min(-100_000).max(100_000),
  })),
})

type Play = Rows['plays'][number]
type Licence = Rows['licences'][number]
type Quote = [string, string, number]

function pair(a: string, b: string): string {
  return JSON.stringify([a, b])
}

// Each cursor advances in filing order. Keep off winners to suppress late lower revisions.
function journal<R extends { filed: number, rev: number }>(rows: R[], key: (row: R) => string) {
  const filings = [...rows].sort((a, b) => a.filed - b.filed)
  const winners = new Map<string, R>()
  let next = 0
  return (at: number) => {
    while (next < filings.length && filings[next].filed <= at) {
      const row = filings[next++]
      const id = key(row)
      if (row.rev > (winners.get(id)?.rev ?? 0)) winners.set(id, row)
    }
    return winners
  }
}

function rights(data: Rows) {
  const mandates = journal(data.mandates, m => pair(m.song, m.area))
  const licences = journal(data.licences, l => pair(l.issuer, l.permit))
  return (play: Play, at: number): Quote => {
    const mandate = mandates(at).get(pair(play.song, play.area))
    if (mandate?.state !== 'on') return ['~', '~', 0]

    let best: Licence | undefined
    // The number of started minutes is the same positive multiplier for all candidates.
    for (const l of licences(at).values()) {
      if (l.state !== 'on' || l.issuer !== mandate.issuer || l.area !== play.area) continue
      if (l.song !== '*' && l.song !== play.song) continue
      if (l.station !== '*' && l.station !== play.station) continue
      if (play.aired < l.start || play.aired >= l.end) continue
      if (!best || l.rate < best.rate || (l.rate === best.rate && l.event < best.event)) best = l
    }
    return best
      ? [mandate.event, best.event, best.rate * Math.ceil(play.seconds / 60)]
      : [mandate.event, '~', 0]
  }
}

export function decide(data: Rows, input: { at: number }): z.infer<typeof output> {
  const plays = journal(data.plays, p => pair(p.station, p.spin))(input.at)
  const historical = rights(data)
  const current = rights(data)
  const decisions = [...plays.values()]
    .filter(p => p.state === 'on' && p.aired <= input.at)
    .sort((a, b) => a.aired - b.aired || (a.event < b.event ? -1 : a.event > b.event ? 1 : 0))
    .map(play => {
      const then = historical(play, play.aired)
      const now = current(play, input.at)
      return { play: play.event, then, now, delta: now[2] - then[2] }
    })
  return { decisions }
}
