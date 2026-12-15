import {open} from '../interop/bridge.mjs'
import {check,compile,identifier,normalize,select,sha} from './contract.mjs'

function bind(p,s){
  const loc=s.locator
  const vars={
    org:()=>s.org,snapshot:()=>s.snapshot,path:()=>identifier(loc.path),
    repo:()=>identifier(loc.repo),names:()=>[identifier(loc.name)],
    revision:()=>{
      check(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(identifier(loc.commit)))
      return loc.commit+':'+identifier(loc.path)
    },
    select:()=>{
      check(/^[a-z0-9]+$/.test(identifier(loc.ref)))
      return "SELECT pos, chunk FROM chunks WHERE ref = '"+loc.ref+"' ORDER BY pos"
    }
  }
  return Object.fromEntries(Object.entries(p.args).map(([k,v])=>[k,vars[v]()]))
}
function observations(graph, name) {
  check(object(graph) && Array.isArray(graph.entities) && Array.isArray(graph.relations))
  const entity = unique(graph.entities)
  check(object(entity) && entity.name === name && entity.entityType === 'export')
  const parts = entity.observations
  check(Array.isArray(parts) && parts.length > 0)
  const ordered = new Map()
  for (const part of parts) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):([\s\S]*)$/.exec(identifier(part))
    check(match && Number(match[2]) === parts.length)
    const pos = Number(match[1])
    check(pos <= parts.length && !ordered.has(pos))
    ordered.set(pos, match[3])
  }
  return parts.map((_, i) => ordered.get(i + 1)).join('')
}

function chunks(text) {
  check(typeof text === 'string' && text.startsWith('[') && text.endsWith(']'))
  // The result schema and base64 alphabet avoid any need to interpret Python escapes.
  const row = /\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}/y
  const separator = /\s*,\s*/y
  const pieces = []
  let cursor = 1
  while (cursor < text.length - 1) {
    if (pieces.length) {
      separator.lastIndex = cursor
      check(separator.test(text))
      cursor = separator.lastIndex
    }
    row.lastIndex = cursor
    const match = row.exec(text)
    check(match && Number(match[1]) === pieces.length)
    pieces.push(match[2])
    cursor = row.lastIndex
  }
  check(cursor === text.length - 1 && pieces.length > 0)
  const encoded = pieces.join('')
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.toString('base64') === encoded, 'Invalid base64')
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}

function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v)}
function unique(a){check(a.length===1);return a[0]}

// Only the trusted operator supplies launch commands, read permissions,
// physical locators and the independent digest of the accepted manifest.
export async function connect(servers,raw,index) {
  check(sha(raw)===index.manifestSha256,'untrusted_manifest')
  return openReader(servers,compile(raw),index,normalize)
}

export async function openReader(servers,profiles,index,decode) {
  check(Array.isArray(index.sources)&&index.sources.length<=100000,'index_size')
  const sources=structuredClone(index.sources)
  const session=await open({servers})
  return {
    close:session.close,
    async read(role,org,snapshot) {
      const {p,s}=select(profiles,sources,role,identifier(org),identifier(snapshot))
      const live=session.catalog.find(c=>c.server===s.server&&c.tool===p.tool)
      check(live&&live.pin===p.descriptor,'descriptor_drift')
      check(typeof s.sha256==='string'&&/^[a-f0-9]{64}$/.test(s.sha256),'missing_commitment')
      const data=await session.operation().call(s.server,p.tool,bind(p,s),p.codec==='graph'?'auto':'text')
      const text=p.codec==='graph'?observations(data,s.locator.name):p.codec==='chunks'?chunks(data):data
      return decode(p,s,text)
    }
  }
}
