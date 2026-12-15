import type {Feed,Rows} from './contract.js'

function tuple(raw: any, kind: string, size: number): unknown[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) ||
      Reflect.ownKeys(raw).length !== 2 || !Object.hasOwn(raw, 'kind') ||
      !Object.hasOwn(raw, 'data') || raw.kind !== kind) {
    throw new Error('Invalid record envelope')
  }
  const data: unknown = raw.data
  // The array owns its length and exactly one property for each tuple position.
  if (!Array.isArray(data) || data.length !== size || Reflect.ownKeys(data).length !== size + 1) {
    throw new Error('Invalid record tuple')
  }
  for (let i = 0; i < size; i++) {
    if (!Object.hasOwn(data, i)) throw new Error('Missing tuple element')
  }
  return data
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9:.-]{1,32}$/.test(value)) {
    throw new Error('Invalid identifier')
  }
  return value
}

function integer(value: unknown, min = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > 1_000_000) {
    throw new Error('Invalid integer')
  }
  return value
}

function decodeLoad(raw: any): Rows['loads'][number] {
  const d = tuple(raw, 'record-0', 11)
  const state = d[6]
  const ready = integer(d[8])
  const due = integer(d[9])
  if ((state !== 'booked' && state !== 'void') || ready > due) throw new Error('Invalid load')
  return {
    event: id(d[0]), receipt: id(d[1]), port: id(d[2]), box: id(d[3]),
    rev: integer(d[4], 1), posted: integer(d[5]), state, dest: id(d[7]),
    ready, due, value: integer(d[10], 1),
  }
}

function decodeTrain(raw: any): Rows['trains'][number] {
  const d = tuple(raw, 'record-1', 11)
  const state = d[6]
  const gate = integer(d[8])
  const eta = integer(d[9])
  if ((state !== 'listed' && state !== 'cancelled') || gate > eta) throw new Error('Invalid train')
  return {
    event: id(d[0]), receipt: id(d[1]), port: id(d[2]), run: id(d[3]),
    rev: integer(d[4], 1), posted: integer(d[5]), state, dest: id(d[7]),
    gate, eta, slots: integer(d[10]),
  }
}

function decodeAlert(raw: any): Rows['alerts'][number] {
  const d = tuple(raw, 'record-2', 12)
  const state = d[6]
  const start = integer(d[8])
  const end = integer(d[9])
  if ((state !== 'issued' && state !== 'lifted') || start >= end) throw new Error('Invalid alert')
  return {
    event: id(d[0]), receipt: id(d[1]), port: id(d[2]), bulletin: id(d[3]),
    rev: integer(d[4], 1), posted: integer(d[5]), state, target: d[7] === '*' ? '*' : id(d[7]),
    start, end, loss: integer(d[10]), delay: integer(d[11]),
  }
}

function pair(prime: Feed, estimate: string): Feed[] {
  return [prime, { ...prime, profile: estimate, claims: { ...prime.claims, basis: 'estimate-only' } }]
}

export const feeds: Feed[] = [
  ...pair({
    profile: 'line00-prime', role: 'loads', tool: 'read_text_file',
    claims: { basis: 'port-box', promise: 'arrival', weight: 'commercial-value' },
    decode: decodeLoad,
  }, 'line00-estimate'),
  ...pair({
    profile: 'line01-prime', role: 'trains', tool: 'git_show',
    claims: { basis: 'port-run', cutoff: 'inclusive', capacity: 'boxes' },
    decode: decodeTrain,
  }, 'line01-estimate'),
  ...pair({
    profile: 'line02-prime', role: 'alerts', tool: 'open_nodes',
    claims: { basis: 'port-bulletin', window: 'gate-half-open', effects: 'additive' },
    decode: decodeAlert,
  }, 'line02-estimate'),
]
