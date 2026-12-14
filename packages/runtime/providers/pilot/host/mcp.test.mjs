import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocalServer } from '../../../src/server.ts';
import { collectDecisions } from '../../session.mjs';
import { fixedCompositionRegistry } from '../../composition/index.mjs';
import { examples } from '../../stripe.examples.mjs';
import { bindPilot } from './index.mjs';

const read = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url)));
test('a saved pilot check runs twice on the same v1.4 MCP snapshot', async () => {
  const stripe = 'stripe/payment_failure_triage';
  const monitor = read('../../../examples/investigation.json').sources.find(s=>s.id==='cloudflare/incident_triage');
  const order = examples[stripe];
  const sources = [{id:stripe,options:{live:false,paymentIntent:'pi_A'}},monitor];
  const pilot = bindPilot({selected:sources.map(s=>s.id)});
  const saved = pilot.save(read('../planner/examples/checks.json'));
  const {route,request} = pilot.reuse(saved);
  assert.equal(route,'composition');
  let calls = 0;
  const snapshot = await collectDecisions({version:1,bindScope:true,sources},{
    env:{STRIPE_SECRET_KEY:'synthetic'}, clock:()=>monitor.options.window.end*1000,
    async fetchImpl(url) {
      assert.equal(url.hostname,'api.stripe.com');
      calls++;
      const {body,headers} = await order.mock({path:url.pathname,query:Object.fromEntries(url.searchParams)});
      return Response.json(body,{headers});
    },
  });
  assert.equal(calls,2);
  const server = createLocalServer(fixedCompositionRegistry(snapshot,request));
  const client = new Client({name:'pilot',version:'1'});
  const [left,right] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right);
    await client.connect(left);
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(t=>t.name),['smart_query_saved']);
    for (let i=0;i<2;i++) {
      const reply = await client.callTool({name:'smart_query_saved',arguments:{}});
      assert.equal(reply.isError,undefined);
      assert.deepEqual(JSON.parse(reply.content[0].text),reply.structuredContent);
      const {outcome,evidence} = reply.structuredContent.findings;
      assert.equal(outcome,'not_observed');
      assert.deepEqual(evidence.map(e=>e.id),sources.map(s=>s.id));
      assert.equal(evidence[0].checks[0].actual,0);
      assert.equal(calls,2);
    }
  } finally {
    await client.close();
    await server.close();
  }
});
