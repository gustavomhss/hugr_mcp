export interface UnscoredCase {
  name:string;
  args:Record<string,unknown>;
  expectedFindings:Record<string,unknown>;
}
export const unscoredCases:readonly UnscoredCase[];
export const unscoredDistinctionCases:readonly UnscoredCase[];
