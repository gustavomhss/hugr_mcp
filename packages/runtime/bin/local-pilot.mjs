#!/usr/bin/env node
// Source checkout only. No file path, endpoint or secret is an MCP argument.
import { isAbsolute, dirname } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readDeclaration, readHost, readInputs } from '../providers/pilot/host/declaration.mjs';
await import('tsx');
const { preparePilot, findCapabilities } = await import('../providers/pilot/host/registry.mjs');
const { compilerIssue } = await import('../providers/pilot/planner/diagnostics.mjs');
const { authoringSchema } = await import('../providers/pilot/host/authoring.mjs');
const { authoringEntry: catalogEntry } = await import('../providers/pilot/catalog/diagnostics.mjs');
const { describeMeasurements } = await import('../providers/pilot/catalog/measurements.mjs');
const { reviewIntent,checkIntent } = await import('../providers/pilot/host/review.mjs');
const {semanticReview}=await import('../providers/pilot/host/semantic.mjs');
const { createLocalServer } = await import('../src/server.ts');
const [mode,host,file,...extra] = process.argv.slice(2);
const compact=extra[0]==='--compact'&&['plan','save','schema'].includes(mode);
if(compact)extra.shift();
const write = value => process.stdout.write(JSON.stringify(value,null,2)+'\n');

try {
  if (mode==='catalog' && process.argv.length<=4) write(describeMeasurements(catalogEntry(host)));
  else if (mode==='draft') {
    const {composeDraft}=await import('../providers/pilot/host/draft.mjs');
    write(composeDraft(process.argv.slice(3)).declaration);
  } else if (mode==='schema' && extra.length===0 && file && isAbsolute(host)) {
    process.stdout.write(JSON.stringify(authoringSchema(await readHost(host),file,{compact}))+'\n');
  } else if (mode==='find' && process.argv.length===5 && isAbsolute(host)) {
    write(findCapabilities(await readHost(host),file));
  } else await execute();
} catch (error) {
  const issue=mode==='plan' && compilerIssue(error,{all:true});
  if (issue) write({ready:false,...issue});
  else process.stderr.write('Pilot failed. Check the host, declaration, and read allowance. Usage: node bin/local-pilot.mjs catalog [SOURCE] or draft SOURCE [SOURCE ...] or schema ABSOLUTE_HOST_JSON compose|correlate or find ABSOLUTE_HOST_JSON QUESTION or plan|save|run|serve ABSOLUTE_HOST_JSON ABSOLUTE_QUERY [--compact (plan/save only)] [0..192] [--inputs ABSOLUTE_JSON (run only)] [--expect ABSOLUTE_JSON (save only)] [--intent ABSOLUTE_JSON]\n');
  process.exitCode=1;
}

async function execute() {
  const intentFile=extra.at(-2)==='--intent'?extra.splice(-2)[1]:undefined;
  if(intentFile!==undefined&&!isAbsolute(intentFile))throw Error();
  const limit=extra.length && !['--inputs','--expect'].includes(extra[0])?extra.shift():'0';
  let inputs,expect;
  if (extra.length) {
    if (extra.length!==2 || !isAbsolute(extra[1])) throw Error();
    if (mode==='run' && extra[0]==='--inputs') inputs=extra[1];
    else if (mode==='save' && extra[0]==='--expect') expect=extra[1];
    else throw Error();
  }
  if (!['plan','run','save','serve'].includes(mode) || !isAbsolute(host) || !isAbsolute(file) ||
      !/^(0|[1-9][0-9]{0,2})$/.test(limit) || Number(limit)>192) throw Error();
  const sdk=file.endsWith('.mts') && ['plan','save'].includes(mode);
  let declaration;
  if(sdk){
    const {loadBytes}=await import('../providers/files.mjs');
    const {compileSdk}=await import('../../../sdk/compile.mjs');
    try{declaration=compileSdk(new TextDecoder('utf8',{fatal:true}).decode(await loadBytes(file,32768)),{explain:true});}
    catch(error){
      process.stderr.write(JSON.stringify({error:'invalid_sdk_expression',detail:error.message.slice(0,1600)})+'\n');
      process.exitCode=1;
      return;
    }
  }else declaration=await readDeclaration(file);
  const candidate = preparePilot(await readHost(host),declaration,Number(limit),{directory:dirname(host),inferOutput:compact||sdk,inferKeys:compact||sdk,semanticReview:intentFile!==undefined});
  if(candidate.plan.ready&&candidate.plan.route==='compose'){
    const {checkConstraints}=await import('../providers/pilot/host/constraints.mjs');
    const issue=checkConstraints({},candidate.save().intent);
    if(issue){
      const out={ready:false,...issue};
      if(mode==='plan')write(out);
      else process.stderr.write(JSON.stringify(out)+'\n');
      process.exitCode=1;
      return;
    }
  }
  const semantic=intentFile&&candidate.plan.ready?semanticReview(candidate.save(),await readInputs(intentFile)):undefined;
  if(semantic?.blocked){
    process.stderr.write(JSON.stringify({error:'intent_mismatch',semantic})+'\n');
    process.exitCode=1;
    return;
  }
  if(mode!=='plan'&&semantic?.issues.length)process.stderr.write(JSON.stringify({semantic})+'\n');
  if (mode==='run' && !!inputs!==!!candidate.plan.inputSchema) {
    process.stderr.write('Use --inputs ABSOLUTE_JSON only for queries with required inputs. See plan for the input schema.\n');
    process.exitCode=1;
    return;
  }
  if (mode==='plan') {
    write(candidate.plan.ready&&candidate.plan.route==='compose'?
      {...candidate.plan,review:{...reviewIntent(candidate.save()),...semantic?{semantic}:{}}}:candidate.plan);
    if (!candidate.plan.ready) process.exitCode=1;
  } else if (!candidate.plan.ready) throw Error();
  else if (mode==='save') {
    const saved=candidate.save();
    if(expect){
      if(saved.intent?.operation!=='compose')throw Error();
      const issue=checkIntent(saved,await readInputs(expect));
      if(issue){
        process.stderr.write(JSON.stringify(issue)+'\n');
        process.exitCode=1;
        return;
      }
    }
    write(saved);
  }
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
