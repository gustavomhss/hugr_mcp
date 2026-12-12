export interface ScoredSnapshotCase {
  name: string;
  args: Record<string, unknown>;
  expected: {
    decision: { score: number; [key: string]: unknown };
    findings: Record<string, unknown>;
  };
}
export interface UnscoredSnapshotCase {
  name: string;
  args: Record<string, unknown>;
  expectedFindings: Record<string, unknown>;
}
export const scoredCases: readonly ScoredSnapshotCase[];
export const unscoredCases: readonly UnscoredSnapshotCase[];
export const legacyNames: readonly string[];
