// Each path is a literal key or an array of literal keys and numeric indices.
// Only contracts meeting the requested business semantics are listed here.
function rights(tool, header, scale, codes, fields) {
  return {role: 'rights', tool, header, scale, codes, fields}
}
function credits(tool, header, scale, team, amount) {
  return {role: 'credits', tool, header, scale, team, amount}
}

// Header order: org, snapshot, profile, complete, rows.
// Rights fields: contract, revision, publication, effect, id, master, market, start, end.
// Scale is units per credit or per second, with null indicating UTC text.
export const profiles = new Map([
  ['slate-87', rights('git_show',
    [['edition','owner'], ['edition','tree'], 'format.id', 'final', 'grants'],
    1000n, [41,57,62],
    [['deed',0], ['deed',1], 'announced', 'ruling', ['target','observer'],
      ['target','source'], 'zone', ['span',0], ['span',1]])],
  ['mint-53', credits('git_show',
    [['stamp',2], ['stamp',1], ['stamp',0], ['ledger','sealed'], ['ledger','entries']],
    1000n, 'beneficiary', 'balance.mC')],
  ['survey-X6', rights('read_text_file',
    ['agency', ['journal','version'], ['journal','schema'], ['journal','closed'], ['journal','assertions']],
    1n, ['G','D','R'],
    ['agreement','amendment','public.at','action',['scope',2],['scope',0],
      ['scope',1],['validity','from'],['validity','until']])],
  ['fund-7T', credits('read_text_file',
    ['client.code','extract','policy','ready','accounts'],
    1n, ['owner','team'], 'value')],
  ['arc-C3', rights('open_nodes',
    [['graph',0], ['graph',1], 'kind', ['closure','complete'], ['closure','nodes']],
    null, ['+','-','!'],
    [['ref','key'], ['ref','serial'], ['notice',1], ['notice',0], ['arc','from'],
      ['arc','to'], ['arc','region'], 'opens','shuts'])],
  ['ring-94', credits('open_nodes',
    [['namespace','issuer'], ['namespace','freeze'], ['namespace','view'], 'all.nodes','members'],
    8n, ['node',1], ['node',0])],
  ['vista-L5', rights('read_query',
    [['result','header',3], ['result','header',0], ['result','header',1],
      ['result','header',2], ['result','records']],
    1000000n, [1,'N',0],
    ['contract.no','seq','release','flag','who','asset','place',['bounds',0],['bounds',1]])],
  ['share-P3', credits('read_query',
    ['org',['batch','id'],['batch','mode'],'exhausted','result'],
    100n, 'group_key','amount')]
])
