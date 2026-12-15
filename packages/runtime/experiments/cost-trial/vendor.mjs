const rights = (profiles, unit, codes, envelope, row) => ({profiles, unit, codes, envelope, row})
const credits = (profiles, scale, envelope, row) => ({profiles, scale, envelope, row})

const initial = {
  git_show: {
    rights: rights(['slate-87','slate-31'], 'ms', [41, 57, 62],
      (o,s,p,c,r) => ({edition:{owner:o, tree:s}, 'format.id':p, final:c, grants:r}),
      (a,b,d,e,details) => ({deed:[a,b], announced:d, ruling:e, ...details &&
        {target:{observer:details.id, source:details.master}, zone:details.market, span:[details.start,details.end]}})),
    credits: credits(['mint-53','mint-85'], 1000,
      (o,s,p,c,r) => ({stamp:[p,s,o], ledger:{sealed:c, entries:r}}),
      (t,n) => ({beneficiary:t, 'balance.mC':n})),
  },
  read_text_file: {
    rights: rights(['survey-X6','survey-X9'], 's', ['G','D','R'],
      (o,s,p,c,r) => ({agency:o, journal:{version:s, schema:p, closed:c, assertions:r}}),
      (a,b,d,e,details) => ({agreement:a, amendment:b, 'public.at':d, action:e, ...details &&
        {scope:[details.master,details.market,details.id], validity:{from:details.start, until:details.end}}})),
    credits: credits(['fund-7T','fund-2V'], 1,
      (o,s,p,c,r) => ({'client.code':o, extract:s, policy:p, ready:c, accounts:r}),
      (t,n) => ({owner:{team:t}, value:n})),
  },
  open_nodes: {
    rights: rights(['arc-C3','arc-B9'], 'iso', ['+','-','!'],
      (o,s,p,c,r) => ({graph:[o,s], kind:p, closure:{complete:c,nodes:r}}),
      (a,b,d,e,details) => ({ref:{key:a,serial:b}, notice:[e,d], ...details &&
        {arc:{from:details.id,to:details.master,region:details.market}, opens:details.start, shuts:details.end}})),
    credits: credits(['ring-94','ring-43'], 8,
      (o,s,p,c,r) => ({namespace:{issuer:o, freeze:s, view:p}, 'all.nodes':c, members:r}),
      (t,n) => ({node:[n,t]})),
  },
  read_query: {
    rights: rights(['vista-L5','vista-M8'], 'us', [1,'N',0],
      (o,s,p,c,r) => ({result:{header:[s,p,c,o], records:r}}),
      (a,b,d,e,details) => ({'contract.no':a, seq:b, release:d, flag:e, ...details &&
        {who:details.id, asset:details.master, place:details.market, bounds:[details.start,details.end]}})),
    credits: credits(['share-P3','share-R1'], 100,
      (o,s,p,c,r) => ({org:o, batch:{id:s, mode:p}, exhausted:c, result:r}),
      (t,n) => ({group_key:t, amount:n})),
  },
}
const change = {
  git_show: { rights:{...initial.git_show.rights, profiles:['slate-31','slate-87']} },
  read_text_file: {
    credits: credits(['fund-5N','fund-3L'], 20,
      (o,s,p,c,r) => ({header:[s,o], book:{variant:p, complete:c, lines:r}}),
      (t,n) => ({'for.team':t, amount:{ticks:n}})),
  },
  open_nodes: {
    rights: rights(['arc-H7','arc-J4'], 'us', [3,5,'X'],
      (o,s,p,c,r) => ({view:{tag:p,'graph.id':s, tenant:o}, payload:[c,r]}),
      (a,b,d,e,details) => ({link:[b,a], change:{code:e, issued:d}, ...details &&
        {scope:{id:details.id, plate:details.master, territory:details.market}, window:[details.start,details.end]}})),
  },
  read_query: {
    credits: credits(['share-S9','share-K6'], 10000,
      (o,s,p,c,r) => ({'report.id':s, basis:p, scope:[o,c], body:{balances:r}}),
      (t,n) => ({position:[t,{quanta:n}]})),
  },
}
function dialect(era,tool,role) {
  if (!['initial','change'].includes(era) || !Object.hasOwn(initial, tool) || !Object.hasOwn(initial[tool],role)) {
    throw new Error('unexpected dialect')
  }
  return (era === 'change' && change[tool]?.[role]) || initial[tool][role]
}
export function ids(era,tool,role) {
  return [...dialect(era,tool,role).profiles]
}
function instant(unit, iso, faulty = false) {
  if (unit === 'iso') return faulty ? iso.replace(/\.000Z$/, '.001Z') : iso
  const seconds = BigInt(Date.parse(iso)) / 1000n
  if (unit === 's' && faulty) return seconds.toString()+'.1'
  return (seconds * {s:1n,ms:1000n,us:1000000n}[unit] + (faulty ? 1n : 0n)).toString()
}
export function encode(era,tool,role,{org,snapshot,profile,complete,rows},fault) {
  const d = dialect(era,tool,role)
  const raw = rows.map((r,i) => {
    const precision = i === 0 && fault === 'precision'
    const domain = i === 0 && fault === 'domain'
    if (role === 'credits') {
      const credits = domain ? 9007199254740992n : BigInt(r.credits)
      const scaled = credits * BigInt(d.scale)
      const value = precision ? d.scale === 1 ? scaled+'.0' : String(scaled+1n) : String(scaled)
      return d.row(r.team, value)
    }
    const effect = domain ? 'UNKNOWN' : d.codes[['ALLOW','DENY','VOID'].indexOf(r.effect)]
    return d.row(r.contract,r.revision,instant(d.unit,r.published,precision),effect,
      r.effect === 'VOID' ? undefined : {...r, start:instant(d.unit,r.start), end:instant(d.unit,r.end)})
  })
  return d.envelope(org,snapshot,profile,complete,raw)
}
