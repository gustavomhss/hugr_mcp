#!/usr/bin/env node
// Source checkout only. No file path, endpoint or secret is an MCP argument.
import { isAbsolute, dirname } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readDeclaration, readHost, readInputs } from '../providers/pilot/host/declaration.mjs';
await import('tsx');
const { preparePilot, findCapabilities } = await import('../providers/pilot/host/registry.mjs');
const { compilerIssue } = await import('../providers/pilot/planner/diagnostics.mjs');
const { authoringSchema } = await import('../providers/pilot/host/authoring.mjs');
const { catalogEntry } = await import('../providers/pilot/catalog/diagnostics.mjs');
const { createLocalServer } = await import('../src/server.ts');
const [mode,host,file,...extra] = process.argv.slice(2);
const write = value => process.stdout.write(JSON.stringify(value,null,2)+'\n');

try {
  if (mode==='catalog' && process.argv.length<=4) write(catalogEntry(host));
  else if (mode==='schema' && process.argv.length===5 && isAbsolute(host)) {
    process.stdout.write(JSON.stringify(authoringSchema(await readHost(host),file))+'\n');
  } else if (mode==='find' && process.argv.length===5 && isAbsolute(host)) {
    write(findCapabilities(await readHost(host),file));
  } else await execute();
} catch (error) {
  const issue=mode==='plan' && compilerIssue(error);
  if (issue) write({ready:false,...issue});
  else process.stderr.write('Pilot failed. Check the host, declaration, and read allowance. Usage: node bin/local-pilot.mjs catalog [SOURCE] or schema ABSOLUTE_HOST_JSON compose|correlate or find ABSOLUTE_HOST_JSON QUESTION or plan|save|run|serve ABSOLUTE_HOST_JSON ABSOLUTE_QUERY [0..192] [--inputs ABSOLUTE_JSON (run only)]\n');
  process.exitCode=1;
}

async function execute() {
  const limit=extra.length && extra[0]!=='--inputs'?extra.shift():'0';
  let inputs;
  if (extra.length) {
    if (mode!=='run' || extra.length!==2 || extra[0]!=='--inputs' || !isAbsolute(extra[1])) throw Error();
    inputs=extra[1];
  }
  if (!['plan','run','save','serve'].includes(mode) || !isAbsolute(host) || !isAbsolute(file) ||
      !/^(0|[1-9][0-9]{0,2})$/.test(limit) || Number(limit)>192) throw Error();
  const candidate = preparePilot(await readHost(host),await readDeclaration(file),Number(limit),{directory:dirname(host)});
  if (mode==='run' && !!inputs!==!!candidate.plan.inputSchema) {
    process.stderr.write('Use --inputs ABSOLUTE_JSON only for queries with required inputs. See plan for the input schema.\n');
    process.exitCode=1;
    return;
  }
  if (mode==='plan') {
    write(candidate.plan);
    if (!candidate.plan.ready) process.exitCode=1;
  } else if (!candidate.plan.ready) throw Error();
  else if (mode==='save') write(candidate.save());
  else {
    const {tools,close} = candidate.open();
    if (mode==='serve') {
      const server = createLocalServer(tools);
      server.onclose = close;
      await server.connect(new StdioServerTransport());
    } else {
      try {
        const values=inputs?await readInputs(inputs):{};
        const result = await tools.get('smart_query_saved').invoke(values,new AbortController().signal);
        if (result.isError) throw Error();
        if (candidate.plan.route==='compose') {
          const {reportId}=result.structuredContent.findings;
          const page=await tools.get('smart_query_page').invoke(reportId?{reportId}:{},new AbortController().signal);
          if (page.isError) throw Error();
          // A one-shot process cannot resume an MCP session cursor.
          const {next,...first}=page.structuredContent.findings;
          write({summary:result.structuredContent.findings,page:{...first,hasMore:next!==null}});
        } else write(result.structuredContent);
      } finally { close(); }
    }
  }
}
