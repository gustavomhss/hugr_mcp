import type { Feed, Rows } from './contract.js'
import { journals } from './contract.js'

function pair<R extends keyof Rows>(
  role: R,
  tool: string,
  kind: string,
  profiles: [string, string],
  claims: Record<string, string>,
  fields: (keyof Rows[R][number] & string)[],
): Feed[] {
  function decode(raw: any) {
    if (
      raw === null || typeof raw !== 'object' || Array.isArray(raw) ||
      Reflect.ownKeys(raw).length !== 2 || !Object.hasOwn(raw, 'kind') ||
      !Object.hasOwn(raw, 'data') || raw.kind !== kind
    ) {
      throw new Error(`Expected a ${kind} envelope`)
    }

    const data: unknown = raw.data
    if (
      !Array.isArray(data) || data.length !== fields.length ||
      Reflect.ownKeys(data).length !== fields.length + 1 ||
      !fields.every((_, index) => Object.hasOwn(data, index))
    ) {
      throw new Error(`Expected an exact ${kind} tuple`)
    }

    const row = Object.fromEntries(fields.map((field, index) => [field, data[index]]))
    return journals[role].parse(row)
  }

  return [
    { role, tool, profile: profiles[0], claims, decode },
    { role, tool, profile: profiles[1], claims: { ...claims, basis: 'estimate-only' }, decode },
  ]
}

export const feeds: Feed[] = [
  ...pair(
    'mandates', 'read_text_file', 'record-0', ['line00-prime', 'line00-estimate'],
    { basis: 'exclusive', scope: 'song-area', authority: 'issuer' },
    ['event', 'receipt', 'song', 'area', 'rev', 'filed', 'issuer', 'state'],
  ),
  ...pair(
    'licences', 'git_show', 'record-1', ['line01-prime', 'line01-estimate'],
    { basis: 'permission', window: 'half-open', price: 'started-minute' },
    ['event', 'receipt', 'issuer', 'permit', 'rev', 'filed', 'song', 'area',
      'station', 'start', 'end', 'slots', 'rate', 'state'],
  ),
  ...pair(
    'plays', 'open_nodes', 'record-2', ['line02-prime', 'line02-estimate'],
    { basis: 'broadcast', clock: 'seconds', identity: 'station-spin' },
    ['event', 'receipt', 'station', 'spin', 'rev', 'filed', 'song', 'area',
      'aired', 'seconds', 'state'],
  ),
]
