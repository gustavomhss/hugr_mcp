import { projection } from "../../offline/collection-projection.js";
import { CertificateValidityInput, assessCertificateValidity } from "./snapshot.js";

export const { request, policy, read, review } = projection(
  "fixture:vercel/validity-intervals", CertificateValidityInput, assessCertificateValidity, "intervals only",
  ({ counts, selectionState, reviewHorizonSeconds }) =>
    `${selectionState} selection, ${counts.expired} expired, ${counts.notYetValid} future, ` +
    `${counts.withinReviewHorizon} within ${reviewHorizonSeconds}s, ` +
    `${counts.beyondReviewHorizon} beyond, ${counts.incomplete} incomplete`,
  input => `horizon-${input.reviewHorizonSeconds}`, input => input.asOf,
);
