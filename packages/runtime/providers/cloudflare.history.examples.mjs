import { examples } from "./cloudflare.examples.mjs";

const id = "cloudflare/device_posture_triage";
const entry = examples[id];
const { options } = entry;
const [pass, fail] = options.evaluations.rows;
function slice(after, row) {
  return { ...entry, now: row.at + 10,
    options: { ...options, evaluationHistory: "incremental", through: row.at,
      evaluations: { ...options.evaluations, after, rows: [row] } } };
}
export const histories = {
  [id]: { first: slice(pass.at - 60, pass), second: slice(pass.at, fail) },
};
