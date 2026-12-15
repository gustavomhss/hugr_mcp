import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// Exact names learned from tools/list. The two supporting formats can be mixed.
const sources = {
  sheet: ['airing_sheet'],
  requests: ['sky_requests'],
  identity: ['cue_registry', 'audio_identities'],
  rights: ['permission_journal', 'grants_history'],
  quality: ['certification', 'instrument_clearance'],
  credits: ['team_credits', 'quota_snapshot']
};

const clients = [];
const routes = new Map();

async function connect({command, args, allow}) {
  const client = new Client({name: 'decision-consumer', version: '1.0.0'});
  clients.push(client);
  await client.connect(new StdioClientTransport({command, args, stderr: 'ignore'}));
  let cursor;
  const seen = new Set();
  const eligible = [];
  do {
    assert(!seen.has(cursor));
    seen.add(cursor);
    const page = await client.listTools(cursor === undefined ? {} : {cursor});
    for (const {name, annotations} of page.tools) {
      if (allow.includes(name) && annotations?.readOnlyHint === true && !annotations.destructiveHint) {
        eligible.push(name);
      }
    }
    cursor = page.nextCursor;
  } while (cursor != null);
  for (const name of eligible) {
    routes.set(name, routes.has(name) ? null : client);
  }
}

async function read(name, args) {
  const client = routes.get(name);
  assert(client);
  const result = await client.callTool({name, arguments: args});
  assert(!result.isError);
  if (result.structuredContent != null) return result.structuredContent;
  assert(result.content.length === 1 && result.content[0].type === 'text');
  return JSON.parse(result.content[0].text);
}

function instant(iso) {
  const seconds = Date.parse(iso) / 1000;
  assert(Number.isFinite(seconds));
  return seconds;
}

function fromISO(row) {
  const item = {...row};
  for (const field of ['start', 'end', 'published']) {
    if (item[field] != null) item[field] = instant(item[field]);
  }
  return item;
}

function fromOffset(dataset, row) {
  if (dataset === 'credits') return {team: row.account, credits: row.available};
  const [start, end] = row.window;
  const [first, second] = row.key;
  const item = {id: row.ref, start, end};
  if (dataset === 'identity') {
    return {...item, station: first, cue: second, master: row.audio};
  }
  if (dataset === 'rights') {
    const effect = new Map([[-1, 'DENY'], [0, 'VOID'], [1, 'ALLOW']]).get(row.action);
    assert(effect);
    return {...item, master: first, market: second, published: row.issued,
            contract: row.agreement, revision: row.version, effect};
  }
  assert(typeof row.open === 'boolean');
  return {...item, telescope: first, mode: second, published: row.issued,
          sequence: row.tie, status: row.open ? 'PASS' : 'HOLD', rate: row.perMin};
}

async function batch(dataset, {org, batch}) {
  const page = await read(sources[dataset][0], {tenant: org, dossier: batch});
  assert(page.complete === true && typeof page.snapshot === 'string');
  const items = page.items.map(fromISO);
  return {snapshot: page.snapshot, items: [...new Map(items.map(r => [r.id, r])).values()]};
}

async function support(dataset, org, snapshot) {
  const [cursorTool, offsetTool] = sources[dataset];
  const result = [];
  if (routes.has(cursorTool)) {
    const args = {org, snapshot};
    const seen = new Set();
    for (;;) {
      const page = await read(cursorTool, args);
      assert(page.complete === true && Array.isArray(page.entries));
      for (const row of page.entries) result.push(fromISO(row));
      if (page.next === null) return result;
      assert(typeof page.next === 'string' && !seen.has(page.next));
      seen.add(page.next);
      args.after = page.next;
    }
  }
  const scope = {org, version: snapshot};
  let total;
  for (;;) {
    const page = await read(offsetTool, {scope, offset: result.length});
    assert(page.integrity === 'ok' && Array.isArray(page.rows));
    assert(Number.isSafeInteger(page.remaining) && page.remaining >= 0);
    for (const row of page.rows) result.push(fromOffset(dataset, row));
    total ??= result.length + page.remaining;
    assert(total === result.length + page.remaining);
    if (page.remaining === 0) return result;
    assert(page.rows.length > 0);
  }
}

const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const distinct = values => [...new Set(values)].sort();
const ids = rows => distinct(rows.map(row => row.id));
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

function clearance(items, assignments, journal, asOf) {
  const contracts = new Map();
  for (const row of journal) {
    if (row.published > asOf) continue;
    const prior = contracts.get(row.contract);
    if (!prior || Number(row.revision) > Number(prior.revision)) contracts.set(row.contract, row);
  }
  const active = [...contracts.values()].filter(r => r.effect !== 'VOID');
  const byStation = Map.groupBy(assignments, r => r.station);
  const byMaster = Map.groupBy(active, r => r.master);
  return items.map(air => {
    const matches = (byStation.get(air.station) ?? []).filter(r =>
      r.cue === air.cue && r.start <= air.start && r.end >= air.end);
    const masters = distinct(matches.map(r => r.master));
    const finish = (decision, records) => ({id: air.id, decision, masters, evidence: ids(records)});
    if (!masters.length) return finish('UNMAPPED', matches);
    if (masters.length > 1) return finish('AMBIGUOUS', matches);

    const rights = (byMaster.get(masters[0]) ?? []).filter(r =>
      r.market === air.market && overlaps(r, air));
    const denials = rights.filter(r => r.effect === 'DENY');
    if (denials.length) return finish('DENIED', denials);
    const allows = rights.filter(r => r.effect === 'ALLOW').sort((a,b) => a.start - b.start);
    let through = air.start;
    for (const allow of allows) {
      if (allow.start > through) break;
      through = Math.max(through, allow.end);
    }
    return finish(through >= air.end ? 'CLEAR' : 'GAP', allows);
  });
}

function allocation(items, windows, credits, asOf) {
  const funds = new Map(credits.map(r => [r.team, Number(r.credits)]));
  const booked = new Map();
  const quality = Map.groupBy(windows.filter(r => r.published <= asOf)
    .sort((a, b) => b.published - a.published || b.sequence - a.sequence), r => r.telescope);

  items.sort((a, b) => b.priority - a.priority || a.start - b.start || byId(a, b));
  return items.map(request => {
    const {id, team, start, end, telescope, mode} = request;
    const winner = quality.get(telescope)?.find(r =>
      r.mode === mode && r.start <= start && start < r.end);
    const finish = (decision, conflicts = [], debit = 0) =>
      ({id, decision, quality: winner?.id ?? null, conflicts, debit});
    if (!winner || winner.status !== 'PASS') return finish('QUALITY');
    if (winner.end < end) return finish('EXPIRES');
    const reservations = booked.get(telescope) ?? [];
    const conflicts = reservations.filter(r => overlaps(r, request));
    if (conflicts.length) return finish('BUSY', ids(conflicts));
    const cost = Math.ceil((end - start) / 60) * winner.rate;
    const balance = funds.get(team) ?? 0;
    if (balance < cost) return finish('FUNDS');
    funds.set(team, balance - cost);
    reservations.push(request);
    booked.set(telescope, reservations);
    return finish('BOOKED', [], cost);
  });
}

async function solve(input) {
  const {task, org, asOf} = input;
  const [primary, secondary, last, decide] = task === 'one'
    ? ['sheet', 'identity', 'rights', clearance]
    : ['requests', 'quality', 'credits', allocation];
  let dataset = primary;
  try {
    const {snapshot, items} = await batch(primary, input);
    dataset = secondary;
    const first = await support(dataset, org, snapshot);
    dataset = last;
    const second = await support(dataset, org, snapshot);
    return {task, rows: decide(items, first, second, instant(asOf)).sort(byId)};
  } catch {
    return {task, error: dataset};
  }
}

const host = JSON.parse(readFileSync(process.argv[2], 'utf8'));
try {
  const connections = await Promise.allSettled(Object.values(host.servers).map(connect));
  for (const result of connections) {
    if (result.status === 'rejected') console.error('MCP discovery failed for one provider');
  }
  const lines = createInterface({input: process.stdin, crlfDelay: Infinity, terminal: false});
  for await (const line of lines) {
    const result = await solve(JSON.parse(line));
    process.stdout.write(JSON.stringify(result) + '\n');
  }
} finally {
  await Promise.allSettled(clients.map(client => client.close()));
}
