// Derive decisions only from the already authorized observations. Internal support
// (order-level timings, gaps, line signs) never becomes part of the MCP response.
import { z } from "zod";

const count = z.int().nonnegative();
const currency = z.string().regex(/^[A-Z]{3}$/);
const obj = z.strictObject;
export const reviewSchema = z.discriminatedUnion("kind", [
  obj({ kind:z.literal("signed_lines"), currency, positiveDeltaMinor:z.int(), negativeDeltaMinor:z.int() }),
  obj({ kind:z.literal("capture_mix"), currency, atBaselineAverageMinor:count, volumeDeltaMinor:z.int(),
    averageDeltaMinor:z.int(), pending:count }),
  obj({ kind:z.literal("release_exposure"), comparedWindows:count, excludedWindows:count,
    observedErrors:count, expectedErrors:z.number().nonnegative(), netExcess:z.number(),
    leadingRoutes:z.array(z.string()).max(24), leadingExcess:z.number().positive().nullable() }),
  obj({ kind:z.literal("impact_duration"), confirmedSeconds:count, serviceSeconds:count, peakServices:count.max(8),
    simultaneousSeconds:count, lowerBound:z.boolean() }),
  obj({ kind:z.literal("bill_scenarios"), currency, netDeltaMinor:z.int(),
    scenarios:z.array(obj({ provider:z.enum(["aws","vercel","supabase"]), deltaMinor:z.int(),
      netIfHeldFlatMinor:z.int() })).min(2).max(3) }),
  obj({ kind:z.literal("failure_overlap"), unit:z.enum(["order","commercial_order","payment_intent"]),
    failedOnly:count, overlappingUnits:count, overlappingAttempts:count,
    alsoOutside:count, outsideOnly:count, unknownOverlap:count }),
]);

function revenue(item) {
  if (!item) return;
  const {currency,beforeCaptures,afterCaptures,beforeMinor,afterMinor,pending} = item.metrics;
  const sensitivity = concentration(item);
  const check = sensitivity ? "Removing the largest adverse entry leaves a delta of "
    + sensitivity.deltaWithoutLargestMinor + " minor units. Verify large entries against the source. " : "";
  if (item.mode === "statement") {
    const {positiveDeltaMinor,negativeDeltaMinor} = item.support;
    return {sensitivity,review:{kind:"signed_lines",currency,positiveDeltaMinor,negativeDeltaMinor},
      check:check+"Inspect positive and negative line changes separately. Line signs cannot identify refunds or numbers of orders."};
  }
  if (!beforeCaptures) return;
  // Round once, half up. Derive the residual by subtraction to preserve the signed total.
  const n = BigInt(beforeCaptures);
  const atBaselineAverageMinor = Number((2n*BigInt(beforeMinor)*BigInt(afterCaptures)+n)/(2n*n));
  if (!Number.isSafeInteger(atBaselineAverageMinor)) return;
  const volumeDeltaMinor = atBaselineAverageMinor-beforeMinor;
  const averageDeltaMinor = afterMinor-atBaselineAverageMinor;
  return {sensitivity,review:{kind:"capture_mix",currency,atBaselineAverageMinor,volumeDeltaMinor,averageDeltaMinor,pending},
    check:check+(pending ? "Recheck pending charges first. " : "") +
      "Compare current capture volume at the earlier average with actual gross captures. The residual includes rounding."};
}

function deployment(item) {
  if (!item?.routeWindows) return;
  const windows = item.routeWindows.filter(w => w.deltaPercentagePoints !== null && w.sufficientVolume !== false);
  if (!windows.length) return;
  // Up to 24 integer denominators of at most 1e6. Preserve exact ties and direction
  // across windows of a route before converting to a display number.
  const scale = windows.reduce((d,w) => d*BigInt(w.previous.requests),1n);
  const routes = new Map();
  let errors = 0, expected = 0n;
  for (const {route,release,previous} of windows) {
    const modeled = BigInt(previous.withError)*BigInt(release.requests)*(scale/BigInt(previous.requests));
    routes.set(route,(routes.get(route) ?? 0n)+BigInt(release.withError)*scale-modeled);
    errors += release.withError;
    expected += modeled;
  }
  const best = [...routes.values()].reduce((a,b) => a>b ? a : b,0n);
  const leadingRoutes = best ? [...routes.keys()].filter(route => routes.get(route) === best).sort() : [];
  const display = value => Number(value)/Number(scale);
  const sensitivity = exposureBounds(windows);
  return {sensitivity,review:{kind:"release_exposure",comparedWindows:windows.length,excludedWindows:item.routeWindows.length-windows.length,
    observedErrors:errors,expectedErrors:display(expected),netExcess:display(BigInt(errors)*scale-expected),
    leadingRoutes,leadingExcess:best ? display(best) : null},
    check:(sensitivity?.direction==="uncertain" ? "Resolve missing versions before interpreting the sign of excess errors. " : "")
      + (best ? "Inspect the largest modeled excess on "+leadingRoutes.join(", ")+". " : "") +
      "Compare errors with predecessor rates at current traffic. Exclude unmatched and below-threshold pairs. This does not prove release causality."};
}

function incident(item, errors) {
  if (item?.reason !== "historical_impacts") return;
  // Per-service intervals were deduplicated and clipped by the history analyzer.
  // Group endpoints at the same second to avoid counting touching intervals twice.
  const events = new Map();
  for (const {start,end,serviceId} of item.ranges) {
    for (const at of [start,end]) if (!events.has(at)) events.set(at,{begin:[],finish:[]});
    events.get(start).begin.push(serviceId);
    events.get(end).finish.push(serviceId);
  }
  const active = new Set();
  const errorWindow = errors?.state==="observed" && errors.ranges[0];
  let previous, peak, confirmedSeconds=0, serviceSeconds=0, peakServices=0, simultaneousSeconds=0;
  for (const at of [...events.keys()].sort((a,b)=>a-b)) {
    if (active.size) {
      confirmedSeconds += at-previous;
      serviceSeconds += active.size*(at-previous);
      if (active.size>1) simultaneousSeconds += at-previous;
      if (active.size>peakServices) {
        peakServices = active.size;
        peak = {kind:"confirmed_peak",start:previous,end:at,services:[...active].sort(),
          totalPeakSeconds:0,duringRisingErrorWindowSeconds:errorWindow ? 0 : null};
      }
      if (active.size===peakServices) {
        peak.totalPeakSeconds += at-previous;
        if (errorWindow) peak.duringRisingErrorWindowSeconds +=
          Math.max(0,Math.min(errorWindow.end,at)-Math.max(errorWindow.start,previous));
      }
    }
    for (const id of events.get(at).finish) active.delete(id);
    for (const id of events.get(at).begin) active.add(id);
    previous = at;
  }
  return {sensitivity:peak,review:{kind:"impact_duration",confirmedSeconds,serviceSeconds,peakServices,simultaneousSeconds,
    lowerBound:!item.metrics.complete},
    check:(peak ? "Start with the earliest confirmed peak at "+peak.start+" UTC seconds. " : "")+"Check the incident timeline for concurrent service impact. Service-seconds count simultaneous services separately. Neither measure is customer downtime."};
}

function cost(usable, records, primary, provider) {
  const selected = primary.filter(k => records.has(k));
  if (selected.length<2 || !selected.every(k => usable.has(k))) return;
  const bills = selected.map(k => ({provider:provider(k),...usable.get(k).metrics}));
  const currency = bills[0].currency;
  // Published Pacific billing days and UTC periods may be ranked by date,
  // but cannot be summed as though they covered the same seconds.
  if (bills.some(b => b.currency!==currency || (b.calendar && b.calendar!=="UTC"))) return;
  const net = bills.reduce((s,b)=>s+BigInt(b.deltaMinor),0n);
  const scenarios = bills.map(({provider,deltaMinor})=>({provider,deltaMinor,
    netIfHeldFlatMinor:Number(net-BigInt(deltaMinor))}));
  if (!Number.isSafeInteger(Number(net)) || scenarios.some(s=>!Number.isSafeInteger(s.netIfHeldFlatMinor))) return;
  const sensitivity = offsets(scenarios,net,currency);
  return {sensitivity,review:{kind:"bill_scenarios",currency,netDeltaMinor:Number(net),scenarios},
    check:(sensitivity?.minimumFlatSets[0]?.providers.length>1
      ? "No single flat bill erases the increase. Inspect the joint scenarios. "
      : "Hold one selected provider bill flat at a time. ")+"Verify that these scopes are disjoint before using their combined change. Never add component costs again."};
}

function payments(item, monitor) {
  if (!item?.support || !monitor?.support) return;
  const {window,gaps,interruptions} = monitor.support;
  const contains = (r,t) => r.start<=t && t<r.end;
  let overlappingUnits=0, overlappingAttempts=0, alsoOutside=0, outsideOnly=0, unknownOverlap=0;
  let interruptedOnly=0, beforeFirstHit=0, afterLastHit=0, hitWithUnknownAttempts=0;
  for (const {times,expected} of item.support) {
    const hits=[], outside=[];
    for (const t of times) {
      if (interruptions.some(r=>contains(r,t))) hits.push(t);
      else if (monitor.metrics.complete && contains(window,t) && !gaps.some(r=>contains(r,t))) outside.push(t);
    }
    if (hits.length) {
      if (hits.length===expected) interruptedOnly++;
      if (outside.some(t => t<Math.min(...hits))) beforeFirstHit++;
      if (outside.some(t => t>Math.max(...hits))) afterLastHit++;
      if (hits.length+outside.length<expected) hitWithUnknownAttempts++;
      overlappingUnits++;
      overlappingAttempts+=hits.length;
      if (outside.length) alsoOutside++;
    } else if (expected && outside.length===expected) outsideOnly++;
    else unknownOverlap++;
  }
  return {sensitivity:{kind:"failure_sequence",interruptedOnly,beforeFirstHit,afterLastHit,hitWithUnknownAttempts,
      minimumPossibleHits:overlappingUnits,maximumPossibleHits:overlappingUnits+unknownOverlap},
    review:{kind:"failure_overlap",unit:item.metrics.unit,failedOnly:item.metrics.failedOnly,
    overlappingUnits,overlappingAttempts,alsoOutside,outsideOnly,unknownOverlap},
    check:(afterLastHit ? afterLastHit+" failed-only units had later failures outside recorded interruptions. " : "")+"Review failed-only units with attempts outside interruptions too. Verify retries and monitor gaps before linking a payment to an outage."};
}

export function reviewDecision(name, usable, records, primary, provider) {
  switch (name) {
    case "investigate_revenue_drop": return revenue(usable.get("revenue"));
    case "investigate_deployment_regression": return deployment(usable.get("release"));
    case "investigate_incident_blast_radius": return incident(usable.get("impacts"),usable.get("errors"));
    case "investigate_latency_spike": return latency(usable);
    case "investigate_cost_anomaly": return cost(usable,records,primary,provider);
    case "investigate_payment_failure": return payments(usable.get("payments"),usable.get("interruptions"));
  }
}

// Keep each descriptor specific to its decision. All fields are derived from
// the same snapshot as the review, before timeline and label display limits.
const billProvider = z.enum(["aws","supabase","vercel"]);
const seconds = count.max(253402300799);
export const sensitivitySchemas = {
  investigate_revenue_drop: obj({ kind:z.literal("drop_concentration"), currency,
    basis:z.enum(["signed_lines","gross_captures"]), largestAdverseMinor:count,
    deltaWithoutLargestMinor:z.int(), minimumEntriesToEraseDrop:count.positive() })
    .describe("Remove earlier positive or current negative entries, largest magnitude first. A concentration test on recorded amounts only."),
  investigate_deployment_regression: obj({ kind:z.literal("unassigned_exposure"),
    unassignedRequests:count, minimumExcess:z.number(), maximumExcess:z.number(),
    direction:z.enum(["always_positive","always_negative","always_zero","uncertain"]) })
    .describe("Extremes of summed excess errors under every allocation of unknown versions in the same eligible windows."),
  investigate_incident_blast_radius: obj({ kind:z.literal("confirmed_peak"),
    start:seconds, end:seconds, services:z.array(z.string()).min(1).max(8),
    totalPeakSeconds:seconds.positive(), duringRisingErrorWindowSeconds:seconds.nullable() })
    .describe("First confirmed peak segment, all peak seconds and their overlap with a rising CloudWatch count window. Null if that window is unavailable."),
  investigate_cost_anomaly: obj({ kind:z.literal("offsets"), currency, increasesMinor:count,
    decreasesMinor:count, minimumFlatSets:z.array(obj({ providers:z.array(billProvider).min(1).max(3),
      remainingDeltaMinor:z.int().nonpositive() })).max(3) })
    .describe("Decrease magnitude offsets increases. Smallest sets of rising bills that together erase a net rise if held flat."),
  investigate_payment_failure: obj({ kind:z.literal("failure_sequence"),
    interruptedOnly:count, beforeFirstHit:count, afterLastHit:count, hitWithUnknownAttempts:count,
    minimumPossibleHits:count, maximumPossibleHits:count })
    .describe("Counts of failed-only units. Before and after refer to covered non-interrupted failures relative to confirmed hits. Counts may overlap."),
  investigate_latency_spike: obj({ kind:z.literal("latency_context"),
    windows:z.array(obj({ measure:z.enum(["p95","mean"]), start:seconds, end:seconds,
      queueAloneSeconds:seconds, interruptionAloneSeconds:seconds, bothSeconds:seconds,
      neitherObservedSeconds:seconds, incompleteContext:z.boolean() })).min(1).max(2) })
    .describe("Disjoint observed seconds in each rising measurement window. Unobserved signals may reflect gaps. These seconds do not measure request delay."),
};

// Removing one earlier positive or one later negative entry raises the signed
// delta by its magnitude. The descending prefix first reaching zero is minimal.
function concentration(item) {
  const { deltaMinor, currency } = item.metrics;
  if (deltaMinor >= 0) return;
  const sorted = [...item.support.adverse].sort((a,b) => b-a);
  let remaining = deltaMinor, n = 0;
  while (remaining < 0 && n < sorted.length) remaining += sorted[n++];
  if (remaining < 0) return;
  return {kind:"drop_concentration", currency, basis:item.mode==="statement" ? "signed_lines" : "gross_captures",
    largestAdverseMinor:sorted[0], deltaWithoutLargestMinor:deltaMinor+sorted[0], minimumEntriesToEraseDrop:n};
}

// Unknown-version failures minimize excess on the predecessor and maximize it
// on the release. Successful requests have the opposite monotonicity. Permit
// either allocation in each eligible window, holding known versions fixed.
function exposureBounds(windows) {
  const unassignedRequests = windows.reduce((n,w) => n+(w.unknownVersionRequests ?? 0),0);
  if (!unassignedRequests) return;
  function extreme(maximize) {
    let num = 0n, den = 1n;
    for (const w of windows) {
      const errors = w.unknownVersionWithError ?? 0;
      const successes = (w.unknownVersionRequests ?? 0)-errors;
      const released = BigInt(w.release.requests + (maximize ? errors : successes));
      const baseline = BigInt(w.previous.requests + (maximize ? successes : errors));
      const observed = BigInt(w.release.withError + (maximize ? errors : 0));
      const previous = BigInt(w.previous.withError + (maximize ? 0 : errors));
      num = num*baseline + den*(observed*baseline - released*previous);
      den *= baseline;
    }
    // At most 24 denominators bounded by 2e6 each. Classify before rounding.
    return {num, value:Number(num)/Number(den)};
  }
  const low = extreme(false), high = extreme(true);
  return {kind:"unassigned_exposure",unassignedRequests,minimumExcess:low.value,maximumExcess:high.value,
    direction:low.num>0n ? "always_positive" : high.num<0n ? "always_negative"
      : low.num===0n && high.num===0n ? "always_zero" : "uncertain"};
}

// Up to three comparable parent bills. Preserve every minimum-cardinality
// combination, including alternatives with different remaining deltas.
function offsets(scenarios, net, currency) {
  const rising = scenarios.filter(s => s.deltaMinor>0);
  const increases = rising.reduce((s,b) => s+BigInt(b.deltaMinor),0n);
  const decreases = increases-net;
  if (![increases,decreases].every(v => Number.isSafeInteger(Number(v)))) return;
  const minimumFlatSets = [];
  if (net>0n) {
    let smallest = rising.length;
    for (let mask=1; mask<2**rising.length; mask++) {
      const held = rising.filter((_,i) => mask & (1<<i));
      const remaining = held.reduce((s,b) => s-BigInt(b.deltaMinor),net);
      if (remaining>0n || held.length>smallest) continue;
      if (held.length<smallest) minimumFlatSets.length = 0;
      smallest = held.length;
      minimumFlatSets.push({providers:held.map(b=>b.provider),remainingDeltaMinor:Number(remaining)});
    }
  }
  return {kind:"offsets",currency,increasesMinor:Number(increases),decreasesMinor:Number(decreases),minimumFlatSets};
}

function latency(usable) {
  const pool = usable.get("pool"), monitor = usable.get("interruptions");
  if (!pool || !monitor) return;
  const queues = pool.state==="observed" ? pool.ranges : [];
  const {interruptions,window,gaps} = monitor.support;
  const contains = (rows,t) => rows.some(r => r.start<=t && t<r.end);
  const windows = [];
  for (const [role,measure] of [["latency","p95"],["metric","mean"]]) {
    const observed = usable.get(role);
    if (observed?.state!=="observed") continue;
    const [{start,end}] = observed.ranges;
    const endpoints = new Set([start,end]);
    for (const r of [...queues,...interruptions]) {
      if (r.start>start && r.start<end) endpoints.add(r.start);
      if (r.end>start && r.end<end) endpoints.add(r.end);
    }
    // Partition each measurement once even if several pools are saturated.
    const bins = [0,0,0,0];
    let at = start;
    for (const next of [...endpoints].sort((a,b)=>a-b)) {
      bins[Number(contains(queues,at))+2*Number(contains(interruptions,at))] += next-at;
      at = next;
    }
    const [neitherObservedSeconds,queueAloneSeconds,interruptionAloneSeconds,bothSeconds] = bins;
    const incompleteContext = !!pool.metrics.gaps || pool.query.start>start
      || pool.query.start+pool.query.minutes*60<end || !monitor.metrics.complete
      || window.start>start || window.end<end || gaps.some(r => r.start<end && start<r.end);
    windows.push({measure,start,end,queueAloneSeconds,interruptionAloneSeconds,bothSeconds,
      neitherObservedSeconds,incompleteContext});
  }
  if (windows.length) return {sensitivity:{kind:"latency_context",windows},
    check:"Compare traces inside and outside the joint queue and interruption intervals. Missing observations cannot establish normal operation."};
}
