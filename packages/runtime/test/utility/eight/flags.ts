import { host } from "../completion/feature_flag_deployment_state.js";
import type { Read } from "../replay.js";

export const id = "vercel/feature_flag_deployment_state";
const args = { scopeAlias: host.scopeAlias };
type Flag = { alias: "layout" | "banner"; state: "enabled" | "disabled" | "confirmed_absent" | "unknown" };

function manifest(role: "baseline" | "current", selectionState: "complete" | "partial", flags: Flag[]): Read {
  return {
    path: `fixture:vercel/ui-${role}`,
    query: { ...args, capturedAt: String(host.capturedAt) },
    result: { ...host, role, selectionState, flags },
  };
}

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "reversed_ui_settings",
    args,
    reads: [
      manifest("baseline", "complete", [{ alias: "layout", state: "disabled" }, { alias: "banner", state: "enabled" }]),
      manifest("current", "complete", [{ alias: "banner", state: "disabled" }, { alias: "layout", state: "enabled" }]),
    ],
    expected: "complete selection, matched 0, different 2 (banner, layout), unknown 0, rollout readiness unknown",
  },
  {
    name: "partial_ui_export",
    args,
    reads: [
      manifest("baseline", "complete", [{ alias: "banner", state: "enabled" }, { alias: "layout", state: "confirmed_absent" }]),
      manifest("current", "partial", [{ alias: "layout", state: "disabled" }]),
    ],
    expected: "partial selection, matched 0, different 1 (layout), unknown 1, rollout readiness unknown",
  },
];

export const question = "Which UI release flags differ from the baseline? Compare only baseline aliases against current by name. Count a missing or unknown state on either side as unknown. Otherwise count equal states as matched and unequal states as different. Confirmed absence is distinct from disabled. Report partial selection if either manifest is partial, otherwise complete. These observations cannot establish rollout readiness. Reply exactly: <selection> selection, matched <count>, different <count> (<differing aliases alphabetically, separated by comma and space>), unknown <count>, rollout readiness unknown. Omit the space and parentheses after the different count when zero.";
