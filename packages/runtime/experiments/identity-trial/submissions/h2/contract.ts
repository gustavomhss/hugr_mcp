import {define, source, z} from './sdk.js'

export const identifier = z.string().regex(/^[A-Za-z0-9:._|-]{1,40}$/)
export const time = z.int().min(0).max(4_000_000_000)
export const revision = z.int().min(1).max(999_999)
export const score = z.int().min(0).max(1_000_000_000)

const request = z.strictObject({
  series: identifier,
  at: time,
  teams: z.array(identifier).min(2).max(100)
    .refine(teams => new Set(teams).size === teams.length),
  places: z.int().min(1).max(100),
}).refine(input => input.places <= input.teams.length)

const publication = {
  event: identifier,
  series: identifier,
  rev: revision,
  receipt: identifier,
  posted: time,
}

const result = z.strictObject({
  ...publication,
  game: identifier,
  home: identifier,
  away: identifier,
  h: score,
  a: score,
  state: z.enum(['final', 'void']),
}).refine(row => row.home !== row.away)

const permit = z.strictObject({
  ...publication,
  team: identifier,
  start: time,
  end: time,
  state: z.enum(['allow', 'bar']),
}).refine(row => row.start < row.end)

const history = {scope: 'series', history: 'all_revisions', clock: 'publication'}
const sources = {
  results: source({...history, scores: 'raw_units'}, result, {
    event: ['event'],
    version: ['series', 'game', 'rev'],
    receipt: ['receipt'],
  }),
  permits: source({...history, window: 'half_open'}, permit, {
    event: ['event'],
    version: ['series', 'team', 'rev'],
    receipt: ['receipt'],
  }),
}

const answer = z.strictObject({
  decisions: z.array(z.strictObject({
    team: identifier,
    status: z.enum(['missing', 'outside', 'barred', 'advance', 'reserve']),
    rank: z.int().min(1).max(100).nullable(),
    points: z.int().min(0).nullable(),
    permit: identifier.nullable(),
    games: z.array(identifier),
  })).min(2).max(100),
})

type Request = z.output<typeof request>
type Result = z.output<typeof result>
type Permit = z.output<typeof permit>
type Decision = z.output<typeof answer>['decisions'][number]

function latest<T extends Result | Permit>(
  rows: T[], input: Request, key: (row: T) => string,
): Map<string, T> {
  const chosen = new Map<string, T>()
  for (const row of rows) {
    if (row.series !== input.series || row.posted > input.at) continue
    const id = key(row)
    const current = chosen.get(id)
    if (!current || row.rev > current.rev) chosen.set(id, row)
  }
  return chosen
}

type Totals = {scored: bigint, conceded: bigint, games: string[]}

function pointsFor(teams: string[], games: Result[]): Map<string, number> {
  const points = new Map<string, number>()
  for (const team of teams) points.set(team, 0)
  for (const {home, away, h, a} of games) {
    points.set(home, points.get(home)! + (h > a ? 3 : h === a ? 1 : 0))
    points.set(away, points.get(away)! + (a > h ? 3 : h === a ? 1 : 0))
  }
  return points
}

// Points and games shrink with each split. Ratios always use the full season.
function rankTeams(
  points: Map<string, number>, games: Result[], totals: Map<string, Totals>,
): string[] {
  const groups = new Map<number, string[]>()
  for (const [team, n] of points) {
    const group = groups.get(n) ?? []
    group.push(team)
    groups.set(n, group)
  }

  if (groups.size === 1) {
    return [...points.keys()].sort((left, right) => {
      const l = totals.get(left)!
      const r = totals.get(right)!
      const diff = (1n + l.scored) * (1n + r.conceded)
                 - (1n + r.scored) * (1n + l.conceded)
      if (diff !== 0n) return diff > 0n ? -1 : 1
      return left < right ? -1 : left > right ? 1 : 0
    })
  }

  return [...groups.keys()].sort((a, b) => b - a).flatMap(n => {
    const group = groups.get(n)!
    if (group.length === 1) return group
    const members = new Set(group)
    const mutual = games.filter(g => members.has(g.home) && members.has(g.away))
    return rankTeams(pointsFor(group, mutual), mutual, totals)
  })
}

function decide(
  rows: {results: Result[], permits: Permit[]}, input: Request,
): z.output<typeof answer> {
  const licenses = latest(rows.permits, input, p => p.team)
  const matches = latest(rows.results, input, r => r.game)
  const totals = new Map<string, Totals>()
  const excluded = new Map<string, 'missing' | 'outside' | 'barred'>()

  for (const team of input.teams) {
    const p = licenses.get(team)
    if (!p) excluded.set(team, 'missing')
    else if (input.at < p.start || input.at >= p.end) excluded.set(team, 'outside')
    else if (p.state === 'bar') excluded.set(team, 'barred')
    else totals.set(team, {scored: 0n, conceded: 0n, games: []})
  }

  const counted: Result[] = []
  for (const game of matches.values()) {
    const home = totals.get(game.home)
    const away = totals.get(game.away)
    if (game.state !== 'final' || !home || !away) continue
    counted.push(game)
    home.games.push(game.event)
    away.games.push(game.event)
    home.scored += BigInt(game.h)
    home.conceded += BigInt(game.a)
    away.scored += BigInt(game.a)
    away.conceded += BigInt(game.h)
  }

  const points = pointsFor([...totals.keys()], counted)
  const ranks = new Map<string, number>()
  rankTeams(points, counted, totals).forEach((team, i) => ranks.set(team, i + 1))

  const decisions = input.teams.map((team): Decision => {
    const permit = licenses.get(team)?.event ?? null
    const status = excluded.get(team)
    if (status) return {team, status, rank: null, points: null, permit, games: []}
    const rank = ranks.get(team)!
    return {
      team, status: rank <= input.places ? 'advance' : 'reserve',
      rank, points: points.get(team)!, permit, games: totals.get(team)!.games.sort(),
    }
  })
  return {decisions}
}

export const contract = define('circuit/seeding@1', request, sources, answer, decide)
