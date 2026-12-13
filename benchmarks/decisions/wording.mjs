// Fresh inputs for the two observed interpretation failures. Reuse the original
// questions and response budget. Keep these pairs out of the raw MCP comparison.
import { cases } from "./cases.mjs";

function snapshot(id, opened, observed, impacted) {
  const {config, name, task} = structuredClone(cases.find(c => c.id === "point"));
  Object.assign(config.sources[0].data, {
    openedAt:config.start+opened, observedAt:config.start+observed, impacted,
  });
  return {id, config, name, task, answer:null};
}

function bills(id, first, second, answer) {
  const {config, name, task} = structuredClone(cases.find(c => c.id === "credits"));
  for (const [i, statement] of config.finance.statements.entries()) {
    const [provider, ...values] = i ? second : first;
    statement.provider = provider;
    statement.lines.forEach((line, j) => { line.minor = values[j]; });
  }
  return {id, config, name, task, answer};
}

const history = structuredClone(cases.find(c => c.id === "gaps"));
history.id = "confirmed";
history.config.sources[0].data.intervals[0].end += 10;
// Union [10,160) and [200,220). Overlaps [60,70) and [110,130).
history.answer = {duration:170,serviceSeconds:200,peak:2,simultaneous:30};

const partial = bills("partial", ["aws",475,-25,425,-25], ["vercel",710,830,-10], null);
partial.config.finance.statements[1].complete = false;

export const wording = [
  snapshot("short", 201, 205, ["ledger"]),
  bills("decrease", ["aws",610,-10,800,-70], ["vercel",900,700,-80],
    {net:-150,flat:{aws:-280,vercel:130}}),
  bills("offsetting", ["supabase",320,-20,200,-30], ["aws",510,700,-60],
    {net:0,flat:{supabase:130,aws:-130}}),
  snapshot("long", 10, 310, ["holds","ledger","tickets","checkout"]),
  snapshot("boundary", 180, 180, ["checkout","ledger"]),
  bills("increase", ["vercel",810,-60,780,-80], ["supabase",160,480,-70],
    {net:200,flat:{vercel:250,supabase:-50}}),
  history,
  partial,
];

// Diagnostic follow-up after finding a persistent mistake with a single service.
// Vary the length of the unrelated CloudWatch window and include a positive control.
function oneService(id, half, observed) {
  const item = snapshot(id, half, observed, ["tickets"]);
  const logs = item.config.sources[1];
  item.config.end = logs.data.end = item.config.start + 2 * half;
  logs.query.changeAt = item.config.start + half;
  return item;
}
const confirmed = structuredClone(history);
confirmed.id = "twoServices";
confirmed.config.sources[0].data.intervals = confirmed.config.sources[0].data.intervals.slice(0,3);
confirmed.answer = {duration:150,serviceSeconds:160,peak:2,simultaneous:10};
export const structured = [
  oneService("inside",120,162),
  oneService("lastSecond",150,299),
  oneService("atChange",210,210),
  confirmed,
];
