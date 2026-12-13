import { examples } from "./vercel.examples.mjs";

function sequence(id, changes) {
  const e = examples[id];
  const first = { ...e, options: { ...e.options, historyWindows: 3 } };
  const second = { ...first, now: e.now + 60, options: { ...first.options, ...changes(e.now) } };
  return { first, second };
}

export const histories = {
  "vercel/canary_health_snapshot": sequence("vercel/canary_health_snapshot", now => ({
    start: now - 10, end: now + 50, canary: { requests: 100, errors: 0 }, stable: { requests: 200, errors: 10 },
  })),
  "vercel/log_drain_health_check": sequence("vercel/log_drain_health_check", now => ({
    from: now + 1, through: now + 60, emissions: [], receipts: [{ event: "evt1", id: "arrival", at: now + 10 }],
  })),
  "vercel/sso_lockout_diagnosis": sequence("vercel/sso_lockout_diagnosis", now => ({
    from: now + 1, through: now + 60, changes: [{ id: "left", at: now + 5, state: "absent" }],
  })),
};
