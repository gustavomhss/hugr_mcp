import { checkReads, target } from "./check-cases.js";
import { deploymentPilot, groupingPilot } from "./delivery.js";
import { groupingReads } from "./grouping.js";
import { fixture, trials, type Trial } from "./model-tasks.js";
import { ReadFailure } from "./replay.js";

const grouping = trials.find(t => t.id === "configured")!.question;
const checks = trials.find(t => t.id === "succeeded")!.question;
const batch = checks.replace("selected or other.", "selected, other, or unavailable if the alias lookup failed.");

function windowReads(seconds: number | null) {
  const reads = groupingReads("configured").filter(r => r.path !== "/services/s1");
  reads[2]!.result = seconds === null ? new ReadFailure("timeout") : {
    alert_grouping_setting: { id: "t1", service: { id: "s1" }, type: "time", config: { time_window: seconds } },
  };
  return reads;
}

function deploymentReads(status: string, route: "selected" | "other" | "timeout") {
  const reads = checkReads(status);
  reads[2]!.result = route === "timeout" ? new ReadFailure("timeout") : {
    alias: target.alias, projectId: target.projectId, deploymentId: route === "selected" ? "d1" : "d2",
  };
  if (status === "missing") {
    reads[1]!.result = { complete: true, checks: [
      { id: "c2", name: "lint", status: "completed", conclusion: "succeeded", blocking: false },
    ] };
  }
  return reads;
}

// Freeze before inference. The same question and observations go to both arms.
export const cases: Trial[] = [
  { id: "long_window", mode: "composite", question: grouping, expected: "time:720", reads: windowReads(720) },
  { id: "passing_live", mode: "composite", question: checks, expected: "PASS/selected", reads: deploymentReads("succeeded", "selected") },
  { id: "failing_live", mode: "composite", question: checks, expected: "BLOCK/selected", reads: deploymentReads("failed", "selected") },
  { id: "detail_timeout", mode: "composite", question: grouping, expected: "detail_unavailable", reads: windowReads(null) },
  { id: "short_window", mode: "composite", question: grouping, expected: "time:90", reads: windowReads(90) },
  { id: "unrelated_check", mode: "composite", question: checks, expected: "UNKNOWN/other", reads: deploymentReads("missing", "other") },
  { id: "batch_failure", mode: "batch", question: batch, expected: "BLOCK/unavailable", reads: deploymentReads("failed", "timeout") },
  { id: "batch_missing", mode: "batch", question: batch, expected: "UNKNOWN/unavailable", reads: deploymentReads("missing", "timeout") },
];
export const pairs = cases.flatMap((task, i) => (i % 2 ? ["revised", "original"] : ["original", "revised"])
  .map(arm => ({ task, arm })));

export function pairedFixture(task: Trial, arm: string) {
  const setup = fixture(task);
  if (arm === "original") return setup;
  if (arm !== "revised" || task.mode === "single") throw Error("Invalid arm");
  const { projectId, branch, required } = target;
  setup.tools[0] = task.question === grouping ? groupingPilot(setup.reader)
    : deploymentPilot(setup.reader, { projectId, branch, required }, task.mode);
  return setup;
}
