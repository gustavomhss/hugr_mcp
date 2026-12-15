import type { Feed, Rows } from './contract.js'
import { journals } from './contract.js'

function exactObject(value: unknown, keys: readonly string[]): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Reflect.ownKeys(value).length !== keys.length ||
      !keys.every(key => Object.hasOwn(value, key))) {
    throw new TypeError('Invalid wire object')
  }
}

function pair<R extends keyof Rows>(
  role: R,
  tool: string,
  profiles: [string, string],
  claims: Record<string, string>,
  fields: readonly (keyof Rows[R][number] & string)[],
): Feed[] {
  const slots = fields.map((_, i) => 'v' + i)

  function decode(raw: any) {
    exactObject(raw, ['trace', 'record'])
    const { trace, record } = raw
    if (!Array.isArray(trace) || trace.length !== 2 ||
        !Object.hasOwn(trace, 0) || !Object.hasOwn(trace, 1) ||
        Reflect.ownKeys(trace).length !== 3) { // two entries plus length
      throw new TypeError('Invalid receipt and event trace')
    }
    exactObject(record, slots)
    const row: Record<string, unknown> = { event: trace[1], receipt: trace[0] }
    fields.forEach((field, i) => {
      row[field] = record[slots[fields.length - 1 - i]]
    })
    return journals[role].parse(row)
  }

  return [
    { role, tool, profile: profiles[0], claims: { ...claims }, decode },
    { role, tool, profile: profiles[1], claims: { ...claims, basis: 'estimate-only' }, decode },
  ]
}

export const feeds: Feed[] = [
  ...pair('mandates', 'open_nodes', ['line10-prime', 'line10-estimate'],
    { basis: 'exclusive', scope: 'song-area', authority: 'issuer' },
    ['song', 'area', 'rev', 'filed', 'issuer', 'state'],
  ),
  ...pair('licences', 'read_query', ['line11-prime', 'line11-estimate'],
    { basis: 'permission', window: 'half-open', price: 'started-minute' },
    ['issuer', 'permit', 'rev', 'filed', 'song', 'area', 'station', 'start', 'end', 'slots', 'rate', 'state'],
  ),
  ...pair('plays', 'read_text_file', ['line12-prime', 'line12-estimate'],
    { basis: 'broadcast', clock: 'seconds', identity: 'station-spin' },
    ['station', 'spin', 'rev', 'filed', 'song', 'area', 'aired', 'seconds', 'state'],
  ),
]
