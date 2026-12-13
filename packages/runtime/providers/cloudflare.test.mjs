import { test } from "node:test";
import assert from "node:assert/strict";
import { examples } from "./cloudflare.examples.mjs";
import { collectors } from "./cloudflare.mjs";

const audit = "account_security_investigation", fleet = "connectivity_investigation";
const posture = "device_posture_triage", dns = "dns_incident_triage";
const alerts = "sre_alert_investigation", worker = "worker_dependency_diagnosis";

async function collect(name, edit = () => {}, configure = () => {}) {
  const id = "cloudflare/" + name;
  const { mock, now, options, query } = examples[id];
  const c = collectors[id], raw = structuredClone(options);
  configure(raw);
  const host = c.config.parse(raw);
  assert.deepEqual({ ...query, ...c.scope(host, now) }, query);
  const data = await c.collect(host, { now, async get(path, query) {
    const response = await mock({ path, query });
    edit(response.body, path, query);
    return response;
  } });
  const decision = await import("@hugr/cloudflare/decision/" + name);
  assert.doesNotMatch(JSON.stringify(data), /[a-f0-9]{32}|@|example\.org|192\.0\.2|f174e90a|orders-stage|CACHE|SECRET/);
  return decision.answer.parse(decision.analyze(decision.input.parse(query), decision.source.parse(data)));
}

test("Audit maps a member through actor history and checks account identity", async () => {
  assert.equal((await collect(audit)).events[0].state, "supported");
  assert.equal((await collect(audit, b => { b.result[0].actor.context = "api_token"; })).events[0].state, "unknown_actor");
  await assert.rejects(collect(audit, b => { b.result[0].account.id = "e".repeat(32); }));
});

test("Audit accepts the schema count and numeric example only for the exact page length", async () => {
  for (const count of ["1", 1])
    assert.equal((await collect(audit, b => { b.result_info.count = count; })).events.length, 1);
  for (const count of ["01", "1.0", " 1", "2", 2, true, null, undefined])
    await assert.rejects(collect(audit, b => { b.result_info.count = count; }));
});

test("Audit follows cursors and rejects cycles", async () => {
  const data = await collect(audit, (b, path, query) => {
    if (!query.cursor) b.result_info.cursor = "next";
    else b.result[0].id = "b".repeat(32);
  });
  assert.equal(data.events.length, 2);
  await assert.rejects(collect(audit, b => { b.result_info = { count: 0, cursor: "repeat" }; b.result = []; }));
});

test("Fleet compares only the requested status buckets and scopes WARP events", async () => {
  const data = await collect(fleet);
  assert.equal(data.decision, "one_site_observed");
  assert.deepEqual(data.sites[0].eventIds, ["change1"]);
  const unknown = await collect(fleet, b => b.result.over_time?.status.pop());
  assert.equal(unknown.decision, "inconclusive");
  await assert.rejects(collect(fleet, b => { if (b.result_info) b.result[0].account_tag = "b".repeat(32); }));
});

test("Posture requires verified rule and physical device identity for evaluation history", async () => {
  assert.equal((await collect(posture)).decision, "regressions_observed");
  for (const segment of ["physical-devices", "posture"]) {
    await assert.rejects(collect(posture, (b, path) => { if (path.includes(segment)) b.result.id = "other"; }));
  }
  const incomplete = await collect(posture, undefined, o => { o.evaluations.coverage = "partial"; });
  assert.equal(incomplete.devices[0].status, "partial_history");
});

test("DNS compares planned owner and type with alias-only targets", async () => {
  const data = await collect(dns, (b, path, query) => {
    if (b.result_info) assert.equal(query["name.exact"], "www.example.org");
  });
  assert.equal(data.decision, "difference");
  assert.deepEqual(data.sets[0].missing, ["new"]);
  assert.deepEqual(data.sets[0].extra, ["_extra2"]);
  const matched = await collect(dns, b => {
    if (b.result_info) Object.assign(b.result[0], { content: "2001:db8::1", type: "AAAA" });
  }, o => Object.assign(o.desired[0], { type: "AAAA", value: "2001:db8:0:0:0:0:0:1" }));
  assert.equal(matched.decision, "matches");
  await assert.rejects(collect(dns, b => { if (!b.result_info) b.result.account.id = "wrong"; }));
  await assert.rejects(collect(dns, b => { if (b.result_info) b.result[0].name = "other.example.org"; }));
});

test("Alert receipts link only to the configured sent record and destination", async () => {
  const data = await collect(alerts);
  assert.equal(data.decision, "all_confirmed");
  assert.equal(data.traces[0].confirmations[0].latencySeconds, 115);
  const incomplete = await collect(alerts, b => { b.result[0].mechanism = "other@example.org"; });
  assert.equal(incomplete.decision, "inconclusive");
  assert.equal(incomplete.confirmedDestinations, 0);
  const noReceipt = await collect(alerts, undefined, o => { o.receipts.rows = []; });
  assert.equal(noReceipt.decision, "unconfirmed");
});

test("Worker ignores unrelated bindings and validates both backing resource types", async () => {
  const data = await collect(worker, b => b.result.resources?.bindings.push({ type: "plain_text", text: "SECRET" }));
  assert.equal(data.decision, "verified");
  assert.equal(data.bindings.length, 2);
  for (const segment of ["/versions/", "/d1/", "/kv/"]) {
    await assert.rejects(collect(worker, (b, path) => { if (path.includes(segment)) b.result = {}; }));
  }
  await assert.rejects(collect(worker, undefined, o => { o.script = "../x"; }));
});

test("All list projections reject missing or inconsistent pagination metadata", async () => {
  for (const name of [dns, alerts, fleet, audit]) {
    await assert.rejects(collect(name, b => { delete b.result_info; }));
    await assert.rejects(collect(name, b => { if (b.result_info) b.result_info.count = 0; }));
  }
});

test("Fail closed for provider failures and unauthorized account path inputs", async () => {
  for (const name of [dns, alerts, fleet, audit, posture, worker]) {
    await assert.rejects(collect(name, b => { b.success = false; }));
    await assert.rejects(collect(name, undefined, o => { o.accountId = "../elsewhere"; }));
    await assert.rejects(collect(name, () => { throw Error("timeout"); }), /timeout/);
  }
});

test("WARP configuration changes bind both sides to the selected account", async () => {
  const change = (patch = {}) => b => {
    if (!b.result_info) return;
    const { account_tag, device_id, timestamp } = b.result[0];
    b.result[0] = { device_id, timestamp, from: { account_tag }, to: { account_tag }, ...patch };
  };
  assert.deepEqual((await collect(fleet, change())).sites[0].eventIds, ["change1"]);
  for (const patch of [{ from: {} }, { to: { account_tag: "e".repeat(32) } }, { toggle: "on" }])
    await assert.rejects(collect(fleet, change(patch)));
});

test("Notification history joins exact compact schema IDs and hyphenated example IDs", async () => {
  const { policyId, links } = examples["cloudflare/" + alerts].options;
  const uuid = value => value.replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
  assert.match(policyId, /^[a-f0-9]{32}$/);
  assert.match(links[0].historyId, /^[a-f0-9]{32}$/);
  const response = b => Object.assign(b.result[0], { id: uuid(links[0].historyId), policy_id: uuid(policyId) });
  const data = await collect(alerts, response, o => {
    o.policyId = uuid(policyId);
    o.links[0].historyId = uuid(links[0].historyId);
  });
  assert.equal(data.decision, "all_confirmed");
  assert.equal((await collect(alerts, response)).decision, "inconclusive");
});

test("DEX detects two transient site drops despite unchanged endpoints and unordered minutes", async () => {
  const id = "cloudflare/" + fleet, { options, query, now, mock } = examples[id];
  const { start, end } = query;
  const second = options.devices[0].id.slice(0, -1) + "2";
  const host = collectors[id].config.parse({ ...options, devices: [...options.devices, { id: second, site: "other" }] });
  const source = await collectors[id].collect(host, { now, async get(path, query) {
    const response = await mock({ path: path.replace(second, options.devices[0].id), query });
    if (response.body.result.over_time) {
      response.body.result.over_time.status = [end, start, start + 60].map(at =>
        ({ timestamp: new Date(at * 1000).toISOString(), value: at === start + 60 ? "disconnected" : "connected" }));
    }
    return response;
  } });
  const d = await import("@hugr/cloudflare/decision/" + fleet);
  const answer = d.answer.parse(d.analyze(query, source));
  assert.equal(answer.decision, "multiple_sites_observed");
  assert.equal(answer.transientSites, 2);
  for (const [i, site] of answer.sites.entries()) {
    assert.equal(site.disconnected, 0);
    assert.deepEqual(site.minutes, { drops: 1, recoveries: 1, transientDrops: 1, netDisconnected: 0,
      missingMinutes: 0, partialMinutes: 0, conflictMinutes: 0,
      devices: [{ device: "device" + (i + 1), drops: 1, recoveries: 1, transientDrops: 1, missingMinutes: 0 }] });
  }
  assert.deepEqual(answer.sites[1].eventIds, []);
});

test("DEX does not bridge gaps, conflicting samples or different device aliases", async () => {
  const d = await import("@hugr/cloudflare/decision/" + fleet);
  const row = (at, connected, disconnected) => ({ site: "a", at, connected, disconnected, coverage: "complete" });
  const run = rows => d.answer.parse(d.analyze({ fleet: "f", start: 0, end: 180 }, {
    fleet: "f", sites: ["a"], events: { coverage: "complete", rows: [] },
    samples: [row(0, ["x"], []), row(60, [], ["x"]), ...rows, row(180, ["x"], [])],
  })).sites[0].minutes;
  const gap = run([]);
  assert.equal(gap.missingMinutes, 1);
  assert.equal(gap.recoveries, 0);
  assert.equal(gap.transientDrops, 0);
  const conflict = run([row(120, [], ["x"]), row(120, ["x"], [])]);
  assert.equal(conflict.conflictMinutes, 1);
  assert.equal(conflict.transientDrops, 0);
  assert.equal(run([row(120, ["y"], [])]).recoveries, 0);
  assert.equal(run([row(120, [], ["x"])]).transientDrops, 1);
  const sparse = await collect(fleet, b => {
    if (b.result.over_time) b.result.over_time.status[1].value = "connected";
  });
  assert.equal(sparse.decision, "inconclusive");
  assert.equal(sparse.sites[0].minutes.missingMinutes, 1);
});

test("a full DEX day retains all 1,441 minutes at the site and device limits", async () => {
  const d = await import("@hugr/cloudflare/decision/" + fleet);
  const sites = Array.from({ length: 8 }, (_, i) => "site" + i);
  const samples = sites.flatMap(site => Array.from({ length: 1441 }, (_, i) => ({
    site, at: 60 * i, coverage: "complete", connected: i % 2 ? [] : ["a", "b", "c"],
    disconnected: i % 2 ? ["a", "b", "c"] : [],
  })));
  const source = { fleet: "f", sites, samples, events: { coverage: "complete", rows: [] } };
  const result = d.answer.parse(d.analyze({ fleet: "f", start: 0, end: 86400 }, source));
  assert.equal(result.transientSites, 8);
  for (const site of result.sites) {
    assert.equal(site.minutes.transientDrops, 2160);
    assert.equal(site.minutes.devices[0].recoveries, 720);
    assert.equal(site.minutes.missingMinutes, 0);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 19000);
});

test("Audit groups gaps by actor and kind with the closest reliable end", async () => {
  const { start, end } = examples["cloudflare/"+audit].query;
  const tool=await import("@hugr/cloudflare/decision/account_security_investigation");
  const query={account:"west",start,end:end+1};
  const review=coverage=>tool.answer.parse(tool.analyze(query,tool.source.parse({
    account:query.account,audit:{coverage:"complete",start,end:end+1,
      events:[start,end].map((at,i)=>({id:"event"+i,at,actor:"actor1",kind:"member"}))},
    history:{coverage,start:start-100,end:end+1,links:[
      {id:"membership",start:start-100,end:start,actor:"actor1",kind:"member"},
      {id:"older",start:start-100,end:start-1,actor:"actor1",kind:"member"},
      {id:"other",start:start-100,end,actor:"actor1",kind:"token"},
    ]},
  })));
  assert.deepEqual(review("complete").gapGroups,[{actor:"actor1",kind:"member",gaps:[
    {event:"event0",previousLink:"membership",secondsSinceEnd:0},
    {event:"event1",previousLink:"membership",secondsSinceEnd:120},
  ]}]);
  assert.deepEqual(review("partial").events.map(e=>e.state),["incomplete","incomplete"]);
  assert.equal(review("partial").gapGroups,undefined);
});

test("DNS compares opt-in proxy requirements independently of target sets",async()=>{
  const compare=(expected,observed)=>collect(dns,b=>{
    if (b.result_info) b.result[0].proxied=observed;
  },o=>{
    o.desired[0].value="192.0.2.2";
    if (expected!==undefined) o.desired[0].proxied=expected;
  });
  const mismatch=await compare(true,false);
  assert.equal(mismatch.decision,"difference");
  assert.deepEqual(mismatch.sets[0].proxy,[{target:"new",expected:true,observed:false,state:"difference"}]);
  assert.deepEqual(mismatch.sets[0].missing,[]);
  assert.deepEqual(mismatch.sets[0].extra,[]);
  assert.equal((await compare(undefined,false)).decision,"matches");
  assert.equal((await compare(false,false)).decision,"matches");
  assert.equal((await compare(true,undefined)).decision,"inconclusive");
  await assert.rejects(compare("yes",true));
  await assert.rejects(compare(false,"false"));
});

test("Notifications measure trigger delays separately from attempt latency",async()=>{
  const {start}=examples["cloudflare/"+alerts].query;
  const review=(receipt,coverage="complete")=>collect(alerts,b=>{
    b.result[0].sent=new Date((start+180)*1000).toISOString();
  },o=>{
    o.deadlineSeconds=60;
    o.receipts.coverage=coverage;
    if (receipt) o.receipts.rows[0].at=start+receipt;
    else o.receipts.rows=[];
  });
  const result=await review(182);
  assert.equal(result.decision,"all_confirmed");
  const [trace]=result.traces;
  assert.equal(trace.confirmations[0].latencySeconds,2);
  assert.equal(trace.firstSendSeconds,180);
  assert.equal(trace.firstReceiptSeconds,182);
  assert.deepEqual(trace.deadline,{seconds:60,state:"late",overBySeconds:122});
  for (const missing of [await review(null),await review(179)]) {
    assert.equal(missing.traces[0].firstReceiptSeconds,null);
    assert.equal(missing.traces[0].deadline.state,"unknown");
  }
  assert.equal((await review(182,"partial")).traces[0].deadline.state,"unknown");
  await assert.rejects(collect(alerts,undefined,o=>{o.deadlineSeconds=-1;}));
});

test("Worker preserves manifest discrepancies after a denied target lookup",async()=>{
  const result=await collect(worker,(b,path)=>{
    if (path.includes("/kv/")) throw Error("SECRET");
  },o=>{o.approvals[1].target.id="e".repeat(32);});
  assert.equal(result.complete,false);
  assert.equal(result.decision,"discrepancy");
  assert.deepEqual(result.bindings.map(r=>[r.mapping,r.identity]),[["matches","verified"],["divergent","unknown"]]);
  const first=await collect(worker,(b,path)=>{if(path.includes("/d1/")) b.success=false;});
  assert.equal(first.decision,"inconclusive");
  assert.equal(first.bindings[1].identity,"verified");
  let reads=0;
  await assert.rejects(collect(worker,(b,path)=>{
    if (path.includes("/versions/")) b.result.resources.bindings[1].namespace_id="invalid";
    else reads++;
  }));
  assert.equal(reads,0);
});
