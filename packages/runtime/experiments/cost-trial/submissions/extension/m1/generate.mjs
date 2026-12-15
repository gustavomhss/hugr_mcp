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

// Profiles of the same feed share a layout but can differ in meaning.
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
}, { 'slate-87': { clock: 'ingested' }, 'slate-31': {} });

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
  unitsPerCredit: 20,
  envelope: {
    org: ['header', 1], snapshot: ['header', 0], profile: ['book', 'variant'],
    complete: ['book', 'complete'], rows: ['book', 'lines'],
  },
  fields: { team: ['for.team'], credits: ['amount', 'ticks'] },
}, { 'fund-3L': { coverage: 'opening-gross' }, 'fund-5N': {} });

feed('open_nodes', 'rights', {
  time: 'us', codes: { ALLOW: 3, DENY: 5, VOID: 'X' },
  envelope: {
    org: ['view', 'tenant'], snapshot: ['view', 'graph.id'], profile: ['view', 'tag'],
    complete: ['payload', 0], rows: ['payload', 1],
  },
  fields: {
    contract: ['link', 1], revision: ['link', 0],
    published: ['change', 'issued'], effect: ['change', 'code'],
    id: ['scope', 'id'], master: ['scope', 'plate'], market: ['scope', 'territory'],
    start: ['window', 0], end: ['window', 1],
  },
}, { 'arc-J4': { identity: 'contract-revision-with-edition-instead-of-master' }, 'arc-H7': {} });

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
  unitsPerCredit: 10000,
  envelope: {
    org: ['scope', 0], snapshot: ['report.id'], profile: ['basis'],
    complete: ['scope', 1], rows: ['body', 'balances'],
  },
  fields: { team: ['position', 0], credits: ['position', 1, 'quanta'] },
}, { 'share-S9': {}, 'share-K6': { identity: 'project' } });

// Version 1 can only scale a single raw value. Gross alone is unspendable
// until reserved is subtracted, so exclude this profile before selection.
feed('read_text_file', 'credits', {
  unitsPerCredit: 1000,
  envelope: {
    org: ['org'], snapshot: ['snapshot'], profile: ['profile'],
    complete: ['complete'], rows: ['rows'],
  },
  fields: { team: ['team'], credits: ['gross'] },
}, { 'QZ-91': { coverage: 'unsupported-gross-minus-reserved' } });

const manifest = { version: 'semantic-export/1', profiles };
writeFileSync(new URL('manifest.json', import.meta.url), JSON.stringify(manifest, null, 2) + '\n');
