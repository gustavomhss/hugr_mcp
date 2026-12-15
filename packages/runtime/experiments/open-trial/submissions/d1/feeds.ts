import { check, integer, record, required, str, tuple, type Feed } from './contract.js'

function yard(value: unknown) {
  const row = record(value, ['ticket', 'tag', 'version', 'logged', 'release', 'pickup', 'high', 'kg', 'cm'])
  const pickup = record(row.pickup, ['pier', 'minute'])
  check(row.release === 'Y' || row.release === 'N' || row.release === 'X', 'Invalid release')
  check(typeof row.high === 'boolean', 'Invalid high')
  const kg = str(row.kg, /^(?:0|[1-9][0-9]*)\.[0-9]{3}$/)
  const cm = str(row.cm, /^(?:0|[1-9][0-9]*)\.[0-9]$/)
  return {
    id: row.ticket, lot: str(row.tag, /^L-[0-9]{4}$/).slice(2), rev: row.version, seen: row.logged,
    state: row.release === 'Y' ? 'clear' : row.release === 'N' ? 'held' : 'void',
    port: pickup.pier, ready: pickup.minute, height: row.high ? 'tall' : 'standard',
    g: Number(kg.replace('.', '')), mm: Number(cm.replace('.', '')),
  }
}

function deck(value: unknown) {
  const [id, route, rev, seen, state, depart, height, mass, mm] = tuple(value, 9)
  const path = str(route, /^R[0-9]{4}@[0-9]{3}$/)
  check(state === 1 || state === 0 || state === -1, 'Invalid deck state')
  check(height === 'H' || height === 'S', 'Invalid deck height')
  const [kg, residual] = tuple(mass, 2)
  return {
    id, run: path.slice(1, 5), rev, seen, state: state === 1 ? 'open' : state === 0 ? 'closed' : 'void',
    port: path.slice(6), depart, height: height === 'H' ? 'tall' : 'standard',
    g: integer(kg, 0, 99999) * 1000 + integer(residual, 0, 999), mm,
  }
}

export const feeds: Feed[] = [
  { profile: 'yard_total', role: 'trailers', tool: 'read_text_file', claims: required.trailers, map: yard },
  { profile: 'yard_goods', role: 'trailers', tool: 'read_text_file', claims: { ...required.trailers, mass: 'net' }, map: yard },
  { profile: 'deck_free', role: 'sailings', tool: 'git_show', claims: required.sailings, map: deck },
  { profile: 'deck_design', role: 'sailings', tool: 'git_show', claims: { ...required.sailings, length: 'total_lane' }, map: deck },
]
