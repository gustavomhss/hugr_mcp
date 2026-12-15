import { createHash } from 'node:crypto';
import { open } from './bridge.mjs';

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function identifier(value) {
  requireValid(typeof value === 'string' && value.length > 0, 'Invalid identifier');
  return value;
}

function select(index, role, org, snapshot) {
  identifier(org);
  identifier(snapshot);
  requireValid(role === 'rights' || role === 'credits', 'Unsupported role');
  const coverage = role === 'rights' ? 'all-revisions' : 'opening-net';
  const matches = index.filter(a => a.role === role && a.org === org &&
    a.snapshot === snapshot && a.coverage === coverage);
  requireValid(matches.length === 1, 'Expected one authoritative source');
  const source = matches[0];
  requireValid(typeof source.sha256 === 'string' && /^[0-9a-f]{64}$/.test(source.sha256),
    'Invalid attestation digest');
  return source;
}

function assembleNode(result, name) {
  requireValid(Array.isArray(result?.entities) && result.entities.length === 1,
    'Expected one entity');
  const entity = result.entities[0];
  requireValid(entity?.name === name && entity.entityType === 'export', 'Wrong entity');
  const parts = entity.observations;
  requireValid(Array.isArray(parts) && parts.length > 0, 'Missing observations');
  const ordered = new Array(parts.length);
  for (const part of parts) {
    const match = /^([1-9]\d*)\/([1-9]\d*):/.exec(identifier(part));
    requireValid(match && Number(match[2]) === parts.length, 'Invalid fragment count');
    const offset = Number(match[1]) - 1;
    requireValid(offset < parts.length && ordered[offset] === undefined,
      'Invalid or duplicate fragment');
    ordered[offset] = part.slice(match[0].length);
  }
  return ordered.join('');
}

function assembleQuery(text) {
  // Parse only the repr of these two columns. Base64 never needs Python escaping.
  requireValid(typeof text === 'string' && text.startsWith('[') && text.endsWith(']'),
    'Invalid query result');
  const row = /\s*\{\s*'pos'\s*:\s*(0|[1-9]\d*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}\s*/y;
  const chunks = [];
  let cursor = 1;
  while (cursor < text.length - 1) {
    if (chunks.length) requireValid(text[cursor++] === ',', 'Missing row separator');
    row.lastIndex = cursor;
    const match = row.exec(text);
    requireValid(match && Number(match[1]) === chunks.length, 'Invalid or missing chunk');
    chunks.push(match[2]);
    cursor = row.lastIndex;
  }
  const encoded = chunks.join('');
  const bytes = Buffer.from(encoded, 'base64');
  requireValid(bytes.length && bytes.toString('base64') === encoded, 'Invalid base64');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

async function fetchExport(op, server, tool, locator) {
  switch (tool) {
    case 'read_text_file':
      return op.call(server, tool, { path: identifier(locator.path) }, 'text');
    case 'git_show': {
      const commit = identifier(locator.commit);
      requireValid(!/^HEAD(?:$|[~^:@])/.test(commit), 'Expected pinned revision');
      return op.call(server, tool, {
        repo_path: identifier(locator.repo),
        revision: commit + ':' + identifier(locator.path),
      }, 'text');
    }
    case 'open_nodes': {
      const name = identifier(locator.name);
      return assembleNode(await op.call(server, tool, { names: [name] }), name);
    }
    case 'read_query': {
      const ref = identifier(locator.ref);
      requireValid(/^[a-z0-9]+$/.test(ref), 'Invalid reference');
      const query = "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
      return assembleQuery(await op.call(server, tool, { query }, 'text'));
    }
    default:
      throw new Error('Unsupported source tool');
  }
}

function timestamp(ms) {
  requireValid(Number.isSafeInteger(ms) && ms % 1000 === 0, 'Invalid timestamp');
  return new Date(ms).toISOString();
}

function unique(seen, key) {
  requireValid(!seen.has(key), 'Duplicate record');
  seen.add(key);
}

function rights(records) {
  const revisions = new Set();
  const ids = new Set();
  return records.map(row => {
    requireValid(Array.isArray(row), 'Invalid rights record');
    const [contract, revision, issued, code, id, master, market, start, end] = row;
    identifier(contract);
    requireValid(Number.isSafeInteger(revision) && revision >= 0, 'Invalid revision');
    unique(revisions, JSON.stringify([contract, revision]));
    const common = { contract, revision, published: timestamp(issued) };
    if (code === 0) {
      requireValid(row.length === 4, 'Invalid void record');
      return { ...common, effect: 'VOID' };
    }
    requireValid(row.length === 9 && (code === 1 || code === -1), 'Invalid effect or record size');
    unique(ids, identifier(id));
    requireValid(start < end, 'Invalid time interval');
    return { ...common, effect: code === 1 ? 'ALLOW' : 'DENY', id,
      master: identifier(master), market: identifier(market),
      start: timestamp(start), end: timestamp(end) };
  });
}

function credits(records) {
  const teams = new Set();
  return records.map(row => {
    requireValid(row && typeof row === 'object' && !Array.isArray(row) &&
      Object.keys(row).length === 2, 'Invalid credit record');
    const team = identifier(row.who);
    unique(teams, team);
    const milli = row.milli;
    requireValid(typeof milli === 'string' && /^(0|[1-9]\d*000)$/.test(milli),
      'Invalid or fractional credits');
    // Remove the scale before converting, since milli itself may exceed MAX_SAFE_INTEGER.
    const amount = milli === '0' ? 0 : Number(milli.slice(0, -3));
    requireValid(Number.isSafeInteger(amount), 'Credit amount out of range');
    return { team, credits: amount };
  });
}

export async function connect(servers, index) {
  const session = await open({ servers });
  return {
    async read(role, org, snapshot) {
      const source = select(index, role, org, snapshot);
      const server = identifier(source.server);
      requireValid(Object.hasOwn(servers, server), 'Unknown server');
      const { allow } = servers[server];
      requireValid(Array.isArray(allow) && allow.length === 1, 'Expected one allowed tool');
      const op = session.operation();
      const text = await fetchExport(op, server, allow[0], source.locator);
      requireValid(typeof text === 'string' && text.isWellFormed() &&
        createHash('sha256').update(text, 'utf8').digest('hex') === source.sha256,
        'Export digest mismatch');
      const data = JSON.parse(text);
      requireValid(data?.role === role && data.org === org && data.snapshot === snapshot &&
        data.complete === true && Array.isArray(data.records), 'Wrong or incomplete export');
      return role === 'rights' ? rights(data.records) : credits(data.records);
    },
    async close() {
      await session.close();
    },
  };
}
