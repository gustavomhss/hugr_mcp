import { check, integer, object, requirements, tuple, type Feed } from './contract.js'

function hundredths(value: unknown, percent: boolean): number {
  const pattern = percent ? /^(0|[1-9][0-9]*)[.][0-9]{2}%$/ : /^(0|[1-9][0-9]*)[.][0-9]{2}$/
  check(typeof value === 'string' && pattern.test(value), 'Invalid fixed-point amount')
  const digits = value.replace(/[.%]/g, '')
  return integer(Number(digits), 0)
}

function press(raw: unknown) {
  const r = object(raw, ['ref','journal','job','version','days','art','usd','void'])
  const [press, run] = tuple(r.job, 2)
  const [series, plate] = tuple(r.art, 2)
  const { posted, used } = object(r.days, ['posted','used'])
  check(typeof r.void === 'boolean', 'Invalid void flag')
  return {
    event: r.ref, trace: r.journal, press, run, rev: r.version, posted, series, plate, used,
    cents: hundredths(r.usd, false), state: r.void ? 'VOID' : 'LIVE'
  }
}

function folio(raw: unknown) {
  const r = object(raw, ['log','credit','inclusive','percent','action'])
  const [event, trace, posted, rev] = tuple(r.log, 4)
  const { plate, series, artist } = object(r.credit, ['plate','series','artist'])
  const [start, last] = tuple(r.inclusive, 2)
  check(r.action === 'grant' || r.action === 'revoke', 'Invalid action')
  return {
    event, trace, series, plate, payee: artist, rev, posted, start, end: integer(last, 0, 999999) + 1,
    bps: hundredths(r.percent, true), state: r.action === 'grant' ? 'ON' : 'OFF'
  }
}

const archive: Feed = {
  role: 'pools', profile: 'press/archive@1', claims: requirements.pools, tool: 'read_text_file', map: press
}
const ledger: Feed = {
  role: 'splits', profile: 'folio/ledger@1', claims: requirements.splits, tool: 'git_show', map: folio
}
export const feeds: Feed[] = [
  archive, { ...archive, profile: 'press/balance@1', claims: { ...archive.claims, history: 'latest_only' } },
  ledger, { ...ledger, profile: 'folio/current@1', claims: { ...ledger.claims, history: 'latest_only' } }
]
