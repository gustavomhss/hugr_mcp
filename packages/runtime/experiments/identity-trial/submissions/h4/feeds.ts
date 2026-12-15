import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const seconds = z.int().min(0).max(1439 * 60).multipleOf(60)
const manifest = z.strictObject({
  id: z.string(),
  journal: z.string(),
  booking: z.tuple([z.string(), z.string(), z.int()]),
  logged: seconds,
  flag: z.enum(['open', 'withdrawn']),
  priority: z.int(),
  travellers: z.int(),
  route: z.string().regex(/^[A-Z]{3}>[A-Z]{3}$/),
  window: z.tuple([seconds, seconds]),
  limit: z.string().regex(/^(0|[1-9][0-9]{0,3})\.[0-9]{2}$/),
})

function decodeParty(raw: unknown): z.input<typeof contract.sources.parties.row> {
  const row = manifest.parse(raw)
  const [agency, ref, rev] = row.booking
  const [ready, by] = row.window
  return {
    event: row.id, audit: row.journal, agency, ref, rev,
    posted: row.logged / 60, state: row.flag === 'open' ? 'WAIT' : 'VOID',
    rank: row.priority, size: row.travellers,
    from: row.route.slice(0, 3), to: row.route.slice(4),
    ready: ready / 60, by: by / 60, budget: Number(row.limit.replace('.', '')),
  }
}

const clock = z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/)
const stop = z.tuple([z.string(), clock])
const dispatch = z.strictObject({
  log: z.tuple([z.string(), z.int(), z.string()]),
  line: z.string(),
  service: z.string(),
  published: clock,
  enabled: z.boolean(),
  start: stop,
  end: stop,
  vacancies: z.int(),
  mills: z.int().min(0).max(9999990).multipleOf(10),
})

function minutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}

function decodeTrain(raw: unknown): z.input<typeof contract.sources.trains.row> {
  const row = dispatch.parse(raw)
  const [event, rev, audit] = row.log
  const [from, depart] = row.start
  const [to, arrive] = row.end
  return {
    event, rev, audit, rail: row.line, run: row.service,
    posted: minutes(row.published), state: row.enabled ? 'RUN' : 'OFF',
    from, depart: minutes(depart), to, arrive: minutes(arrive),
    seats: row.vacancies, cents: row.mills / 10,
  }
}

export const feeds = [
  ...provider(contract, 'parties', 'read_text_file', 'desk-manifest',
    { 'desk-coupons': { budget: 'per_passenger' } }, decodeParty),
  ...provider(contract, 'trains', 'git_show', 'dispatch-spare',
    { 'dispatch-stock': { seats: 'installed' } }, decodeTrain),
]
