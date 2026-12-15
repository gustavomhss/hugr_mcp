import { get } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,39}$/);
const minute = z.int().min(0).max(100_000_000);
const inputSchema = z.strictObject({
  depot: id, start: minute, end: minute,
  bays: z.int().min(1).max(500),
  duration: z.int().min(1).max(1440),
}).refine(({ start, end, duration }) => duration <= end - start && end - start <= 1440,
  'The window must fit the duration and be at most 1440 minutes.');

const outputSchema = z.strictObject({
  decision: z.enum(['BOOK', 'CHECK', 'FULL']),
  first: minute.nullable(),
  unknown: z.int().min(0).max(1440),
  segments: z.array(z.strictObject({
    start: minute, end: minute, free: z.int().nullable(),
  })).min(1),
});

function pageSchema(depot, stream) {
  const row = z.strictObject({
    depot: z.literal(depot), id, rev: z.int().min(0).max(1_000_000),
    start: minute, end: minute, void: z.boolean(),
    bays: z.int().min(stream === 'limits' ? 0 : 1).max(500),
  }).refine(r => r.start < r.end);
  return z.strictObject({
    snapshot: id, rows: z.array(row).max(1000), next: id.nullable(),
  });
}

class UpstreamFailure extends Error {}
class InvalidEvidence extends Error {}

// A fresh connection per GET avoids retries on reused sockets. The same
// absolute deadline covers connection, response headers and the whole body.
async function readPage(url, pass, schema) {
  let body;
  try {
    const signal = AbortSignal.timeout(4000);
    const response = await new Promise((resolve, reject) => {
      get(url, {
        agent: false, signal, headers: { Authorization: 'Bearer ' + pass },
      }, resolve).on('error', reject).on('upgrade', (_, socket) => {
        socket.destroy();
        reject(new UpstreamFailure());
      });
    });
    if (response.statusCode !== 200) {
      response.destroy();
      throw new UpstreamFailure();
    }
    const chunks = [];
    for await (const chunk of response) chunks.push(chunk);
    signal.throwIfAborted();
    if (!response.complete) throw new UpstreamFailure();
    body = Buffer.concat(chunks);
  } catch {
    throw new UpstreamFailure();
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(body);
    return schema.parse(JSON.parse(decoded));
  } catch {
    throw new InvalidEvidence();
  }
}

async function collect(origin, pass, depot) {
  const data = { limits: [], jobs: [] };
  let snapshot;
  for (const stream of ['limits', 'jobs']) {
    const schema = pageSchema(depot, stream);
    const seen = new Set();
    let cursor;
    for (let page = 1; ; page++) {
      const url = new URL('/' + stream, origin);
      url.searchParams.set('depot', depot);
      if (snapshot) url.searchParams.set('snapshot', snapshot);
      if (cursor) url.searchParams.set('cursor', cursor);
      const result = await readPage(url, pass, schema);
      snapshot ??= result.snapshot;
      if (result.snapshot !== snapshot) throw new InvalidEvidence();
      data[stream].push(...result.rows);
      cursor = result.next;
      if (cursor === null) break;
      if (seen.has(cursor) || page === 10) throw new InvalidEvidence();
      seen.add(cursor);
    }
  }
  return data;
}

function liveRows(rows) {
  const latest = new Map();
  for (const row of rows) {
    const prev = latest.get(row.id);
    if (!prev || row.rev > prev.rev) latest.set(row.id, row);
  }
  for (const row of rows) {
    const winner = latest.get(row.id);
    if (winner.rev === row.rev && (winner.start !== row.start || winner.end !== row.end ||
        winner.void !== row.void || winner.bays !== row.bays)) throw new InvalidEvidence();
  }
  return [...latest.values()].filter(row => !row.void);
}

function evaluate({ start, end, bays, duration }, data) {
  // With at most 1440 slots we can use a dense calendar. Infinity stays
  // unknown even after subtracting jobs, including overlapping bookings.
  const free = new Float64Array(end - start).fill(Infinity);
  for (const stream of ['limits', 'jobs']) {
    for (const row of liveRows(data[stream])) {
      const stop = Math.min(end, row.end);
      for (let t = Math.max(start, row.start); t < stop; t++) {
        const i = t - start;
        free[i] = stream === 'limits' ? Math.min(free[i], row.bays) : free[i] - row.bays;
      }
    }
  }

  const segments = [];
  let first = null, unknown = 0, knownRun = 0, possibleRun = 0, possible = false;
  for (let i = 0; i < free.length; i++) {
    const t = start + i;
    const value = free[i] === Infinity ? null : free[i];
    if (value === null) unknown++;
    const last = segments.at(-1);
    if (last && last.free === value) last.end = t + 1;
    else segments.push({ start: t, end: t + 1, free: value });

    knownRun = value !== null && value >= bays ? knownRun + 1 : 0;
    possibleRun = value === null || value >= bays ? possibleRun + 1 : 0;
    if (knownRun === duration && first === null) first = t + 1 - duration;
    if (possibleRun >= duration) possible = true;
  }
  const decision = first !== null ? 'BOOK' : possible ? 'CHECK' : 'FULL';
  return { decision, first, unknown, segments };
}

function failure(text) {
  return { isError: true, content: [{ type: 'text', text }] };
}

const server = new McpServer({ name: 'yard-window', version: '1.0.0' });
server.registerTool('yard_window', {
  description: 'Find the first uninterrupted freight bay window and report remaining capacity in UTC minutes. Does not reserve bays.',
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema, outputSchema,
}, async input => {
  const { YARD_ORIGIN: origin, YARD_PASS: pass } = process.env;
  const match = origin?.match(/^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})$/);
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535 ||
      !pass || !/^[a-zA-Z0-9_-]{12,80}$/.test(pass)) {
    return failure('CONFIG Invalid yard provider settings.');
  }
  try {
    const data = await collect(origin, pass, input.depot);
    const result = evaluate(input, data);
    const text = result.decision + (result.first === null ? '' : ' at UTC minute ' + result.first);
    return { structuredContent: result, content: [{ type: 'text', text }] };
  } catch (err) {
    if (err instanceof UpstreamFailure) return failure('UPSTREAM Could not read a provider page.');
    return failure('EVIDENCE Inconsistent or invalid yard data.');
  }
});

await server.connect(new StdioServerTransport());
