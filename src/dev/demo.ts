import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { createServices } from "../services.js";
import { startFakeModel } from "./fakeModel.js";

/**
 * No-keys demo: fixture data (fictional people) and the local fake model.
 * Nothing leaves the machine. Start with `npm run demo`.
 */
const fake = await startFakeModel({
  port: Number(process.env.FAKE_MODEL_PORT ?? 4010),
  delayMs: Number(process.env.FAKE_MODEL_DELAY_MS ?? 0),
});

const config = loadConfig({
  ICEBREAKER_MODE: "fixture",
  PORT: process.env.PORT ?? "3000",
  HOST: process.env.HOST ?? "127.0.0.1",
  OPENAI_MODEL: "fake-model",
  OPENAI_API_KEY: "not-a-real-key",
  OPENAI_BASE_URL: fake.baseURL,
});

const { iceBreakWith } = createServices(config);
const app = createApp({ mode: config.mode, iceBreakWith, modelName: config.model.model });
const server = app.listen(config.port, config.host, () => {
  console.log(`Fake model (not a real LLM) at ${fake.baseURL}`);
  console.log(`Ice Breaker demo at http://${config.host}:${config.port} (fixture mode, fictional people)`);
  console.log('Try "Ada Sample" or "Theo Fixture".');
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close();
    void fake.close().then(() => process.exit(0));
  });
}
