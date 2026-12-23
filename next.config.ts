import type { NextConfig } from "next";

const config: NextConfig = {
  // Only the Docker image needs a self-contained server. `next start` does not support one.
  ...(process.env.BUILD_STANDALONE ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  agentRules: false,
};

export default config;
