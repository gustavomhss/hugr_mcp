// Explicit offline inputs. Only the reviewed snapshot implementations are registered.
// No credential or provider imports; the original live handlers are not used.
import { assessPriceSnapshot, PriceSnapshotInput, PriceSnapshotFindings, PRICE_SNAPSHOT_TOOL } from "@hugr/stripe/price-migration-snapshot";
import { assessBalanceSnapshot, BalanceSnapshotInput, BalanceSnapshotFindings, BALANCE_SNAPSHOT_TOOL } from "@hugr/stripe/balance-reconciliation-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createStripeSnapshotCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"stripe/price_migration_verifier",name:PRICE_SNAPSHOT_TOOL,
      description:"Offline: check explicitly supplied subscription-item price migration and eligible invoice line subtotals. No Stripe calls or mutation.",
      input:PriceSnapshotInput,findings:PriceSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const result=assessPriceSnapshot(input,now);
        if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
        return result.envelope;
      },
    }),
    defineLocalTool({
      id:"stripe/balance_fund_flow_reconciliation",name:BALANCE_SNAPSHOT_TOOL,
      description:"Offline: reconcile supplied opening and closing balances against unique signed net ledger postings per currency. No Stripe calls or mutation.",
      input:BalanceSnapshotInput,findings:BalanceSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const result=assessBalanceSnapshot(input,now);
        if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
        return result.envelope;
      },
    }),
  ] as const;
}
