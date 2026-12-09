import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("defaults to fixture mode on localhost:3000", () => {
    const config = loadConfig({ OPENAI_MODEL: "fake-model", OPENAI_API_KEY: "k" });
    expect(config).toMatchObject({ mode: "fixture", port: 3000, host: "127.0.0.1" });
    expect(config.model).toEqual({
      model: "fake-model",
      apiKey: "k",
      baseURL: undefined,
      temperature: undefined,
    });
  });

  it("reads the model name, base URL and temperature from the environment", () => {
    const config = loadConfig({
      OPENAI_MODEL: "some-model",
      OPENAI_API_KEY: "k",
      OPENAI_BASE_URL: "http://127.0.0.1:4010/v1",
      OPENAI_TEMPERATURE: "0.2",
      PORT: "8080",
    });
    expect(config.model).toEqual({
      model: "some-model",
      apiKey: "k",
      baseURL: "http://127.0.0.1:4010/v1",
      temperature: 0.2,
    });
    expect(config.port).toBe(8080);
  });

  it("treats blank values as unset", () => {
    const config = loadConfig({ OPENAI_MODEL: "m", OPENAI_API_KEY: "k", OPENAI_BASE_URL: "", PORT: "" });
    expect(config.model.baseURL).toBeUndefined();
    expect(config.port).toBe(3000);
  });

  it("names every missing value at once", () => {
    try {
      loadConfig({ ICEBREAKER_MODE: "live" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).problems).toEqual([
        "OPENAI_MODEL is required (a chat model name).",
        "OPENAI_API_KEY is required. For the local fake model any value works, or run `npm run demo`.",
        "TAVILY_API_KEY is required in live mode.",
        "REVERSECONTACT_API_KEY is required in live mode.",
      ]);
    }
  });

  it("does not need X credentials in live mode", () => {
    const config = loadConfig({
      ICEBREAKER_MODE: "live",
      OPENAI_MODEL: "m",
      OPENAI_API_KEY: "k",
      TAVILY_API_KEY: "t",
      REVERSECONTACT_API_KEY: "r",
    });
    expect(config.xBearerToken).toBeUndefined();
  });

  it("rejects an unknown mode and a bad base URL", () => {
    expect(() => loadConfig({ ICEBREAKER_MODE: "mock", OPENAI_MODEL: "m", OPENAI_API_KEY: "k" })).toThrow(
      ConfigError
    );
    expect(() => loadConfig({ OPENAI_MODEL: "m", OPENAI_API_KEY: "k", OPENAI_BASE_URL: "nope" })).toThrow(
      /OPENAI_BASE_URL/
    );
  });
});
