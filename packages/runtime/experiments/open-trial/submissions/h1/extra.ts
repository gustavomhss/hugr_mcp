import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const trailer = contract.sources.trailers.row
const sailing = contract.sources.sailings.row

const node = z.strictObject({
  name: z.string().regex(/^lot\/[0-9]{4}\/[A-Z][A-Z0-9]{0,15}$/),
  stamp: z.tuple([trailer.shape.seen, trailer.shape.rev]),
  gate: z.literal([10, 20, 90]),
  dock: z.int().min(0).max(999),
  at: trailer.shape.ready,
  class: z.literal([1, 2]),
  size: z.tuple([z.int().min(0).max(99), z.int().min(0).max(999), trailer.shape.g]),
})

function decodeNode(raw: unknown): z.input<typeof trailer> {
  const row = node.parse(raw)
  const [seen, rev] = row.stamp
  const [metres, residual, g] = row.size
  return {
    id: row.name.slice(9),
    lot: row.name.slice(4, 8),
    rev, seen,
    state: row.gate === 10 ? 'clear' : row.gate === 20 ? 'held' : 'void',
    port: String(row.dock).padStart(3, '0'),
    ready: row.at,
    height: row.class === 1 ? 'standard' : 'tall',
    g, mm: metres * 1000 + residual,
  }
}

const manifest = z.strictObject({
  event_id: sailing.shape.id,
  run_no: z.int().min(0).max(9999),
  revision: sailing.shape.rev,
  effective_min: sailing.shape.seen,
  disposition: z.enum(['GO', 'STOP', 'DROP']),
  origin: z.string().regex(/^P[0-9]{3}$/),
  departure_sec: z.int().min(0).max(99_999_999 * 60).multipleOf(60),
  tall_ok: z.boolean(),
  free_g: sailing.shape.g,
  free_mm: sailing.shape.mm,
})

function decodeManifest(raw: unknown): z.input<typeof sailing> {
  const row = manifest.parse(raw)
  return {
    id: row.event_id,
    run: String(row.run_no).padStart(4, '0'),
    rev: row.revision,
    seen: row.effective_min,
    state: row.disposition === 'GO' ? 'open' : row.disposition === 'STOP' ? 'closed' : 'void',
    port: row.origin.slice(1),
    depart: row.departure_sec / 60,
    height: row.tall_ok ? 'tall' : 'standard',
    g: row.free_g,
    mm: row.free_mm,
  }
}

export const feeds = [
  ...provider(contract, 'trailers', 'open_nodes', 'graph_history',
    { graph_current: { history: 'latest_only' } }, decodeNode),
  ...provider(contract, 'sailings', 'read_query', 'manifest_spare',
    { manifest_rated: { mass: 'rated_payload' } }, decodeManifest),
]
