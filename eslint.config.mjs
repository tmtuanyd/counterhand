import next from "eslint-config-next";
import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", ".postgres/**", "node_modules/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
  ...next,
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["src/domain/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [{ group: ["@/server/*", "@/channels/*", "@/agent/*", "react", "next/*", "drizzle-orm"], message: "Domain rules stay free of frameworks, storage and Meta's formats." }] }] },
  },
  {
    // The browser may share types with the server, never code.
    files: ["src/ui/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: ["@/server/*"], allowTypeImports: true, message: "Import types only." }] }] },
  },
];

export default config;
