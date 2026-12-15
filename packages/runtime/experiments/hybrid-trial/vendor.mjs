const editions = {
  git_show: { rights: ['c06ed378ae42','076cad3f8209'], credits: ['716f19e93b6a','8d0196af7217'] },
  read_text_file: { rights: ['dca0b336b697','6a091fe26e6e'], credits: ['d2ad188365ea','d1c9af8fac4a'] },
  open_nodes: { rights: ['351947789049','34bac7b63df6'], credits: ['8db763517c82','44d231a78a53'] },
  read_query: { rights: ['67556f27442d','4e4fdc80e9c4'], credits: ['a23315a3f3cf','2963eb07f006'] },
  extra_rights: { rights: ['30c7fc75ebca','40cb1695bae3'] },
  extra_credits: { credits: ['ee2f0221c443','4013c742cc12'] }
}

export function ids(era,tool,role) {
  if (!['initial','change','reuse'].includes(era) || (tool.startsWith('extra_') && era !== 'reuse') ||
      !Array.isArray(editions[tool]?.[role])) throw new Error('Unknown edition')
  const pair = [...editions[tool][role]]
  if (era !== 'initial' && tool === 'git_show' && role === 'rights') pair.reverse()
  return pair
}

function clock(iso, reverse, precision) {
  const seconds = Date.parse(iso)/1000
  const floor = Math.floor(seconds/86400)*86400
  const epoch = reverse ? floor+86400 : floor
  const rate = reverse ? 1000 : 1000000
  return [epoch, String(Math.abs(seconds-epoch)*rate + Number(precision))]
}

function journal(r, reverse, fault, fields) {
  const [identity, posted, status, scope, from, until] = fields
  const tags = reverse ? {ALLOW:'P',DENY:'N',VOID:'X'} : {ALLOW:2,DENY:3,VOID:9}
  const row = {
    [identity]: [r.contract,r.revision],
    [posted]: clock(r.published,reverse,fault==='precision'),
    [status]: fault==='domain' ? (reverse ? 'U' : 0) : tags[r.effect]
  }
  if (r.effect !== 'VOID') {
    row[scope] = [r.id,r.master,r.market]
    row[from] = clock(r.start,reverse,false)
    row[until] = clock(r.end,reverse,false)
  }
  return row
}

function ledger(r,i,reverse,fault,fields) {
  const [owner, account] = fields
  const n = BigInt(r.credits)
  const net = fault==='domain' ? -1000000000n : n*1000000000n + (fault==='precision' ? 1n : 0n)
  const key = BigInt(i+1)*127n + n%73n
  const micro = 923456789012345678901234n + key*337n + n*1000000n
  const milli = 7083389671234567891n + key*17n
  const subtotal = micro*1000n + milli*1000000n
  const units = reverse ? [subtotal+net,micro,milli] : [micro,milli,subtotal-net]
  return {[owner]:r.team,[account]:units.map(String)}
}

export function encode(era,tool,role,{org,snapshot,profile,complete,rows},fault) {
  ids(era,tool,role)
  const later = era!=='initial'
  const rights = (reverse,...fields) => rows.map((r,i)=>journal(r,reverse,i===0?fault:undefined,fields))
  const credits = (reverse,...fields) => rows.map((r,i)=>ledger(r,i,reverse,i===0?fault:undefined,fields))
  switch(tool+'/'+role) {
    case 'git_show/rights':
      return {book:{tenant:org,cut:snapshot,edition:profile,closed:complete,events:rights(false,'ref','filed','act','target','lo','hi')}}
    case 'git_show/credits':
      return {cash:{desk:org,seal:snapshot,view:profile,full:complete,balances:credits(false,'owner','lots')}}
    case 'read_text_file/rights':
      return {registry:{group:org,asof:snapshot,copy:profile,whole:complete,changes:rights(true,'doc','stamp','kind','asset','begin','expire')}}
    case 'read_text_file/credits':
      return {balances:{office:org,freeze:snapshot,list:profile,final:complete,entries:credits(true,'crew','stack')}}
    case 'open_nodes/rights':
      if (later) return {archive:{header:{realm:org,instant:snapshot,lens:profile,all:complete},history:rights(true,'caseKey','release','verdict','object','on','off')}}
      return {licence:{unit:org,at:snapshot,mode:profile,ready:complete,trail:rights(false,'key','issue','flag','link','first','stop')}}
    case 'open_nodes/credits':
      return {fund:{branch:org,mark:snapshot,scope:profile,done:complete,items:credits(false,'cell','parts')}}
    case 'read_query/rights':
      return {audit:{firm:org,point:snapshot,basis:profile,total:complete,lines:rights(true,'pair','known','op','terms','lower','upper')}}
    case 'read_query/credits':
      if (later) return {settlement:{control:{issuer:org,token:snapshot,plan:profile,closed:complete},accounts:credits(false,'party','components')}}
      return {reserve:{company:org,epoch:snapshot,model:profile,entire:complete,postings:credits(true,'costCenter','buckets')}}
    case 'extra_rights/rights':
      return {deed:{publisher:org,release:snapshot,series:profile,sealed:complete,acts:rights(true,'instrument','notice','action','subject','opens','closes')}}
    case 'extra_credits/credits':
      return {pool:{entity:org,anchor:snapshot,scenario:profile,settled:complete,positions:credits(false,'division','tranches')}}
  }
}
