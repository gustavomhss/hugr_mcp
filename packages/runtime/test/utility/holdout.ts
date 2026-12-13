// New operator questions. No prior model transcripts are passed to the model.
import type { Mode, Trial } from "./model-tasks.js";
import { ReadFailure, type Read } from "./replay.js";

type Scenario = "duplicate" | "partial" | "wrongDetail" | "many" | "window" | "wrongList";
function service(name: string, sid: string, scenario: Scenario, expected: string, pt: boolean): Trial {
  const question = pt
    ? `Como o PagerDuty agrupa alertas de ${name}? Exija nome exato e único, lista completa e detalhe do mesmo serviço e configuração. Pare na primeira incerteza. Responda só time:<segundos>, absent para lista completa vazia, service_ambiguous para homônimos, list_incomplete sem prova de cobertura, multiple_settings para várias configurações, reference_mismatch para referência de outro serviço ou detail_mismatch para detalhe divergente.`
    : `Check PagerDuty grouping for ${name}. Require one exact service name, a complete settings list and a detail matching both IDs. Stop at the first uncertainty. Reply only time:<seconds>, absent for a complete empty list, service_ambiguous for duplicate names, list_incomplete without proof of coverage, multiple_settings for several settings, reference_mismatch for another service's reference or detail_mismatch for a mismatched detail.`;
  const services = [{ id: sid, name }];
  if (scenario === "duplicate") services.push({ id: "svc92", name });
  if (scenario === "window") services.unshift({ id: "svc75", name: name + " Beta" });
  const reads: Read[] = [{ path: "/services", query: { query: name }, result: { services, total: services.length } }];
  const ref = { id: "g_" + sid, service: { id: sid }, type: "time" };
  const other = { ...ref, service: { id: "svc84" } };
  const settings = scenario === "many" ? [ref, { ...ref, id: "g82" }]
    : scenario === "wrongList" ? [other] : [ref];
  if (scenario !== "duplicate") reads.push({
    path: "/alert_grouping_settings", query: { "service_ids[]": sid },
    result: scenario === "partial" ? { alert_grouping_settings: [] } : { alert_grouping_settings: settings, more: false },
  });
  if (scenario === "window" || scenario === "wrongDetail") reads.push({
    path: "/alert_grouping_settings/" + ref.id, result: { alert_grouping_setting: {
      ...(scenario === "window" ? ref : other), config: { time_window: 150 },
    } },
  });
  return { id: name, mode: "single", question, reads, expected };
}

function check(id: string, name: string, blocking: boolean, conclusion = "succeeded") {
  return { id, name, blocking, status: "completed", conclusion };
}

function deployment(id: string, checks: ReturnType<typeof check>[], route: "other" | "foreign" | "same" | "timeout",
  expected: string, pt: boolean): Trial {
  const question = pt
    ? `Avalie a produção ${id} de store em main. Verifique o deployment, os checks e api.invalid. tests e todos os checks bloqueantes são obrigatórios. Responda só VEREDITO/ROTA. Falha obrigatória implica BLOCK. Senão, UNKNOWN se um obrigatório faltar, tiver nome duplicado ou a rota não puder ser confirmada no mesmo projeto. Caso contrário PASS, inclusive se outro deployment servir o alias. Use selected para ${id}, other para outro destino confirmado e unavailable sem confirmação.`
    : `Review production deployment ${id} of store on main. Verify deployment, checks and api.invalid. Require tests and every blocking check. Return only VERDICT/ROUTE. A required failure means BLOCK. Otherwise use UNKNOWN for a missing or duplicated required name, or routing unverified within the project. Else PASS even if a different deployment serves the alias. Route is selected for ${id}, other for another confirmed destination, unavailable if unconfirmed.`;
  const reads: Read[] = [
    { path: "/v13/deployments/" + id,
      result: { projectId: "store", id, meta: { githubCommitRef: "main" }, state: "READY", target: "production" } },
    { path: "/v1/deployments/" + id + "/checks", result: { complete: true, checks } },
    { path: "/v4/aliases/api.invalid", result: route === "timeout" ? new ReadFailure("timeout")
      : { alias: "api.invalid", projectId: route === "foreign" ? "archive" : "store",
        deploymentId: route === "other" ? "d29" : id } },
  ];
  return { id, mode: "single", question, reads, expected };
}

const green = check("ci91", "tests", true);
const cases = [
  service("Returns", "svc81", "duplicate", "service_ambiguous", false),
  deployment("d42", [check("ci15", "lint", false)], "same", "UNKNOWN/selected", true),
  service("Invoices", "svc76", "window", "time:150", true),
  deployment("d87", [green, check("ci03", "build", true, "failed")], "other", "BLOCK/other", false),
  service("Invoices West", "svc27", "partial", "list_incomplete", true),
  deployment("d36", [green], "foreign", "UNKNOWN/unavailable", false),
  service("Subscriptions", "svc67", "wrongDetail", "detail_mismatch", false),
  deployment("d51", [green, check("ci22", "preview", false, "failed")], "other", "PASS/other", true),
  service("Search", "svc33", "many", "multiple_settings", true),
  deployment("d24", [green, check("ci08", "tests", true)], "same", "UNKNOWN/selected", false),
  service("Stock", "svc50", "wrongList", "reference_mismatch", false),
  deployment("d95", [check("ci66", "tests", true, "failed")], "timeout", "BLOCK/unavailable", true),
];

// Balanced starting positions. Each domain has six questions.
export const holdout = cases.flatMap((t, index) => {
  const modes: Mode[] = t.reads[0]!.path === "/services" ? ["single", "composite"] : ["single", "batch", "composite"];
  const start = Math.floor(index / 2) % modes.length;
  return [...modes.slice(start), ...modes.slice(0, start)].map(mode => ({ ...t, mode }));
});
