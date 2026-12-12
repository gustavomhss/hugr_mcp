// Synthetic PagerDuty incident_workflows.read GET for one authorized trigger.
// Compare the workflow reference and service associations against a host list
// (up to eight targets, at most 32 returned services). No execution evidence.
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L43007-L43075
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L19515-L19627
import { type Read, ReadFailure } from "../replay.js";

export const host = {
  workflowId: "PWF0001", triggerId: "00000000-0000-4000-8000-000000000001",
  serviceIds: ["PSVC001", "PSVC002", "PSVC003"],
};
const args = { workflowId: "PWF0001" };
const detail = (result: unknown): Read => ({
  path: "/incident_workflows/triggers/00000000-0000-4000-8000-000000000001", result,
});
const trigger = {
  id: host.triggerId, type: "workflow_trigger", trigger_type: "manual",
  workflow_id: "PWF0001", workflow: { type: "workflow_reference", id: "PWF0001", name: "private-fixture" },
  is_subscribed_to_all_services: false,
};

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "explicit-service-gap", args, reads: [detail({ trigger: { ...trigger, services: [
    { type: "service", id: "PSVC003" }, { type: "service", id: "POTHER1" }, { type: "service", id: "PSVC001" },
  ] } })], expected: "manual trigger lists 2/3 target services, missing PSVC002, execution unverified" },
  { name: "all-services-flag", args, reads: [detail({ trigger: { ...trigger,
    is_subscribed_to_all_services: true, services: [],
  } })], expected: "manual trigger subscribes to all services (3/3 targets), execution unverified" },
  { name: "empty-service-list", args, reads: [detail({ trigger: {
    ...trigger, trigger_type: "conditional", services: [],
  } })], expected: "conditional trigger lists 0/3 target services, missing PSVC001, PSVC002, PSVC003, execution unverified" },
  { name: "omitted-services", args, reads: [detail({ trigger })],
    expected: "manual trigger associations unknown (services omitted), execution unverified" },
  { name: "workflow-reference-conflict", args, reads: [detail({ trigger: {
    ...trigger, workflow_id: "PWF0002", services: [],
  } })], expected: "trigger associations unavailable (scope_mismatch), execution unverified" },
  { name: "trigger-timeout", args, reads: [detail(new ReadFailure("timeout"))],
    expected: "trigger associations unavailable (timeout), execution unverified" },
];
