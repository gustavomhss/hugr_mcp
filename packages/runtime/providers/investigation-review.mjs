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
  if (item.mode === "statement") {
    const {positiveDeltaMinor,negativeDeltaMinor} = item.support;
    return {review:{kind:"signed_lines",currency,positiveDeltaMinor,negativeDeltaMinor},
      check:"Inspect positive and negative line changes separately. Line signs cannot identify refunds or numbers of orders."};
  }
  if (!beforeCaptures) return;
  // Round once, half up. Derive the residual by subtraction to preserve the signed total.
  const n = BigInt(beforeCaptures);
  const atBaselineAverageMinor = Number((2n*BigInt(beforeMinor)*BigInt(afterCaptures)+n)/(2n*n));
  if (!Number.isSafeInteger(atBaselineAverageMinor)) return;
  const volumeDeltaMinor = atBaselineAverageMinor-beforeMinor;
  const averageDeltaMinor = afterMinor-atBaselineAverageMinor;
  return {review:{kind:"capture_mix",currency,atBaselineAverageMinor,volumeDeltaMinor,averageDeltaMinor,pending},
    check:(pending ? "Recheck pending charges first. " : "") +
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
  return {review:{kind:"release_exposure",comparedWindows:windows.length,excludedWindows:item.routeWindows.length-windows.length,
    observedErrors:errors,expectedErrors:display(expected),netExcess:display(BigInt(errors)*scale-expected),
    leadingRoutes,leadingExcess:best ? display(best) : null},
    check:(best ? "Inspect the largest modeled excess on "+leadingRoutes.join(", ")+". " : "") +
      "Compare errors with predecessor rates at current traffic. Exclude unmatched and below-threshold pairs. This does not prove release causality."};
}

function incident(item) {
  if (item?.reason !== "historical_impacts") return;
  // Per-service intervals were deduplicated and clipped by the history analyzer.
  // Group endpoints at the same second to avoid counting touching intervals twice.
  const events = new Map();
  for (const {start,end} of item.ranges) {
    events.set(start,(events.get(start) ?? 0)+1);
    events.set(end,(events.get(end) ?? 0)-1);
  }
  let previous, active=0, confirmedSeconds=0, serviceSeconds=0, peakServices=0, simultaneousSeconds=0;
  for (const at of [...events.keys()].sort((a,b)=>a-b)) {
    if (active) {
      confirmedSeconds += at-previous;
      serviceSeconds += active*(at-previous);
      if (active>1) simultaneousSeconds += at-previous;
      peakServices = Math.max(peakServices,active);
    }
    active += events.get(at);
    previous = at;
  }
  return {review:{kind:"impact_duration",confirmedSeconds,serviceSeconds,peakServices,simultaneousSeconds,
    lowerBound:!item.metrics.complete},
    check:"Check the incident timeline for concurrent service impact. Service-seconds count simultaneous services separately. Neither measure is customer downtime."};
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
  return {review:{kind:"bill_scenarios",currency,netDeltaMinor:Number(net),scenarios},
    check:"Hold one selected provider bill flat at a time. Verify that these scopes are disjoint before using their combined change. Never add component costs again."};
}

function payments(item, monitor) {
  if (!item?.support || !monitor?.support) return;
  const {window,gaps,interruptions} = monitor.support;
  const contains = (r,t) => r.start<=t && t<r.end;
  let overlappingUnits=0, overlappingAttempts=0, alsoOutside=0, outsideOnly=0, unknownOverlap=0;
  for (const {times,expected} of item.support) {
    let hits=0, outside=0;
    for (const t of times) {
      if (interruptions.some(r=>contains(r,t))) hits++;
      else if (monitor.metrics.complete && contains(window,t) && !gaps.some(r=>contains(r,t))) outside++;
    }
    if (hits) {
      overlappingUnits++;
      overlappingAttempts+=hits;
      if (outside) alsoOutside++;
    } else if (expected && outside===expected) outsideOnly++;
    else unknownOverlap++;
  }
  return {review:{kind:"failure_overlap",unit:item.metrics.unit,failedOnly:item.metrics.failedOnly,
    overlappingUnits,overlappingAttempts,alsoOutside,outsideOnly,unknownOverlap},
    check:"Review failed-only units with attempts outside interruptions too. Verify retries and monitor gaps before linking a payment to an outage."};
}

export function reviewDecision(name, usable, records, primary, provider) {
  switch (name) {
    case "investigate_revenue_drop": return revenue(usable.get("revenue"));
    case "investigate_deployment_regression": return deployment(usable.get("release"));
    case "investigate_incident_blast_radius": return incident(usable.get("impacts"));
    case "investigate_cost_anomaly": return cost(usable,records,primary,provider);
    case "investigate_payment_failure": return payments(usable.get("payments"),usable.get("interruptions"));
  }
}
