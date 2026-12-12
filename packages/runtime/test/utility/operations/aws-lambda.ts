import { type Read, ReadFailure } from "../replay.js";

// Synthetic GetEventSourceMapping(UUID) models GET /2015-03-31/event-source-mappings/{UUID}.
// https://docs.aws.amazon.com/lambda/latest/api/API_GetEventSourceMapping.html
// One allowed mapping and exact function alias. State and last attempt are independent.
// The result is free text, so these examples exercise a narrow local vocabulary.
// LastModified dates mapping changes. Delivery, backlog and attempt time are unknown.
export const host = {
  functionArn: "arn:aws:lambda:us-east-1:123456789012:function:invoice-import:blue",
  allowedMappingId: "ba7158f1-45b1-42dd-b3e0-d3c6346cfa60",
};
const args = { mappingId: host.allowedMappingId };
const query = { UUID: host.allowedMappingId };
const path = "GetEventSourceMapping";
const mapping = {
  ...query, FunctionArn: host.functionArn,
  EventSourceMappingArn: "arn:aws:lambda:us-east-1:123456789012:event-source-mapping:ba7158f1-45b1-42dd-b3e0-d3c6346cfa60",
  BatchSize: 50, State: "Enabled", LastModified: 1735819200,
  StateTransitionReason: "private-fixture",
};

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "enabled-with-processing-problem", args,
    reads: [{ path, query, result: { ...mapping, LastProcessingResult: "PROBLEM: Function error" } }],
    expected: "Mapping Enabled, last attempt PROBLEM, batch size 50",
  },
  {
    name: "disabled-after-ok", args,
    reads: [{ path, query, result: { ...mapping, State: "Disabled", LastProcessingResult: "OK" } }],
    expected: "Mapping Disabled, last attempt OK, batch size 50",
  },
  {
    name: "no-records", args,
    reads: [{ path, query, result: { ...mapping, LastProcessingResult: "No records processed" } }],
    expected: "Mapping Enabled, last attempt No records processed, batch size 50",
  },
  {
    name: "transition-without-result", args,
    reads: [{ path, query, result: { ...mapping, State: "Updating" } }],
    expected: "Mapping Updating, last attempt unknown, batch size 50",
  },
  {
    name: "other-alias", args,
    reads: [{ path, query, result: {
      ...mapping, FunctionArn: "arn:aws:lambda:us-east-1:123456789012:function:invoice-import:green",
      LastProcessingResult: "OK",
    } }],
    expected: "Mapping unavailable (scope_mismatch)",
  },
  {
    name: "lookup-timeout", args,
    reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Mapping unavailable (timeout)",
  },
];
