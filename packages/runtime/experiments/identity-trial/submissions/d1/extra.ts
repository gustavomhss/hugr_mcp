import { check, integer, object, requirements, tuple, type Feed } from './contract.js'

function bindery(raw: unknown) {
  const row = object(raw, ['id', 'audit', 'press', 'item', 'value', 'flag'])
  const [trace, rev, posted] = tuple(row.audit, 3)
  const item = object(row.item, ['number', 'plate', 'collection', 'day'])
  const [whole, remaining] = tuple(row.value, 2)
  const amount = BigInt(integer(whole, 0)) * 100n + BigInt(integer(remaining, 0, 99))
  check(amount <= BigInt(Number.MAX_SAFE_INTEGER), 'Unsafe pool amount')
  const flag = integer(row.flag, 0, 1)
  return {
    event: row.id, trace, press: row.press, run: item.number, rev, posted,
    series: item.collection, plate: item.plate, used: item.day,
    cents: Number(amount), state: flag === 1 ? 'LIVE' : 'VOID'
  }
}

function studio(raw: unknown) {
  const row = object(raw, ['receipt', 'change', 'party', 'term', 'ppm', 'withdrawn'])
  const change = object(row.change, ['id', 'day', 'sequence'])
  const [payee, series, plate] = tuple(row.party, 3)
  const term = object(row.term, ['first', 'length'])
  const start = integer(term.first, 0, 1_000_000)
  const length = integer(term.length, 1, 1_000_000 - start)
  const ppm = integer(row.ppm, 100, 1_000_000)
  check(ppm % 100 === 0, 'Expected whole basis points')
  check(typeof row.withdrawn === 'boolean', 'Expected boolean withdrawn')
  return {
    event: change.id, trace: row.receipt, series, plate, payee,
    rev: change.sequence, posted: change.day, start, end: start + length,
    bps: ppm / 100, state: row.withdrawn ? 'OFF' : 'ON'
  }
}

export const feeds: Feed[] = [
  { role: 'pools', profile: 'bindery/postings@2', tool: 'open_nodes',
    claims: requirements.pools, map: bindery },
  { role: 'pools', profile: 'bindery/closing@2', tool: 'open_nodes',
    claims: { ...requirements.pools, history: 'latest_only' }, map: bindery },
  { role: 'splits', profile: 'studio/changes@2', tool: 'read_query',
    claims: requirements.splits, map: studio },
  { role: 'splits', profile: 'studio/roster@2', tool: 'read_query',
    claims: { ...requirements.splits, history: 'latest_only' }, map: studio }
]
