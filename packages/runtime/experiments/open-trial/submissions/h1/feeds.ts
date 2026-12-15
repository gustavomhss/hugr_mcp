import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const trailer = contract.sources.trailers.row.shape
const releases = { Y: 'clear', N: 'held', X: 'void' } as const
const yard = z.strictObject({
  ticket: trailer.id,
  tag: z.string().regex(/^L-[0-9]{4}$/),
  version: trailer.rev,
  logged: trailer.seen,
  release: z.enum(['Y', 'N', 'X']),
  pickup: z.strictObject({ pier: trailer.port, minute: trailer.ready }),
  high: z.boolean(),
  kg: z.string().regex(/^(?:0|[1-9][0-9]{0,4})\.[0-9]{3}$/),
  cm: z.string().regex(/^(?:0|[1-9][0-9]{0,3})\.[0-9]$/),
})

function decodeYard(raw: unknown): z.input<typeof contract.sources.trailers.row> {
  const row = yard.parse(raw)
  return {
    id: row.ticket, lot: row.tag.slice(2), rev: row.version, seen: row.logged,
    state: releases[row.release], port: row.pickup.pier, ready: row.pickup.minute,
    height: row.high ? 'tall' : 'standard',
    g: trailer.g.parse(Number(row.kg.replace('.', ''))),
    mm: trailer.mm.parse(Number(row.cm.replace('.', ''))),
  }
}

const sailing = contract.sources.sailings.row.shape
const deck = z.tuple([
  sailing.id, z.string().regex(/^R[0-9]{4}@[0-9]{3}$/), sailing.rev, sailing.seen,
  z.union([z.literal(1), z.literal(0), z.literal(-1)]), sailing.depart, z.enum(['H', 'S']),
  z.tuple([z.int().min(0).max(99_999), z.int().min(0).max(999)]), sailing.mm,
])

function decodeDeck(raw: unknown): z.input<typeof contract.sources.sailings.row> {
  const [id, route, rev, seen, status, depart, height, [kg, residual], mm] = deck.parse(raw)
  return {
    id, run: route.slice(1, 5), rev, seen,
    state: status === 1 ? 'open' : status === 0 ? 'closed' : 'void',
    port: route.slice(6), depart, height: height === 'H' ? 'tall' : 'standard',
    g: kg * 1_000 + residual, mm,
  }
}

export const feeds = [
  ...provider(contract, 'trailers', 'read_text_file', 'yard_total',
    { yard_goods: { mass: 'net' } }, decodeYard),
  ...provider(contract, 'sailings', 'git_show', 'deck_free',
    { deck_design: { length: 'total_lane' } }, decodeDeck),
]
