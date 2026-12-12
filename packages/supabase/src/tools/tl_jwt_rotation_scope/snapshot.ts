// Pure inventory of supplied JWT configuration flags and name-rule observations.
// No token, signing material, secret value, provider client or operational mutation.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "supabase_jwt_configuration_inventory_snapshot";
const postgrest = z.strictObject({
  state: sourceState,
  legacySecretConfigured: z.boolean().nullable(),
  signingKeyReference: z.enum(["present", "absent", "unknown"]),
});
const functionObservation = z.strictObject({ alias: observationId, verifyJwt: z.boolean().nullable() });
const secretObservation = z.strictObject({ alias: observationId, nameMatchesRule: z.boolean().nullable() });
const inputShape = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_jwt_configuration_inventory"),
  postgrest,
  functions: z.strictObject({ state: sourceState, records: z.array(functionObservation).max(24) }),
  secrets: z.strictObject({ state: sourceState, nameRuleAlias: observationId, records: z.array(secretObservation).max(24) }),
};

export const JwtConfigurationInventoryInput = z.strictObject(inputShape).superRefine((s, ctx) => {
  if (s.postgrest.state === "unavailable"
    && (s.postgrest.legacySecretConfigured !== null || s.postgrest.signingKeyReference !== "unknown")) {
    ctx.addIssue({ code: "custom", path: ["postgrest"], message: "Unavailable configuration must retain unknown presence flags" });
  }
  for (const family of ["functions", "secrets"] as const) {
    const source = s[family];
    if (source.state === "unavailable" && source.records.length > 0) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Unavailable collection cannot carry observations" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [family, "records"], message: "Duplicate observation alias within source" });
    }
  }
});
type Input = z.infer<typeof JwtConfigurationInventoryInput>;

const count = z.number().int().min(0).max(24);
const findingsShape = z.strictObject({
  ...inputShape,
  counts: z.strictObject({
    selectedFunctions: count,
    knownVerificationFlags: count,
    verificationEnabled: count,
    verificationDisabled: count,
    verificationUnknown: count,
    selectedSecrets: count,
    knownNameClassifications: count,
    nameRuleMatches: count,
    nameRuleNonmatches: count,
    nameClassificationUnknown: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    knownFunctionFlagFraction: z.number().min(0).max(1).nullable(),
  }),
  functionVerificationSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;

function derive(s: Input): Findings {
  const functions = {
    state: s.functions.state,
    records: [...s.functions.records].sort((a, b) => compare(a.alias, b.alias)),
  };
  const secrets = {
    state: s.secrets.state,
    nameRuleAlias: s.secrets.nameRuleAlias,
    records: [...s.secrets.records].sort((a, b) => compare(a.alias, b.alias)),
  };
  const selectedFunctions = functions.records.length;
  const verificationEnabled = functions.records.filter(r => r.verifyJwt === true).length;
  const verificationDisabled = functions.records.filter(r => r.verifyJwt === false).length;
  const knownVerificationFlags = verificationEnabled + verificationDisabled;
  const selectedSecrets = secrets.records.length;
  const nameRuleMatches = secrets.records.filter(r => r.nameMatchesRule === true).length;
  const nameRuleNonmatches = secrets.records.filter(r => r.nameMatchesRule === false).length;
  const knownNameClassifications = nameRuleMatches + nameRuleNonmatches;
  const partial = s.postgrest.state !== "complete" || s.postgrest.legacySecretConfigured === null
    || s.postgrest.signingKeyReference === "unknown" || functions.state !== "complete"
    || secrets.state !== "complete" || knownVerificationFlags !== selectedFunctions
    || knownNameClassifications !== selectedSecrets;
  return {
    ...s, functions, secrets,
    counts: {
      selectedFunctions, knownVerificationFlags, verificationEnabled, verificationDisabled,
      verificationUnknown: selectedFunctions - knownVerificationFlags,
      selectedSecrets, knownNameClassifications, nameRuleMatches, nameRuleNonmatches,
      nameClassificationUnknown: selectedSecrets - knownNameClassifications,
    },
    coverage: {
      state: partial ? "partial" : "complete",
      knownFunctionFlagFraction: selectedFunctions ? knownVerificationFlags / selectedFunctions : null,
    },
    functionVerificationSharePercent: knownVerificationFlags ? pct(verificationEnabled, knownVerificationFlags) : null,
  };
}

export const JwtConfigurationInventoryFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = JwtConfigurationInventoryInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis,
    postgrest: f.postgrest, functions: f.functions, secrets: f.secrets,
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted observations and their exact counts, coverage and function-flag share" });
  }
});

export function assessJwtConfigurationInventory(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = JwtConfigurationInventoryInput.parse(raw);
  const findings = JwtConfigurationInventoryFindings.parse(derive(s));
  if (findings.functionVerificationSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.coverage.knownFunctionFlagFraction!;
  const partial = findings.coverage.state === "partial";
  const postgrestComplete = s.postgrest.state === "complete" && s.postgrest.legacySecretConfigured !== null
    && s.postgrest.signingKeyReference !== "unknown";
  const functionsComplete = s.functions.state === "complete" && findings.counts.verificationUnknown === 0;
  const secretsComplete = s.secrets.state === "complete" && findings.counts.nameClassificationUnknown === 0;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized JWT configuration observations" },
    decision: {
      verdict: partial ? "partial_jwt_configuration_inventory" : "observed_jwt_configuration_inventory",
      headline: findings.counts.verificationEnabled + " / " + findings.counts.knownVerificationFlags + " supplied functions with known flags report JWT verification enabled.",
      score: findings.functionVerificationSharePercent,
      score_semantics: "Enabled verification flags / supplied functions with known verification flags (%). Function configuration inventory only; not rotation impact, exposure, safety, dependency or authentication success.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "Score and confidence concern function flags only. Confidence is known function flags / selected functions; it is not calibrated certainty or completeness of PostgREST, secrets or the project.",
        "PostgREST presence flags and caller-applied secret name-rule classifications remain separate evidence. A matching name does not establish key use; an absent reference does not establish the verification mechanism.",
        "A false verifyJwt flag is the observed configuration value only. It does not prove a function is unauthenticated, unaffected by rotation or safe to change.",
      ],
    },
    sources: [
      { source: "supplied_postgrest_configuration_flags", status: postgrestComplete ? "ok" : "degraded", records: s.postgrest.state === "unavailable" ? 0 : 1 },
      { source: "supplied_function_verification_flags", status: functionsComplete ? "ok" : "degraded", records: s.functions.records.length },
      { source: "supplied_secret_name_rule_classifications", status: secretsComplete ? "ok" : "degraded", records: s.secrets.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_jwt_configuration_inventory", code: "partial_data",
      reason: "Incomplete source selections or unknown configuration/name-rule observations remain visible.",
      impact: "The function share includes only supplied known flags. Other evidence families have independent unknowns; no omitted observations, key dependencies or rotation effects are inferred.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Configuration and name-rule observations only. No affected resources, JWT verification behavior, signing-key dependency, authentication outcome, rotation readiness or blast radius is established.",
    skillPath: "packages/supabase/src/tools/tl_jwt_rotation_scope/MIGRATION.md",
    rules: [
      "Supply at most 24 selected function flags and 24 selected secret-name classifications. Complete means caller-declared completeness of the selected collection, not verified project-wide coverage.",
      "PostgREST legacy-secret configured and signing-key-reference presence are independent observations; both can be present or absent without a consistency or security verdict.",
      "Null function/classification flags and unknown reference presence remain unknown. An unavailable source must contain no known observations. No function denominator produces unscored evidence, retaining the other two families.",
      "Do not supply secret values, partial secret suffixes, JWTs, key material, raw names, real project identifiers or credentials. Alias syntax alone cannot verify anonymization or provenance.",
      "No provider request, file access, account discovery, persistence, configuration change, rotation, revocation or redeployment is performed.",
    ],
    findings,
  }, now);
}
