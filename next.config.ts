import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // docs/category-rules.md is read at run time by the AI prompt (src/lib/ai/prompt.ts);
  // include it in the deployed server code of every API route.
  outputFileTracingIncludes: {
    "/api/**": ["./docs/category-rules.md"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
