import {createHash} from 'node:crypto'

function canonical(x, stack) {
  if (x===null || typeof x==='string' || typeof x==='boolean' || Number.isFinite(x)) return JSON.stringify(x)
  if (typeof x!=='object' || stack.has(x)) throw new TypeError('invalid_json')
  stack.add(x)
  let text
  if (Array.isArray(x)) {
    text='['+Array.from(x,v=>canonical(v,stack)).join(',')+']'
  } else {
    if (Object.getPrototypeOf(x)!==Object.prototype && Object.getPrototypeOf(x)!==null) throw new TypeError('invalid_record')
    text='{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k],stack)).join(',')+'}'
  }
  stack.delete(x)
  return text
}

export function digest(value) {
  return createHash('sha256').update(canonical(value,new Set())).digest('hex')
}

// Keep references and content fingerprints, never the supplied rows.
export function evidence(max=1000) {
  if (!Number.isSafeInteger(max) || max<1 || max>100000) throw new RangeError('invalid_limit')
  const refs = new Map()
  function add(source,id,row) {
    if (![source,id].every(s=>typeof s==='string' && s.length && s.length<=256)) throw new Error('invalid_reference')
    const key=JSON.stringify([source,id])
    const sha256=digest(row)
    if (refs.has(key)) {
      if (refs.get(key).sha256!==sha256) throw new Error('conflicting_evidence')
    } else {
      if (refs.size>=max) throw new Error('evidence_limit')
      refs.set(key,Object.freeze({source,id,sha256}))
    }
    return refs.get(key)
  }
  return {add,list:()=>[...refs.values()]}
}
