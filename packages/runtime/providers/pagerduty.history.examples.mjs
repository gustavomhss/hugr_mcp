import { examples } from "./pagerduty.examples.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const recovery = examples[health];
const policy = examples[context];

export const histories = {
  [health]: {
    first: { ...recovery, options: { ...recovery.options, rememberImpacts: true } },
    second: {
      ...recovery, now: recovery.now + 600,
      options: {
        ...recovery.options, rememberImpacts: true, cutoff: recovery.now + 600, historicalServiceIds: [],
        intervals: [...recovery.options.intervals,
          { serviceId: "PBIZ1", start: recovery.now, end: recovery.now + 600, state: "operational" },
          { serviceId: "PBIZ2", start: recovery.now, end: recovery.now + 600, state: "unknown" }],
      },
      async mock(call) {
        if (call.path === "/incidents/PINC1/business_services/impacts")
          return { body: { services: [], limit: 100, next_cursor: null }, headers: new Headers() };
        return recovery.mock(call);
      },
    },
  },
  [context]: {
    first: { ...policy, options: { ...policy.options, rememberPolicies: true } },
    second: {
      ...policy, now: policy.now + 600,
      options: {
        ...policy.options, rememberPolicies: true, previous: [], historyComplete: false,
        current: { ...policy.options.current, start: policy.now + 300, policy: "PPOL3" },
      },
      async mock(call) {
        if (call.path === "/services/PSERVICE")
          return { body: { service: { id: "PSERVICE", escalation_policy: { id: "PPOL3" }, teams: [{ id: "PTEAM" }] } },
            headers: new Headers() };
        return policy.mock(call);
      },
    },
  },
};
