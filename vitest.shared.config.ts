import { defineConfig } from "vitest/config";
export default defineConfig({ test: { environment: "node", include: ["packages/shared/test/**/*.test.ts"], testTimeout: 30000 } });
