const $ = id => document.getElementById(id);
const buttons = (parent,labels,select,active) => {
  const group=$(parent);
  group.replaceChildren();
  labels.forEach((label,i)=>{
    const b=document.createElement("button");
    b.textContent=label;
    b.setAttribute("aria-pressed",i===active);
    b.onclick=()=>{
      for(const other of group.children) other.setAttribute("aria-pressed",other===b);
      select(i);
    };
    group.append(b);
  });
};
const names=["Latency","Deployments","Service impact","Payments","Revenue","Costs"];
const ids=["latency_spike","deployment_regression","incident_blast_radius","payment_failure","revenue_drop","cost_anomaly"];
const questions=[
  "Which route should we inspect first?",
  "Did errors rise after deployment?",
  "How long were services affected?",
  "Which order still needs attention?",
  "How far did revenue fall?",
  "Which provider drove the increase?"
];
const money=n=>"$"+(n/100).toFixed(2);
const clock=t=>new Date(t*1000).toISOString().slice(11,19);
const bundled = $("bundled-data");
const data = async path => {
  if (bundled) return JSON.parse(bundled.textContent)[path];
  const response = await fetch(path);
  if (!response.ok) throw Error("Replay data unavailable");
  return response.json();
};
let selected=0, reports, scores;
const bars=rows=>'<div class="chart">'+rows.map(([label,ratio,value,accent])=>
  '<div class="row"><span>'+label+'</span><div class="track"><i class="'+(accent?'hot':'')+'" style="width:'+Math.max(0,Math.min(1,ratio))*100+'%"></i></div><strong>'+value+'</strong></div>').join("")+'</div>';
const switcher='<div id="scenario" class="switch" role="group" aria-label="Model a change"></div>';
function draw(index,variant=0){
  selected=index;
  const f=reports["investigate_"+ids[index]], r=f.review, source=f.evidence[0], m=source.metrics;
  let chart, readout, note, controls=[];
  if(index===0){
    const routes=source.routeScenarios, window=f.sensitivity.windows[0];
    const ceiling=variant?routes[variant-1].modeledP95Ms:m.reweightedP95Ms;
    const baseline=m.baselineP95Ms, max=m.recentP95Ms;
    controls=["Original mix",...routes.map(row=>"Restore "+row.route)];
    readout="P95 latency · histogram bucket limits";
    chart=bars([["Earlier",baseline/max,"≤ "+baseline+" ms"],["Recent",1,"(100, 900] ms",true],
      [variant?"Modeled":"Mix adjusted",ceiling/max,ceiling===baseline?"≤ 100 ms":"(100, 900] ms",ceiling>baseline]]);
    note=["At the original mix, p95 still rose above 100 ms. The database queue overlapped "+window.queueAloneSeconds+" seconds alone and "+window.bothSeconds+" seconds alongside the monitor interruption. Compare traces across both intervals.",
      "Restoring the fast route brings modeled p95 back to the earlier bucket. Inspect its traces first. This cannot predict a rollback.",
      "Restoring the slow route alone leaves modeled p95 above 100 ms and at most 900 ms. The histogram cannot give an exact value."][variant];
  } else if(index===1){
    readout="Checkout errors · 1,000 requests per release";
    chart=bars([["Expected",r.expectedErrors/r.observedErrors,r.expectedErrors],["Observed",1,r.observedErrors,true],["Excess",r.netExcess/r.observedErrors,"+"+r.netExcess,true]]);
    note="Inspect v2 on "+r.leadingRoutes[0]+". Even with all assignments of the "+f.sensitivity.unassignedRequests+" unknown requests, modeled excess stays positive ("+f.sensitivity.minimumExcess.toFixed(2)+" to "+f.sensitivity.maximumExcess.toFixed(2)+"). Check the revision mapping before blaming the deployment.";
  } else if(index===2){
    readout="PagerDuty · one observation at "+clock(m.observedAt)+" UTC";
    chart='<div class="state">'+source.labels.map(label=>'<div><b>'+label+'</b><span>Impacted</span></div>').join("")+'<div><b>Duration</b><span>Unknown</span></div></div>';
    note="Two services showed impact at that instant. Request service history to estimate duration or recovery. The log window measures errors.";
  } else if(index===3){
    const outage=f.timeline.find(t=>t.reason==="monitor_interruptions");
    const when=f.timeline.find(t=>t.reason==="failed_attempt").start;
    readout="Failed order A · Cloudflare interruption in UTC";
    chart='<div class="event"><div style="left:'+100*(when-outage.start)/(outage.end-outage.start)+'%"><span>'+clock(when)+' · Failed</span></div></div><div class="times"><span>'+clock(outage.start)+'</span><span>'+clock(outage.end)+'</span></div>';
    note=r.overlappingUnits+" order had no recorded recovery by cutoff. Check A’s latest status before contacting the shopper. The timing alone cannot explain the failure.";
  } else if(index===4){
    readout="Stripe statements · consecutive 10-minute periods";
    chart=bars([["Earlier",1,money(m.beforeMinor)],["Recent",m.afterMinor/m.beforeMinor,money(m.afterMinor),true]]);
    note="Revenue fell by "+money(-m.deltaMinor)+". Omitting one "+money(f.sensitivity.largestAdverseMinor)+" entry from the earlier statement flips the change to a "+money(f.sensitivity.deltaWithoutLargestMinor)+" gain. Verify that entry before tying the drop to order A.";
  } else {
    const bills=r.scenarios;
    controls=["Actual",...bills.map(b=>"Flat "+(b.provider==="aws"?"AWS":b.provider))];
    readout="Change in comparable bills · USD";
    chart=bars(bills.map((b,i)=>[["AWS","Supabase","Vercel"][i],i+1===variant?0:b.deltaMinor/r.netDeltaMinor,money(i+1===variant?0:b.deltaMinor)]));
    note="Combined increase of "+money(variant?bills[variant-1].netIfHeldFlatMinor:r.netDeltaMinor)+". "+(variant?"This holds one provider at its earlier total. Verify that billing scopes do not overlap.":"Only holding both AWS and Supabase flat erases the increase. Inspect AWS first and verify that the billing scopes are separate.");
  }
  const target=$("case");
  if(!target.children.namedItem("view")) target.innerHTML='<div id="view"></div>'+switcher+'<p id="answer"></p>';
  $("view").innerHTML='<h3>'+questions[index]+'</h3><div class="readout">'+readout+'</div>'+chart;
  if($("scenario").dataset.case!==String(index)){
    buttons("scenario",controls,i=>draw(index,i),0);
    $("scenario").dataset.case=index;
  }
  $("answer").textContent=note;
}
function showScores(i){
  const rows=scores[i], cap=Math.max(...rows.map(r=>r.tokens));
  $("scores").innerHTML='<div class="legend">Correct answers <span>Total tokens</span></div>'+bars(rows.map((r,j)=>[(j?"HuGR":"Raw")+" · "+r.correct+"/"+r.n,r.tokens/cap,r.tokens.toLocaleString("en-US"),j]))+'<p>'+[
    "Same score, different errors. HuGR used 18% more tokens across the small synthetic cases. One model session inferred duration from a snapshot.",
    "The raw sessions hit the response limit on 120 ledger entries and 32 impact intervals. HuGR used 35% fewer tokens across five cases chosen after the initial trial. This result is exploratory.",
    "Both paths answered all eight cases correctly. With 300 real Linux job timings HuGR saved 1,561 tokens. Across that case and seven synthetic controls it used 924 more."
  ][i]+'</p>';
}
function detail(title,sub,text){
  $("dialog-title").textContent=title;
  $("dialog-sub").textContent=sub;
  $("json").textContent=text;
  document.querySelector("dialog").showModal();
}
async function copy(value){
  try{await navigator.clipboard.writeText(value);
    $("status").textContent="Copied to clipboard";
    setTimeout(()=>$("status").textContent="",1900);
  }catch{detail("Copy manually","Select the text below.",value)}
}
$("copy").onclick=()=>copy($("install").textContent);
$("close").onclick=()=>document.querySelector("dialog").close();
$("evidence").disabled=$("prompt").disabled=true;
// These are independent provider-tasks examples, separate from the shop snapshot.
const featured = [
  ["stripe_card_decline_mix", "Are cards failing more often?", "10% → 40%", "Declines · 10 attempts per period",
    "Under the earlier mix of card brands, the later rate is still 10%. Check the mix before escalating a network incident."],
  ["sentry_latency_mix", "Did the faster p95 hide a slowdown?", "50 → 200 ms", "Recent p95 · observed → adjusted",
    "Sampled p95 fell from 100 to 50 ms. At the original route mix it would be 200 ms. Inspect the route that lost traffic."],
  ["lambda_reservation_headroom", "Can we reserve 70 Lambda slots?", "90 / 100", "Projected unreserved slots / floor",
    "The proposal leaves ten slots too few. With other reservations fixed, 60 is the largest replacement that preserves the floor."],
  ["pagerduty_oncall_load", "Who carried the most solo time?", "120 min", "Member 5 · sole assignee",
    "One person covered half the four-hour window alone. The median scheduled time was 30 minutes. Check the rotation before assigning another shift."],
  ["supabase_replica_connection_limits", "Will three new workers fit?", "2 of 3", "Workers within the pool limit",
    "At 15 connections each, a third worker exceeds the budget by 15. All three fit at ten each. Verify that limit against peak demand."],
  ["vercel_canary_stable_references", "Does the live alias match approval?", "1 conflict", "Same revision · different deployment",
    "The stable reference matches. The alias points to another build of the same revision. Verify the deployment ID before deciding on a rollback."],
  ["cf_queue_balance", "How much work is backing up?", "+60 jobs", "Net queue growth · one minute",
    "120 arrived and 60 finished. Completions missed the target by 40. Use the arrival rate when estimating how much capacity would clear the queue."]
];
const simulate = name => "node packages/runtime/test/provider-tasks.mjs " + name;
const guide = "https://github.com/gustavomhss/hugr_mcp/blob/v2.0.0-rc.2/";
function catalog(entries) {
  const examples = featured.map(([name, ...details]) => [entries.find(tool => tool.name === name), ...details]);
  function display(index) {
    const [{name}, question, metric, label, note] = examples[index];
    $("feature").innerHTML = '<div><strong></strong><span></span></div><div><code></code><h3></h3><p></p><button>Copy demo command</button></div>';
    const element = selector => $("feature").querySelector(selector);
    element("strong").textContent = metric;
    element("span").textContent = label;
    element("code").textContent = name;
    element("h3").textContent = question;
    element("p").textContent = note;
    element("button").onclick = () => copy(simulate(name));
  }
  buttons("providers", examples.map(([tool]) => tool.provider + " · " + entries.filter(entry => entry.provider === tool.provider).length), display, 0);
  display(0);
  const provider = $("provider"), search = $("search");
  for (const name of [...new Set(entries.map(tool => tool.provider))].sort()) {
    provider.add(new Option(name, name));
  }
  let results, shown;
  function more() {
    for (const tool of results.slice(shown, shown + 9)) {
      const row = document.createElement("div");
      row.innerHTML = '<span></span><div><code></code><p></p><a>Guide ↗</a></div><button>Copy demo command</button>';
      row.querySelector("span").textContent = tool.provider;
      row.querySelector("code").textContent = tool.name;
      row.querySelector("p").textContent = tool.decision;
      row.querySelector("a").href = guide + tool.path;
      const button = row.querySelector("button");
      button.setAttribute("aria-label", "Copy demo command for " + tool.name);
      button.onclick = () => copy(simulate(tool.name));
      $("tools").append(row);
      shown++;
    }
    $("more").hidden = shown === results.length;
    $("count").textContent = results.length ? "Showing " + shown + " of " + results.length + " matches" : "No matches. Try another keyword or provider.";
  }
  function filter() {
    const words = search.value.toLowerCase().trim().split(/\s+/);
    results = entries.filter(tool => {
      const text = [tool.provider, tool.name, tool.field, tool.decision].join(" ").toLowerCase();
      return (!provider.value || provider.value === tool.provider) && words.every(word => text.includes(word));
    });
    shown = 0;
    $("tools").replaceChildren();
    more();
  }
  provider.onchange = search.oninput = filter;
  $("more").onclick = more;
  filter();
}

$("copy-wizard").onclick=()=>copy($("wizard").textContent);
data("diagnostics.json").then(catalog).catch(() => {
  $("directory").hidden = true;
  $("feature").textContent = "Catalog unavailable. Use the full guide below.";
});
data("scores.json").then(rows => {
  scores = rows;
  buttons("cohorts",["15 small cases","5 larger cases","8 latency cases"],showScores,0);
  showScores(0);
}).catch(() => { $("scores").textContent = "Scores unavailable. See the study links below."; });
try{
  reports=await data("findings.json");
  buttons("selector",names,i=>draw(i),0);
  draw(0);
  $("evidence").disabled=$("prompt").disabled=false;
  $("evidence").onclick=()=>detail(names[selected]+" evidence","Synthetic MCP findings · The time-dependent Cloudflare capture hash is omitted.",JSON.stringify(reports["investigate_"+ids[selected]],null,2));
  $("prompt").onclick=()=>copy('Call investigate_'+ids[selected]+' with {"detail":"evidence"}. '+questions[selected]+' Cite the measurements and explain the limits. Suggest the next check without making changes.');
}catch{
  $("case").innerHTML='<a href="https://github.com/gustavomhss/hugr_mcp/blob/v2.0.0-rc.2/docs/showcase.md">Replay unavailable. Read the case on GitHub ↗</a>';
}
