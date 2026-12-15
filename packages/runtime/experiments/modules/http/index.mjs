import {setTimeout as sleep} from 'node:timers/promises'

export class ReadError extends Error {
  constructor(code, status) {
    super(code)
    this.code = code
    this.status = status
  }
}

function limit(n, max) {
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new RangeError('invalid_limit')
  return n
}

async function json(response, maxBytes) {
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body ?? []) {
    bytes += chunk.byteLength
    if (bytes > maxBytes) throw new ReadError('body_limit')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)))
  } catch {
    throw new ReadError('invalid_json')
  }
}

// Construct one per operation. Reserve attempts synchronously, including retries.
export function client({origin, headers, signal, timeoutMs=5000, maxReads=32,
  maxBytes=1048576, retry=[], backoffMs=0, fetchImpl=fetch}) {
  const base = new URL(origin)
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password ||
      base.hash || base.search || base.pathname !== '/') throw new Error('invalid_origin')
  limit(maxReads, 10000)
  limit(timeoutMs, 300000)
  limit(maxBytes, 16777216)
  limit(backoffMs+1, 30001)
  const statuses = new Set(retry)
  if ([...statuses].some(s => ![408,425,429,500,502,503,504].includes(s))) throw new Error('invalid_retry')
  const fixed = new Headers(headers)
  let reads = 0

  async function get(path, {query={}, parse=x=>x}={}) {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('invalid_path')
    const url = new URL(path, base)
    if (url.origin !== base.origin || url.username || url.password || url.hash) throw new Error('invalid_path')
    for (const [key,value] of Object.entries(query)) {
      if (value === undefined) continue
      url.searchParams.delete(key)
      for (const v of Array.isArray(value) ? value : [value]) url.searchParams.append(key, String(v))
    }
    const deadline = AbortSignal.timeout(timeoutMs)
    const abort = signal ? AbortSignal.any([signal,deadline]) : deadline
    for (let n=0; ; n++) {
      abort.throwIfAborted()
      if (reads >= maxReads) throw new ReadError('read_limit')
      reads++
      const response = await fetchImpl(url, {method:'GET', headers:fixed, redirect:'error', signal:abort})
      if (response.ok) return parse(await json(response,maxBytes), response.headers)
      await response.body?.cancel()
      if (n || !statuses.has(response.status)) throw new ReadError('http_error',response.status)
      const after = response.headers.get('retry-after')
      const delay = after === null ? 0 : /^\d+$/.test(after) ? Number(after)*1000 : Date.parse(after)-Date.now()
      const wait = Math.max(backoffMs,delay)
      if (!Number.isFinite(wait) || wait >= timeoutMs) throw new ReadError('retry_deferred',response.status)
      if (wait > 0) await sleep(wait,undefined,{signal:abort})
    }
  }

  async function pages(path, {query={}, cursor='cursor', maxPages=10, maxRows=10000,
                              parse=x=>x}={}) {
    limit(maxPages,1000)
    limit(maxRows,1000000)
    const args = {...query}
    const seen = new Set()
    const rows = []
    for (let i=0; i<maxPages; i++) {
      if (args[cursor] !== undefined) {
        const key = String(args[cursor])
        if (seen.has(key)) throw new ReadError('cursor_cycle')
        seen.add(key)
      }
      const {items,next} = await get(path,{query:args,parse})
      if (!Array.isArray(items) || rows.length+items.length > maxRows) throw new ReadError('invalid_rows')
      for (const item of items) rows.push(item)
      if (next === null) return rows
      if (!(typeof next === 'string' && next.length) && !Number.isSafeInteger(next)) throw new ReadError('invalid_cursor')
      args[cursor] = next
    }
    throw new ReadError('page_limit')
  }
  return {get,pages,get reads(){return reads}}
}
