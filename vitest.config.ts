import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 15_000,
    // Tests must never pick up real keys from the developer's shell.
    env: {
      OPENAI_API_KEY: "",
      OPENAI_BASE_URL: "",
      TAVILY_API_KEY: "",
      REVERSECONTACT_API_KEY: "",
      X_BEARER_TOKEN: "",
    },
  },
});
