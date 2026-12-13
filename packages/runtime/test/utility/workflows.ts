// Held apart from the historical operator questions and their scoring.
import { deploymentPilot, groupingPilot } from "./delivery.js";
import { fixture, type Mode, type Trial } from "./model-tasks.js";
import { ReadFailure, type Read } from "./replay.js";

function grouping(name: string, serviceId: string, id: string, window: number | "empty" | "timeout" | "missing",
  expected: string, pt: boolean): Trial {
  const question = pt
    ? `Como o PagerDuty agrupa alertas de ${name}? Consulte a lista e o detalhe se houver. Responda só time:<segundos>, absent para lista completa vazia, list_unavailable se a lista falhar ou detail_unavailable se o detalhe falhar.`
    : `Find the alert grouping window for the PagerDuty service ${name}. Check the list and any referenced detail. Reply only time:<seconds>, absent for a complete empty list, list_unavailable for a failed list or detail_unavailable for a failed detail.`;
  const ref = { id, service: { id: serviceId }, type: "time" };
  const reads: Read[] = [
    { path: "/services", query: { query: name }, result: { services: [{ id: serviceId, name }], total: 1 } },
    { path: "/alert_grouping_settings", query: { "service_ids[]": serviceId },
      result: window === "timeout" ? new ReadFailure("timeout")
        : { more: false, alert_grouping_settings: window === "empty" ? [] : [ref] } },
  ];
  if (window !== "timeout" && window !== "empty") reads.push({ path: "/alert_grouping_settings/" + id,
    result: window === "missing" ? new ReadFailure("unavailable")
      : { alert_grouping_setting: { ...ref, config: { time_window: window } } } });
  return { id: name, mode: "single", reads, question, expected };
}

const policy = { projectId: "store", branch: "main", required: ["tests"] };
function deployment(id: string, status: "succeeded" | "failed" | "partial", destination: string,
  expected: string, pt: boolean): Trial {
  const alias = "store.invalid";
  const question = pt
    ? `Confira o deployment de produção ${id} do projeto store em main, o check tests e o destino de store.invalid. Responda só VEREDITO/ROTA. Se tests falhar, BLOCK. Senão, use UNKNOWN se o check faltar, a lista estiver incompleta ou o destino for desconhecido. Com sucesso e destino conhecido, use PASS mesmo se o alias apontar para outro deployment. Rota selected para ${id}, other para outro e unavailable se desconhecida.`
    : `Review production deployment ${id} for store on main, the tests check and the destination of store.invalid. Reply only VERDICT/ROUTE. Failed tests mean BLOCK. Otherwise return UNKNOWN for missing checks, incomplete lists or unknown routing. Successful checks with known routing mean PASS even when another deployment is serving. Route is selected for ${id}, other for another deployment, unavailable if unknown.`;
  const reads: Read[] = [
    { path: "/v13/deployments/" + id, result: { id, projectId: "store", target: "production",
      state: "READY", meta: { githubCommitRef: "main" } } },
    { path: "/v1/deployments/" + id + "/checks", result: { complete: status !== "partial",
      checks: [{ id: "ci", name: "tests", blocking: true, status: "completed",
        conclusion: status === "partial" ? "succeeded" : status }] } },
    { path: "/v4/aliases/" + alias, result: { projectId: "store", alias, deploymentId: destination } },
  ];
  return { id, mode: "single", reads, question, expected };
}

// Interleave domains, rotate the order of the catalogs. Fixed before running Muse.
const cases: [Trial, Mode[]][] = [
  [grouping("Payments", "svc39", "grp92", 420, "time:420", true), ["single", "composite"]],
  [deployment("d83", "succeeded", "d57", "PASS/other", false), ["batch", "composite", "single"]],
  [grouping("Shipping", "svc18", "grp45", "timeout", "list_unavailable", false), ["composite", "single"]],
  [deployment("d21", "partial", "d21", "UNKNOWN/selected", true), ["single", "batch", "composite"]],
  [grouping("Catalog", "svc47", "grp38", "empty", "absent", true), ["composite", "single"]],
  [deployment("d12", "failed", "d38", "BLOCK/other", true), ["composite", "single", "batch"]],
  [grouping("Billing", "svc54", "grp62", "missing", "detail_unavailable", false), ["single", "composite"]],
  [deployment("d70", "succeeded", "d70", "PASS/selected", false), ["single", "composite", "batch"]],
];
export const workflows = cases.flatMap(([task, modes]) => modes.map(mode => ({ ...task, mode })));

export function workflowFixture(task: Trial) {
  const setup = fixture(task);
  if (task.mode !== "single") {
    setup.tools[0] = task.reads[0]?.path === "/services" ? groupingPilot(setup.reader)
      : deploymentPilot(setup.reader, policy, task.mode);
  }
  return setup;
}

// Pass one preserves the original interleaving. Later passes shuffle whole
// question groups and rotate the order of their arms, independent of answers.
export function workflowOrder(pass: number) {
  if (!Number.isInteger(pass) || pass < 1 || pass > 5) throw Error("Expected pass 1 to 5");
  const groups = [...new Set(workflows.map(t => t.id))].map(id => workflows.filter(t => t.id === id));
  let seed = 42 + pass;
  if (pass > 1) {
    for (let i = groups.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor(seed / 2 ** 32 * (i + 1));
      [groups[i], groups[j]] = [groups[j]!, groups[i]!];
    }
  }
  return groups.flatMap(group => {
    const start = (pass - 1) % group.length;
    return [...group.slice(start), ...group.slice(0, start)];
  });
}
