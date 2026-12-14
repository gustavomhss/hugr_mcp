import { createHash } from "node:crypto";
import { canonical } from "../../history.mjs";
import { diagnosticContracts } from "../../composition/contracts.mjs";
import { collectionRequirements } from "../../composition/index.mjs";
import { makePlanner } from "./core.mjs";
export const digest = v => createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
export const {compile,saveIntent,reuseIntent} = makePlanner({
  contracts: diagnosticContracts, preflight: collectionRequirements, digest,
});
