import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const shared: NextConfig = {
  agentRules: false, // do not generate AGENTS.md
  turbopack: { root: path.resolve(import.meta.dirname) },
};

// A static export cannot use rewrites, so the API proxy exists in development only.
export default function config(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) return { ...shared, output: "export" };

  const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
  return {
    ...shared,
    compress: false, // compression would buffer the price stream
    rewrites: async () => [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
  };
}
