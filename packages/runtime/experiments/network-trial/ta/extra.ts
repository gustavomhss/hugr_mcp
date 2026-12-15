import type { Feed, Rows } from './contract.js'
import { loadRow, trainRow, alertRow } from './contract.js'

function checkObject(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Reflect.ownKeys(value).length !== keys.length ||
      !keys.every(key => Object.hasOwn(value, key))) {
    throw new Error('Invalid wire object')
  }
}

function unpack(raw: unknown, slots: number) {
  checkObject(raw, ['trace', 'record'])
  const { trace, record } = raw
  if (!Array.isArray(trace) || trace.length !== 2 ||
      !Object.hasOwn(trace, 0) || !Object.hasOwn(trace, 1) ||
      Reflect.ownKeys(trace).length !== 3) {
    throw new Error('Expected exactly [receipt, event]')
  }
  checkObject(record, Array.from({ length: slots }, (_, i) => 'v' + i))
  return { event: trace[1], receipt: trace[0], record }
}

function loads(raw: any): Rows['loads'][number] {
  const { event, receipt, record: r } = unpack(raw, 9)
  return loadRow.parse({
    event, receipt, port: r.v8, box: r.v7, rev: r.v6, posted: r.v5,
    state: r.v4, dest: r.v3, ready: r.v2, due: r.v1, value: r.v0,
  })
}

function trains(raw: any): Rows['trains'][number] {
  const { event, receipt, record: r } = unpack(raw, 9)
  return trainRow.parse({
    event, receipt, port: r.v8, run: r.v7, rev: r.v6, posted: r.v5,
    state: r.v4, dest: r.v3, gate: r.v2, eta: r.v1, slots: r.v0,
  })
}

function alerts(raw: any): Rows['alerts'][number] {
  const { event, receipt, record: r } = unpack(raw, 10)
  return alertRow.parse({
    event, receipt, port: r.v9, bulletin: r.v8, rev: r.v7, posted: r.v6,
    state: r.v5, target: r.v4, start: r.v3, end: r.v2, loss: r.v1, delay: r.v0,
  })
}

function pair(prime: Feed, estimateProfile: string): Feed[] {
  return [prime, {
    ...prime,
    profile: estimateProfile,
    claims: { ...prime.claims, basis: 'estimate-only' },
  }]
}

export const feeds: Feed[] = [
  ...pair({
    profile: 'line10-prime', role: 'loads', tool: 'open_nodes',
    claims: { basis: 'port-box', promise: 'arrival', weight: 'commercial-value' },
    decode: loads,
  }, 'line10-estimate'),
  ...pair({
    profile: 'line11-prime', role: 'trains', tool: 'read_query',
    claims: { basis: 'port-run', cutoff: 'inclusive', capacity: 'boxes' },
    decode: trains,
  }, 'line11-estimate'),
  ...pair({
    profile: 'line12-prime', role: 'alerts', tool: 'read_text_file',
    claims: { basis: 'port-bulletin', window: 'gate-half-open', effects: 'additive' },
    decode: alerts,
  }, 'line12-estimate'),
]
