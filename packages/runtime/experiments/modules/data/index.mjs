import {isDeepStrictEqual} from 'node:util'

export function index(rows, key, equal=isDeepStrictEqual) {
  const result = new Map()
  for (const row of rows) {
    const id = key(row)
    if (id == null) throw new Error('missing_key')
    if (!result.has(id)) result.set(id,row)
    else if (!equal(result.get(id),row)) throw new Error('conflicting_duplicate')
  }
  return result
}

export function group(rows,key) {
  const result = new Map()
  for (const row of rows) {
    const id = key(row)
    if (id == null) throw new Error('missing_key')
    if (!result.has(id)) result.set(id,[])
    result.get(id).push(row)
  }
  return result
}

// One-to-one full outer join. The inputs are already indexed and conflict checked.
export function reconcile(left,right) {
  const matched = [], leftOnly = [], rightOnly = []
  for (const [id,row] of left) {
    if (right.has(id)) matched.push([row,right.get(id)])
    else leftOnly.push(row)
  }
  for (const [id,row] of right) if (!left.has(id)) rightOnly.push(row)
  return {matched,leftOnly,rightOnly}
}

export function sumInt(values) {
  let total=0
  for (const value of values) {
    if (!Number.isSafeInteger(value) || !Number.isSafeInteger(total+=value)) throw new Error('unsafe_integer')
  }
  return total
}

export async function mapLimit(items, concurrency, fn, signal) {
  if (!Number.isInteger(concurrency) || concurrency<1 || concurrency>64) throw new RangeError('invalid_concurrency')
  const stop = new AbortController()
  const abort = signal ? AbortSignal.any([signal,stop.signal]) : stop.signal
  const out = new Array(items.length)
  let i=0
  async function work() {
    while (i<items.length) {
      abort.throwIfAborted()
      const n=i++
      try { out[n]=await fn(items[n],n,abort) }
      catch (error) { stop.abort(error); throw error }
    }
  }
  abort.throwIfAborted()
  await Promise.all(Array.from({length:Math.min(items.length,concurrency)},work))
  abort.throwIfAborted()
  return out
}
