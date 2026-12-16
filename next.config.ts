import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Mantener AGENTS.md bajo control del proyecto durante el desarrollo.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
