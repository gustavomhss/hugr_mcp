import { check, integer, record, required, str, tuple, type Feed } from './contract.js'

function graphTrailer(value: unknown) {
  const row = record(value, ['name', 'stamp', 'gate', 'dock', 'at', 'class', 'size'])
  const name = /^lot\/([0-9]{4})\/([A-Z][A-Z0-9]{0,15})$/.exec(str(row.name))
  check(name, 'Invalid trailer name')
  const [seen, rev] = tuple(row.stamp, 2)
  const [metres, residual, g] = tuple(row.size, 3)
  check(row.gate === 10 || row.gate === 20 || row.gate === 90, 'Invalid gate')
  check(row.class === 1 || row.class === 2, 'Invalid trailer class')
  return {
    id: name[2], lot: name[1], rev, seen,
    state: row.gate === 10 ? 'clear' : row.gate === 20 ? 'held' : 'void',
    port: String(integer(row.dock, 0, 999)).padStart(3, '0'),
    ready: row.at, height: row.class === 1 ? 'standard' : 'tall',
    g, mm: integer(metres, 0, 99) * 1000 + integer(residual, 0, 999),
  }
}

function manifestSailing(value: unknown) {
  const row = record(value, [
    'event_id', 'run_no', 'revision', 'effective_min', 'disposition',
    'origin', 'departure_sec', 'tall_ok', 'free_g', 'free_mm',
  ])
  const status = row.disposition
  check(status === 'GO' || status === 'STOP' || status === 'DROP', 'Invalid disposition')
  check(typeof row.tall_ok === 'boolean', 'Invalid deck class')
  const seconds = integer(row.departure_sec, 0, 99999999 * 60)
  check(seconds % 60 === 0, 'Expected a whole departure minute')
  return {
    id: row.event_id, run: String(integer(row.run_no, 0, 9999)).padStart(4, '0'),
    rev: row.revision, seen: row.effective_min,
    state: status === 'GO' ? 'open' : status === 'STOP' ? 'closed' : 'void',
    port: str(row.origin, /^P[0-9]{3}$/).slice(1),
    depart: seconds / 60, height: row.tall_ok ? 'tall' : 'standard',
    g: row.free_g, mm: row.free_mm,
  }
}

const graph = { role: 'trailers', tool: 'open_nodes', map: graphTrailer } as const
const manifest = { role: 'sailings', tool: 'read_query', map: manifestSailing } as const

export const feeds: Feed[] = [
  { ...graph, profile: 'graph_history', claims: required.trailers },
  { ...graph, profile: 'graph_current', claims: { ...required.trailers, history: 'latest_only' } },
  { ...manifest, profile: 'manifest_spare', claims: required.sailings },
  { ...manifest, profile: 'manifest_rated', claims: { ...required.sailings, mass: 'rated_payload' } },
]
