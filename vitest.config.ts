import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)), "server-only": fileURLToPath(new URL("./src/server/server-only.ts", import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"] } },
      { resolve: { alias }, test: { name: "database", include: ["src/**/*.db.test.ts"], fileParallelism: false, testTimeout: 20_000, env: { SECRETS_KEY: Buffer.alloc(32, "test").toString("base64") } } },
    ],
  },
});
