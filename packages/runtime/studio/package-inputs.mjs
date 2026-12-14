// Build inputs only. Neither private host configurations nor raw examples
// are copied to the package. Only rendered UI and synthetic projections are shipped.
export const browserInputs = [
  "app.mjs",
  "agent-queries.mjs",
  "questions.mjs",
  "composer.mjs",
  "../providers/composition/expanded.mjs",
  "../providers/composition/semantic.mjs",
  "../providers/composition/deep.mjs",
  "../providers/composition/catalog.mjs",
  "discovery-ui.mjs",
  "checkout.mjs",
  "diagram.mjs",
  "live.mjs",
  "model.mjs",
  "selection.mjs",
  "../providers/coincidence.mjs",
  "../providers/recipe-policy.mjs",
  "../providers/candidates/01-data/composer.mjs",
  "../providers/candidates/01-data/json.mjs",
];
export const sampleFiles = [
  "checkout.host.json",
  "orders.host.json",
  "shop.host.json",
  "cloud.host.json",
  "stripe.json",
  "abacatepay.json",
  "focus-aws.json",
  "focus-azure.json",
  "checkout/deploy-github.json",
  "checkout/deploy-vercel.json",
  "checkout/latency-cloudwatch.json",
  "checkout/latency-sentry.json",
  "checkout/revenue-abacatepay.json",
  "checkout/revenue-stripe.json",
  "checkout/failures-mercadopago.json",
  "checkout/failures-stripe.json",
  "../../providers/candidates/01-data/cohorts.csv",
  "../../providers/candidates/01-data/cohorts.json",
];
export const studioInputs = [
  ...[
    "package-inputs.mjs",
    "bundle.mjs",
    "pack.mjs",
    "reports.mjs",
    "samples.mjs",
    "shell.html",
    "live.css",
    "studio.css",
    ...browserInputs.filter((name) => !name.startsWith("../")),
  ].map((name) => "packages/runtime/studio/" + name),
  ...sampleFiles.map(
    (name) =>
      "packages/runtime/" +
      (name.startsWith("../../") ? name.slice(6) : "examples/recipes/" + name),
  ),
];
