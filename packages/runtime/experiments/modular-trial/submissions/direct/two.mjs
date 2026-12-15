import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
const minute = z.int().min(0).max(100_000_000);
const distinctIds = max => z.array(id).min(1).max(max)
  .refine(ids => new Set(ids).size === ids.length, 'Duplicate ID');
const claimSchema = z.strictObject({
  id, version: z.int().min(1).max(9999), node: id,
  market: z.union([id, z.literal('*')]), start: minute, end: minute,
  effect: z.enum(['ALLOW', 'DENY', 'RETRACT']),
}).refine(row => row.start < row.end, 'Claim interval must be nonempty');
const inputSchema = z.strictObject({
  start: minute, end: minute, works: distinctIds(40), markets: distinctIds(20),
  catalog: z.array(z.strictObject({ id, parent: id.nullable() })).min(1).max(3000),
  claims: z.array(claimSchema).max(5000),
}).refine(q => q.start < q.end && q.end - q.start <= 525600,
  'Query must cover 1 to 525600 minutes.');

const count = z.int().nonnegative();
const spanSchema = z.strictObject({
  start: minute, end: minute, status: z.enum(['OPEN', 'CLOSED', 'DISPUTED', 'UNKNOWN']),
  ids: z.array(id),
});
const outputSchema = z.strictObject({
  decision: z.enum(['HOLD', 'REVIEW', 'PUBLISH']),
  totals: z.strictObject({ OPEN: count, CLOSED: count, DISPUTED: count, UNKNOWN: count }),
  schedules: z.array(z.strictObject({
    work: id, market: id, spans: z.array(spanSchema).min(1),
  })).min(1),
});

function catalogParents({ catalog, works, claims }) {
  const parent = new Map(catalog.map(row => [row.id, row.parent]));
  if (parent.size !== catalog.length || works.some(w => !parent.has(w)) ||
      claims.some(c => !parent.has(c.node))) return null;

  // Certify each path once, including branches unrelated to the requested works.
  const valid = new Set();
  for (const node of parent.keys()) {
    if (valid.has(node)) continue;
    const path = new Set();
    for (let at = node; at !== null && !valid.has(at); at = parent.get(at)) {
      if (!parent.has(at) || path.has(at)) return null;
      path.add(at);
    }
    for (const at of path) valid.add(at);
  }
  return parent;
}

function currentClaims(claims) {
  const latest = new Map();
  for (const c of claims) {
    const prev = latest.get(c.id);
    if (!prev || c.version > prev.version) latest.set(c.id, c);
  }
  for (const c of claims) {
    const top = latest.get(c.id);
    if (top.version === c.version && (top.node !== c.node || top.market !== c.market ||
        top.start !== c.start || top.end !== c.end || top.effect !== c.effect)) return null;
  }
  return [...latest.values()].filter(c => c.effect !== 'RETRACT');
}

function workEvents(work, parent, claims, start, end) {
  const distance = new Map();
  for (let node = work; node !== null; node = parent.get(node)) {
    distance.set(node, distance.size);
  }
  const events = [];
  for (const claim of claims) {
    if (!distance.has(claim.node) || claim.start >= end || claim.end <= start) continue;
    // Two ranks per ancestor. Even the wildcard outranks a more distant exact match.
    const rank = 2 * distance.get(claim.node) + (claim.market === '*' ? 1 : 0);
    events.push({ at: Math.max(claim.start, start), rank, claim, add: true });
    if (claim.end < end) events.push({ at: claim.end, rank, claim, add: false });
  }
  events.sort((a, b) => a.at - b.at);
  return { events, ranks: distance.size * 2 };
}

const unknown = { status: 'UNKNOWN', ids: [] };

// Each leaf represents a specificity rank. Internal counts let us find the
// first occupied rank in logarithmic time even on a 3000-node chain.
class ActiveRanks {
  constructor(ranks) {
    this.base = 2 ** Math.ceil(Math.log2(ranks));
    this.counts = new Uint16Array(2 * this.base);
    this.groups = new Map();
  }

  update({ rank, claim, add }) {
    let group = this.groups.get(rank);
    if (!group) {
      group = { active: new Set() };
      this.groups.set(rank, group);
    }
    if (add) group.active.add(claim);
    else group.active.delete(claim);
    group.cached = null;
    for (let i = this.base + rank; i; i >>= 1) this.counts[i] += add ? 1 : -1;
  }

  winner() {
    if (!this.counts[1]) return unknown;
    let i = 1;
    while (i < this.base) {
      i *= 2;
      if (!this.counts[i]) i++;
    }
    const group = this.groups.get(i - this.base);
    if (!group.cached) {
      let allow = false, deny = false;
      const ids = [];
      for (const claim of group.active) {
        ids.push(claim.id);
        if (claim.effect === 'ALLOW') allow = true;
        else deny = true;
      }
      const status = allow && deny ? 'DISPUTED' : allow ? 'OPEN' : 'CLOSED';
      group.cached = { status, ids: ids.sort() };
    }
    return group.cached;
  }
}

function sweep({ events, ranks }, market, start, end) {
  const active = new ActiveRanks(ranks);
  const spans = [];
  let previous, cursor = start;
  function append(until) {
    if (cursor === until) return;
    const winner = active.winner();
    // Each ID has just one interval. An update to the winning group
    // necessarily changes its ID set and invalidates its cached result.
    if (winner === previous) spans.at(-1).end = until;
    else spans.push({ start: cursor, end: until, ...winner });
    previous = winner;
    cursor = until;
  }
  for (const event of events) {
    if (event.claim.market !== '*' && event.claim.market !== market) continue;
    append(event.at);
    active.update(event);
  }
  append(end);
  return spans;
}

function failure(text) {
  return { isError: true, content: [{ type: 'text', text }] };
}

const server = new McpServer({ name: 'exhibit-clearance', version: '1.0.0' });
server.registerTool('exhibit_clearance', {
  description: 'Evaluate catalog ancestry and amended rights claims to report exhibition clearance by work, market and UTC minute.',
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema, outputSchema,
}, input => {
  const parent = catalogParents(input);
  if (!parent) return failure('CATALOG Invalid ancestry or catalog reference.');
  const claims = currentClaims(input.claims);
  if (!claims) return failure('CONFLICT Incompatible copies of a latest claim.');
  const totals = { OPEN: 0, CLOSED: 0, DISPUTED: 0, UNKNOWN: 0 };
  const schedules = [];
  const { start, end, works, markets } = input;
  markets.sort();
  for (const work of works.sort()) {
    const timeline = workEvents(work, parent, claims, start, end);
    // Markets without any applicable exact claim share the wildcard timeline.
    const represented = new Set(timeline.events.map(event => event.claim.market));
    let wildcardSpans;
    for (const market of markets) {
      const spans = represented.has(market)
        ? sweep(timeline, market, start, end)
        : (wildcardSpans ??= sweep(timeline, '*', start, end));
      for (const span of spans) totals[span.status] += span.end - span.start;
      schedules.push({ work, market, spans });
    }
  }
  const decision = totals.CLOSED ? 'HOLD' : totals.UNKNOWN || totals.DISPUTED ? 'REVIEW' : 'PUBLISH';
  const text = decision + ' across ' + schedules.length + ' work and market pairs.';
  return { structuredContent: { decision, totals, schedules }, content: [{ type: 'text', text }] };
});

await server.connect(new StdioServerTransport());
