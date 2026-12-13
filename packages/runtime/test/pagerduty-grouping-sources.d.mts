export const PAGERDUTY_MOCK_TOKEN: string;
export const PAGERDUTY_MOCK_SCOPE: { id: string; name: string };
export const PAGERDUTY_GROUPING_SOURCES: readonly {
  scenario: string;
  reads: readonly {
    path: string;
    query: Readonly<Record<string, string>>;
    body: unknown;
    status?: number;
  }[];
}[];
