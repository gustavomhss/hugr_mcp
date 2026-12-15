import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const tools = JSON.parse(readFileSync(new URL('tools.json', import.meta.url), 'utf8'));
const profiles = [];
const requirements = {
  rights: {
    scope: 'org', version: 'snapshot', coverage: 'all-revisions',
    identity: 'contract-revision', clock: 'published', interval: 'half-open',
  },
  credits: {
    scope: 'org', version: 'snapshot', coverage: 'opening-net',
    identity: 'team', pool: 'all-telescopes', absent: 'zero',
  },
};

// Only the meaning of a feed varies between the two published profiles.
function feed(tool, role, layout, variants) {
  assert(Object.hasOwn(tools, tool));
  for (const [id, changes] of Object.entries(variants)) {
    assert(!profiles.some(p => p.id === id), id);
    for (const key of Object.keys(changes)) {
      assert(Object.hasOwn(requirements[role], key));
      assert.notEqual(changes[key], requirements[role][key]);
    }
    profiles.push({
      id, tool, ...tools[tool], role,
      claims: { ...requirements[role], ...changes },
      ...layout,
    });
  }
}

feed('git_show', 'rights', {
  time: 'ms', codes: { ALLOW: 41, DENY: 57, VOID: 62 },
  envelope: {
    org: ['edition', 'owner'], snapshot: ['edition', 'tree'],
    profile: ['format.id'], complete: ['final'], rows: ['grants'],
  },
  fields: {
    contract: ['deed', 0], revision: ['deed', 1],
    published: ['announced'], effect: ['ruling'],
    id: ['target', 'observer'], master: ['target', 'source'], market: ['zone'],
    start: ['span', 0], end: ['span', 1],
  },
}, { 'slate-87': {}, 'slate-31': { clock: 'ingested' } });

feed('git_show', 'credits', {
  unitsPerCredit: 1000,
  envelope: {
    org: ['stamp', 2], snapshot: ['stamp', 1], profile: ['stamp', 0],
    complete: ['ledger', 'sealed'], rows: ['ledger', 'entries'],
  },
  fields: { team: ['beneficiary'], credits: ['balance.mC'] },
}, { 'mint-85': { coverage: 'forecast-closing-net' }, 'mint-53': {} });

feed('read_text_file', 'rights', {
  time: 's', codes: { ALLOW: 'G', DENY: 'D', VOID: 'R' },
  envelope: {
    org: ['agency'], snapshot: ['journal', 'version'], profile: ['journal', 'schema'],
    complete: ['journal', 'closed'], rows: ['journal', 'assertions'],
  },
  fields: {
    contract: ['agreement'], revision: ['amendment'],
    published: ['public.at'], effect: ['action'],
    id: ['scope', 2], master: ['scope', 0], market: ['scope', 1],
    start: ['validity', 'from'], end: ['validity', 'until'],
  },
}, { 'survey-X9': { clock: 'signed' }, 'survey-X6': {} });

feed('read_text_file', 'credits', {
  unitsPerCredit: 1,
  envelope: {
    org: ['client.code'], snapshot: ['extract'], profile: ['policy'],
    complete: ['ready'], rows: ['accounts'],
  },
  fields: { team: ['owner', 'team'], credits: ['value'] },
}, { 'fund-7T': {}, 'fund-2V': { coverage: 'opening-gross' } });

feed('open_nodes', 'rights', {
  time: 'iso', codes: { ALLOW: '+', DENY: '-', VOID: '!' },
  envelope: {
    org: ['graph', 0], snapshot: ['graph', 1], profile: ['kind'],
    complete: ['closure', 'complete'], rows: ['closure', 'nodes'],
  },
  fields: {
    contract: ['ref', 'key'], revision: ['ref', 'serial'],
    published: ['notice', 1], effect: ['notice', 0],
    id: ['arc', 'from'], master: ['arc', 'to'], market: ['arc', 'region'],
    start: ['opens'], end: ['shuts'],
  },
}, { 'arc-C3': {}, 'arc-B9': { identity: 'contract-revision-with-edition-instead-of-master' } });

feed('open_nodes', 'credits', {
  unitsPerCredit: 8,
  envelope: {
    org: ['namespace', 'issuer'], snapshot: ['namespace', 'freeze'],
    profile: ['namespace', 'view'], complete: ['all.nodes'], rows: ['members'],
  },
  fields: { team: ['node', 1], credits: ['node', 0] },
}, { 'ring-43': { pool: 'primary-telescope' }, 'ring-94': {} });

feed('read_query', 'rights', {
  time: 'us', codes: { ALLOW: 1, DENY: 'N', VOID: 0 },
  envelope: {
    org: ['result', 'header', 3], snapshot: ['result', 'header', 0],
    profile: ['result', 'header', 1], complete: ['result', 'header', 2],
    rows: ['result', 'records'],
  },
  fields: {
    contract: ['contract.no'], revision: ['seq'],
    published: ['release'], effect: ['flag'],
    id: ['who'], master: ['asset'], market: ['place'],
    start: ['bounds', 0], end: ['bounds', 1],
  },
}, { 'vista-M8': { interval: 'closed' }, 'vista-L5': {} });

feed('read_query', 'credits', {
  unitsPerCredit: 100,
  envelope: {
    org: ['org'], snapshot: ['batch', 'id'], profile: ['batch', 'mode'],
    complete: ['exhausted'], rows: ['result'],
  },
  fields: { team: ['group_key'], credits: ['amount'] },
}, { 'share-P3': {}, 'share-R1': { identity: 'project' } });

const manifest = { version: 'semantic-export/1', profiles };
writeFileSync(new URL('manifest.json', import.meta.url), JSON.stringify(manifest, null, 2) + '\n');
