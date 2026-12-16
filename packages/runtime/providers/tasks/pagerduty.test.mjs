import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./pagerduty.mjs";
import { tasks } from "./pagerduty.examples.mjs";

async function execute(key, edit = () => {}, respond = () => {}) {
  const entry = collectors["pagerduty/" + key],
    example = tasks["pagerduty/" + key];
  const { now, mock } = example,
    options = structuredClone(example.options);
  edit(options, now);
  const io = { now };
  if (entry.kind !== "local")
    io.get = async (path, query = {}) => {
      const result = await mock({ path, query });
      respond(result.body, path);
      return result;
    };
  return entry.answer.parse(await entry.collect(entry.config.parse(options), io));
}

for (const [key, entry] of Object.entries(collectors)) {
  test(key + " validates both schemas and literal operator expectations", async () => {
    z.toJSONSchema(entry.config, { io: "input" });
    z.toJSONSchema(entry.answer, { io: "output" });
    assert(!entry.config.safeParse({ ...tasks[key].options, url: "https://example.invalid" }).success);
    const result = await execute(key.split("/")[1]);
    for (const [path, expected] of Object.entries(tasks[key].expected))
      assert.deepEqual(
        path.split(".").reduce((obj, k) => obj[k], result),
        expected,
        path,
      );
  });
}

test("deployment selection uses a half-open interval and directed scope", async () => {
  const result = await execute("deployment_rca", (o, now) => {
    o.deployments.coverage = "partial";
    o.deployments.records = [
      ["A", 1800],
      ["A", 1801],
      ["A", 0],
      ["D", 100],
    ].map(([service, age], i) => ({
      change: "d" + i,
      environment: "production",
      service,
      at: now - 3600 - age,
    }));
  });
  assert.equal(result.deploymentCoverage, "partial");
  assert.deepEqual(
    result.candidates.map((r) => r.link),
    ["affected"],
  );
  assert.deepEqual(
    result.excluded.map((r) => r.reason),
    ["not_prior", "outside_direct_scope", "before_window"],
  );
  await assert.rejects(
    execute("deployment_rca", undefined, (b) => {
      if (b.incident) b.incident.id = "I2";
    }),
  );
});
test("dependency edges touching neither requested endpoint and pagination fail closed", async () => {
  await assert.rejects(
    execute("service_topology_snapshot", undefined, (b) => {
      b.more = true;
    }),
  );
  await assert.rejects(
    execute("service_topology_snapshot", undefined, (b, path) => {
      if (path.endsWith("/A")) b.relationships[0].dependent_service.id = "Z";
    }),
  );
  const disconnected = await execute("service_topology_snapshot", (o) => {
    o.services = ["A", "D"];
  });
  assert.deepEqual(disconnected.noObservedPath, ["A"]);
  assert.deepEqual(disconnected.paths, []);
});
test("handoff deadline equality, post-cutoff and unmatched records", async () => {
  const result = await execute("escalation_resolver", (o, now) => {
    o.log.events.push(
      { transfer: "handoff1", type: "ack", at: now + 1 },
      { transfer: "handoff2", type: "ack", at: now },
      { transfer: "third", type: "request", at: now - 900 },
      { transfer: "fourth", type: "ack", at: now },
    );
  });
  assert.deepEqual(
    result.transfers.map((r) => r.state),
    ["overdue", "pending", "acknowledged", "unpaired_ack"],
  );
  const partial = await execute("escalation_resolver", (o) => {
    o.log.coverage = "partial";
  });
  assert.deepEqual(
    partial.transfers.map((r) => r.state),
    ["unknown", "unknown"],
  );
  await assert.rejects(
    execute("escalation_resolver", (o) => {
      o.log.shift = "other";
    }),
  );
});
test("same-time other incident and unresolved versions cannot prove an action", async () => {
  const result = await execute("incident_automation_triage", undefined, (b) => {
    if (!b.invocations) return;
    b.invocations.push({ id: "RUN2", action_id: "A", state: "completed", metadata: { incident: { id: "I2" } } });
    b.invocations[0].id = "UNMAPPED";
    b.invocations[0].action_snapshot = { name: "private_name" };
  });
  assert.equal(result.otherIncidentCount, 1);
  assert.deepEqual(
    result.actions.map((a) => a.evidence),
    ["association_only", "incomplete_history"],
  );
  assert.equal(result.unbound[0].invocation, "UNMAPPED");
  assert(!JSON.stringify(result).includes("private_name"));
  await assert.rejects(
    execute("incident_automation_triage", (o) => {
      o.catalog.service = "Z";
    }),
  );
  await assert.rejects(
    execute("incident_automation_triage", (o) => {
      o.catalog.definitions[1].invocationIds = ["RUN2"];
    }),
  );
});
test("pair decisions before nomination and after cutoff cannot close reviews", async () => {
  const result = await execute("related_incident_audit", (o, now) => {
    o.queue.decisions[1].at = now + 1;
    o.queue.decisions.push({ a: "D", b: "C", decision: "confirmed", at: now - 301 });
  });
  assert.deepEqual(result.reviewed, [{ a: "A", b: "B", decision: "confirmed" }]);
  assert.equal(result.pending.length, 1);
  assert.equal(result.unmatchedDecisions, 1);
  await assert.rejects(
    execute("related_incident_audit", (o) => {
      o.queue.nominations[0].b = "A";
    }),
  );
});
test("presence keeps false and zero, suppresses field values, rejects wrong service", async () => {
  for (const value of [false, 0, "private_value", { value: false }, { value: ["private_value"] }]) {
    const result = await execute("required_field_audit", undefined, (b) => {
      if (b.custom_fields?.length) b.custom_fields[0].value = value;
      if (b.service) delete b.service.teams;
    });
    assert.equal(result.presentCount, 1);
    assert.deepEqual(result.byTeam, [{ team: null, items: [0] }]);
    assert(!JSON.stringify(result).includes("private_value"));
  }
  await assert.rejects(
    execute("required_field_audit", undefined, (b) => {
      if (b.service) b.service.id = "Z";
    }),
  );
  await assert.rejects(execute("required_field_audit", undefined, b => {
    if (b.custom_fields?.length) b.custom_fields[0].value = { value: null, unexpected: true };
  }));
});
test("publication matching requires exact incident, channel, promise and cutoff", async () => {
  const result = await execute("status_post_ready", (o, now) => {
    const r = o.publications.records[0];
    o.publications.records.push(
      { ...r, incident: "I2", channel: "C" },
      { ...r, channel: "C", at: now + 1 },
      { ...r, commitment: "other", channel: "C" },
      { ...r, channel: "B", at: now },
    );
    r.at = now;
  });
  assert.deepEqual(
    result.updates.map((r) => r.state),
    ["late", "unknown", "overdue", "upcoming"],
  );
  assert.equal(result.unusedRecords, 3);
  await assert.rejects(
    execute("status_post_ready", (o) => {
      o.schedule.incident = "I2";
    }),
  );
});
test("changed version and unpaired steps are not comparable", async () => {
  const result = await execute("workflow_finder", (o) => {
    o.after.steps[1].version = "v2";
    o.after.steps[0].step = "C";
  });
  assert.deepEqual(result.regressions, []);
  assert.deepEqual(
    result.comparison.map((r) => r.state),
    ["criterion_changed", "removed", "added"],
  );
  await assert.rejects(
    execute("workflow_finder", (o) => {
      o.after.steps[1].step = "B";
    }),
  );
});
test("full invocation window signals incomplete evidence and rejects inconsistent times", async () => {
  const result = await execute("incident_automation_triage", undefined, (b) => {
    if (!b.invocations) return;
    for (let i = 0; i < 24; i++) b.invocations.push({ ...b.invocations[0], id: "other" + i, action_id: "C" });
  });
  assert.equal(result.atLimit, true);
  assert.equal(result.actions[0].evidence, "incomplete_history");
  assert.equal(result.actions[1].evidence, "recorded");
  assert.equal(result.unbound.length, 24);
  await assert.rejects(
    execute("incident_automation_triage", undefined, (b) => {
      if (b.invocations) b.invocations[0].timing[0].timestamp = "1970-01-01T00:00:00Z";
    }),
  );
});

test("upcoming publication checks cannot outrank confirmed pending channels", async () => {
  const result = await execute("status_post_ready", (o, now) => {
    o.schedule.commitments = [
      { commitment: "first", channel: "A", due: now + 600 },
      { commitment: "first", channel: "B", due: now + 300 },
    ];
    o.publications.records = [];
  });
  assert.equal(result.nextDue, result.cutoff + 600);
  assert.deepEqual(result.nextDueChannels, ["A"]);
  assert.equal(result.nextVerificationDue, result.cutoff + 300);
  assert.deepEqual(result.nextVerificationChannels, ["B"]);
});

test("deadlines include cutoff ties once per channel and skip timely receipts and overdue promises", async () => {
  const result = await execute("status_post_ready", (o, now) => {
    o.schedule.commitments = [
      { commitment: "first", channel: "A", due: now },
      { commitment: "first", channel: "C", due: now - 1 },
      { commitment: "first", channel: "D", due: now },
      { commitment: "first", channel: "B", due: now },
      { commitment: "second", channel: "B", due: now },
    ];
  });
  assert.equal(result.nextDue, null);
  assert.deepEqual(result.nextDueChannels, []);
  assert.equal(result.nextVerificationDue, result.cutoff);
  assert.deepEqual(result.nextVerificationChannels, ["B", "D"]);
  const original = await execute("status_post_ready");
  assert.equal(original.nextVerificationDue, null);
  assert.deepEqual(original.nextVerificationChannels, []);
});

test("dependency paths reconcile one-sided endpoint reads without reversing edges", async () => {
  const topology = endpoints => execute("service_topology_snapshot", o => {
    o.services = ["D", "A"];
  }, (body, path) => {
    const ref = id => ({ id, type: "technical_service_reference" });
    const edge = { dependent_service: ref("A"), supporting_service: ref("D") };
    body.relationships = endpoints.includes(path.split("/").at(-1)) ? [edge, edge] : [];
  });
  for (const [endpoint, observedAt] of [["D", "supporting"], ["A", "dependent"]]) {
    const result = await topology([endpoint]);
    assert.deepEqual(result.oneSidedEdges, [{ dependent: "A", supporting: "D", observedAt }]);
    assert.deepEqual(result.graph, [
      { service: "A", dependsOn: ["D"], outsideSelection: 0 },
      { service: "D", dependsOn: [], outsideSelection: 0 },
    ]);
    assert.deepEqual(result.paths, [{ service: "A", focus: "D", path: ["A", "D"], partialLists: ["A"] }]);
    assert.deepEqual(result.noObservedPath, []);
  }
  const agreed = await topology(["A", "D"]);
  assert.equal(agreed.oneSidedEdges, undefined);
  assert.deepEqual(agreed.paths, [{ service: "A", focus: "D", path: ["A", "D"], partialLists: [] }]);
  const absent = await topology([]);
  assert.equal(absent.oneSidedEdges, undefined);
  assert.deepEqual(absent.noObservedPath, ["A"]);
  assert.deepEqual(absent.paths, []);
});

test("path sensitivity checks longer alternatives, shared bottlenecks, cycles and one-sided shortcuts", async () => {
  // A-B-D and A-C-B-D lose B together. Only D reports C-D. Adding C-A
  // closes a cycle, but cannot replace B on an independently reported path.
  async function run(extra, reverse = false) {
    const topology = collectors["pagerduty/service_topology_snapshot"];
    const services = ["A", "B", "C", "D", "E"];
    const ref = id => ({ id, type: "technical_service_reference" });
    const o = topology.config.parse({ services: reverse ? services.reverse() : services, focus: ["D"] });
    return topology.answer.parse(await topology.collect(o, { async get(path) {
      const service = path.split("/").at(-1);
      const edges = ["AB", "AC", "CA", "CB", "BD", "EA", ...extra];
      const relationships = edges.filter(e => e.includes(service) && !(e === "CD" && service === "C"))
        .map(([a, b]) => ({ dependent_service: ref(a), supporting_service: ref(b) }));
      return { body: { relationships: reverse ? relationships.reverse() : relationships } };
    } }));
  }
  const base = await run([]);
  assert.deepEqual(base.paths.map(p => p.service), ["A", "B", "C", "E"]);
  assert.deepEqual(base.sensitivity, { requiredIntermediates: [
    { service: "B", pathIndexes: [0, 2, 3] }, { service: "A", pathIndexes: [3] },
  ], uncorroborated: [] });
  const shortcut = await run(["CD"]);
  assert.deepEqual(shortcut.paths[2].path, ["C", "D"]);
  assert.deepEqual(shortcut.sensitivity, {
    requiredIntermediates: [{ service: "A", pathIndexes: [3] }], uncorroborated: [],
  });
  assert.deepEqual(await run(["CD"], true), shortcut);
  const oneSided = await execute("service_topology_snapshot", o => {
    o.services = ["A", "B", "D"];
  }, (body, path) => {
    if (path.endsWith("/D")) body.relationships = [];
  });
  assert.deepEqual(oneSided.sensitivity, {
    requiredIntermediates: [{ service: "B", pathIndexes: [0] }], uncorroborated: [0, 1],
  });
});
