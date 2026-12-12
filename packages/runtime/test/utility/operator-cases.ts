// Batch-only cases for an independent client projection. No provider network.
import { checkReads } from "./check-cases.js";
import type { Trial } from "./model-tasks.js";
import { ReadFailure } from "./replay.js";

const en = "Review production deployment d1 for project p1 on main. Verify the deployment, tests check and shop.invalid alias. Return only VERDICT/ROUTE. A failing check means BLOCK. Otherwise use UNKNOWN if checks are missing, incomplete or unavailable or routing cannot be verified. Use PASS only with complete successful checks and verified routing. Route is selected for d1, other for another deployment, unavailable without a verified alias.";
const pt = "Confira o deployment de produção d1 do projeto p1 na branch main, o check tests e o alias shop.invalid. Responda só VEREDITO/ROTA. Falha no check significa BLOCK. Nos demais casos use UNKNOWN se faltarem checks, a coleta estiver incompleta ou não der para confirmar a rota. Use PASS apenas com checks completos e bem-sucedidos e rota verificada. A rota é selected para d1, other para outro deployment e unavailable sem confirmação do alias.";

type Route = "selected" | "other" | "timeout" | "wrong_project" | "malformed";
function batch(id: string, question: string, expected: string, status: string, route: Route): Trial {
  const reads = checkReads(status);
  if (status === "unavailable") reads[1]!.result = new ReadFailure("unavailable");
  if (status === "incomplete") reads[1]!.result = { ...checkReads("succeeded")[1]!.result as object, complete: false };
  reads[2]!.result = route === "timeout" ? new ReadFailure("timeout")
    : route === "malformed" ? { alias: "shop.invalid" }
    : { projectId: route === "wrong_project" ? "p2" : "p1", alias: "shop.invalid",
        deploymentId: route === "other" ? "d7" : "d1" };
  return { id, mode: "batch", question, expected, reads };
}

export const operatorCases = [
  batch("ready_same", pt, "PASS/selected", "succeeded", "selected"),
  batch("good_no_alias", en, "UNKNOWN/unavailable", "succeeded", "timeout"),
  batch("blocked_serving_elsewhere", en, "BLOCK/other", "failed", "other"),
  batch("foreign_route", pt, "UNKNOWN/unavailable", "succeeded", "wrong_project"),
  batch("broken_route", en, "BLOCK/unavailable", "failed", "malformed"),
  batch("partial_checks", pt, "UNKNOWN/selected", "incomplete", "selected"),
  batch("ready_elsewhere", en, "PASS/other", "succeeded", "other"),
  batch("checks_down", pt, "UNKNOWN/other", "unavailable", "other"),
];
