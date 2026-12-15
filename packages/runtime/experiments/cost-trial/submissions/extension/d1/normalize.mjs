import {ok} from 'node:assert/strict'

function get(value, path) {
  for (const key of Array.isArray(path) ? path : [path]) {
    ok(value !== null && typeof value === 'object' &&
       Array.isArray(value) === (typeof key === 'number') && Object.hasOwn(value, key),
       'Invalid record shape')
    value = value[key]
  }
  return value
}

function id(value) {
  ok(typeof value === 'string' && value.length > 0, 'Missing ID')
  return value
}

function unsigned(value) {
  ok(typeof value === 'string' ? /^(?:0|[1-9][0-9]{0,39})$/.test(value)
    : Number.isSafeInteger(value) && value >= 0, 'Invalid unsigned value')
  return BigInt(value)
}

function whole(value, scale = 1n, deduction = 0n) {
  const n = unsigned(value) - deduction
  ok(n >= 0n, 'Negative balance')
  ok(n % scale === 0n, 'Inexact conversion')
  const result = Number(n / scale)
  ok(Number.isSafeInteger(result), 'Overflow')
  return result
}

const utc = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.000Z$/
function instant(value, scale) {
  if (scale === null) {
    ok(typeof value === 'string' && utc.test(value) && new Date(value).toISOString() === value,
      'Invalid UTC instant')
    return value
  }
  const iso = new Date(whole(value, scale) * 1000).toISOString()
  ok(utc.test(iso), 'Instant outside four-digit year range')
  return iso
}

function unique(set, key) {
  ok(!set.has(key), 'Duplicate record')
  set.add(key)
}

export function normalize(data, source, spec) {
  const [org, snapshot, profile, complete, rows] = spec.header.map(path => get(data, path))
  ok(org === source.org && snapshot === source.snapshot && profile === source.profile &&
     complete === true && Array.isArray(rows), 'Wrong or incomplete export')
  const ids = new Set()
  const revisions = new Set()
  return rows.map(row => {
    if (spec.role === 'credits') {
      const team = id(get(row, spec.team))
      unique(ids, team)
      const reserved = spec.reserved === undefined ? 0n : unsigned(get(row, spec.reserved))
      return {team, credits: whole(get(row, spec.amount), spec.scale, reserved)}
    }
    const field = i => get(row, spec.fields[i])
    const contract = id(field(0))
    const revision = whole(field(1))
    unique(revisions, JSON.stringify([contract, revision]))
    const published = instant(field(2), spec.scale)
    const effect = ['ALLOW','DENY','VOID'][spec.codes.indexOf(field(3))]
    ok(effect, 'Unknown effect')
    const base = {contract, revision, published, effect}
    if (effect === 'VOID') return base
    const target = id(field(4))
    unique(ids, target)
    const start = instant(field(7), spec.scale)
    const end = instant(field(8), spec.scale)
    ok(start < end, 'Invalid interval')
    return {...base, id: target, master: id(field(5)), market: id(field(6)), start, end}
  })
}
