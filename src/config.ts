import { existsSync } from "node:fs";
import { z } from "zod";

export type Mode = "fixture" | "live";

export interface ModelConfig {
  model: string;
  apiKey: string;
  /** OpenAI-compatible base URL, for example a local fake model or a proxy. */
  baseURL?: string;
  temperature?: number;
}

export interface Config {
  mode: Mode;
  port: number;
  host: string;
  model: ModelConfig;
  tavilyApiKey?: string;
  reverseContactApiKey?: string;
  xBearerToken?: string;
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n- ${problems.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalString = z.preprocess(blankToUndefined, z.string().optional());

const EnvSchema = z.object({
  ICEBREAKER_MODE: z.preprocess(
    blankToUndefined,
    z.enum(["fixture", "live"]).default("fixture")
  ),
  PORT: z.preprocess(blankToUndefined, z.coerce.number().int().min(0).max(65535).default(3000)),
  HOST: z.preprocess(blankToUndefined, z.string().default("127.0.0.1")),
  OPENAI_MODEL: optionalString,
  OPENAI_API_KEY: optionalString,
  OPENAI_BASE_URL: z.preprocess(blankToUndefined, z.url().optional()),
  OPENAI_TEMPERATURE: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(2).optional()),
  TAVILY_API_KEY: optionalString,
  REVERSECONTACT_API_KEY: optionalString,
  X_BEARER_TOKEN: optionalString,
});

/**
 * Reads and checks the configuration. Fixture mode needs only a model;
 * live mode also needs the Tavily and Reverse Contact keys. The X token is
 * optional in both modes: without it, live mode skips recent posts.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    );
  }
  const e = parsed.data;
  const problems: string[] = [];
  if (!e.OPENAI_MODEL) problems.push("OPENAI_MODEL is required (a chat model name).");
  if (!e.OPENAI_API_KEY) {
    problems.push(
      "OPENAI_API_KEY is required. For the local fake model any value works, or run `npm run demo`."
    );
  }
  if (e.ICEBREAKER_MODE === "live") {
    if (!e.TAVILY_API_KEY) problems.push("TAVILY_API_KEY is required in live mode.");
    if (!e.REVERSECONTACT_API_KEY) {
      problems.push("REVERSECONTACT_API_KEY is required in live mode.");
    }
  }
  if (problems.length > 0) throw new ConfigError(problems);

  return {
    mode: e.ICEBREAKER_MODE,
    port: e.PORT,
    host: e.HOST,
    model: {
      model: e.OPENAI_MODEL as string,
      apiKey: e.OPENAI_API_KEY as string,
      baseURL: e.OPENAI_BASE_URL,
      temperature: e.OPENAI_TEMPERATURE,
    },
    tavilyApiKey: e.TAVILY_API_KEY,
    reverseContactApiKey: e.REVERSECONTACT_API_KEY,
    xBearerToken: e.X_BEARER_TOKEN,
  };
}

/** Loads `.env` from the working directory when it exists. Existing variables win. */
export function loadEnvFile(path = ".env"): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
