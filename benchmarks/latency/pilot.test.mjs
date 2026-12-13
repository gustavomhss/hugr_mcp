import test from "node:test";
import assert from "node:assert/strict";
import { pilot } from "./pilot.mjs";
import { tasks } from "../../packages/runtime/providers/sentry.tasks.mjs";
const task = tasks["sentry/latency_spike_investigation"];
const {organization,projectId,environment,start,end} = task.options;
const scope = {organization,projectId,environment,start,end,region:"global"};
const clock = () => task.now*1000;

test("two Sentry windows produce an aggregate-only receipt", async () => {
  const calls = [];
  const result = await pilot(scope,{clock,async fetch(url,init) {
    calls.push([url.hostname,url.searchParams.get("project"),init.method]);
    const {body,headers} = await task.mock({query:Object.fromEntries(url.searchParams)});
    return Response.json(body,{headers});
  }});
  assert.deepEqual(calls,Array(2).fill(["sentry.io",projectId,"GET"]));
  assert.deepEqual(result,{mode:"simulated",requests:2,elapsedMs:result.elapsedMs,status:"compared",
    baselineSamples:20,recentSamples:20,pairedRoutes:2,scenarios:2});
});

test("denied, throttled and unavailable requests never become observations or expose response text", async () => {
  for (const [status,expected] of [[403,"access_denied"],[429,"rate_limited"],[503,"upstream_failed"]]) {
    const result = await pilot(scope,{clock,fetch:async()=>new Response("private",{status})});
    assert.deepEqual(result,{mode:"simulated",requests:1,elapsedMs:result.elapsedMs,status:expected});
  }
});
test("extra sources, open windows and excessive spans stop before provider access", async () => {
  for (const patch of [{sources:[]},{end:task.now+1},{start:end-3601},{region:"unknown"}]) {
    const report = await pilot({...scope,...patch},{clock,fetch:assert.fail});
    assert.equal(report.status,"invalid_config");
    assert.equal(report.requests,0);
  }
});
