// Fixture-mode benchmark with the local fake model. Run with `npm run bench`.
// It measures this app's own overhead (Express, LangChain agents, structured
// output parsing, HTTP to the fake model). It says nothing about live latency,
// which is dominated by the real model and the paid APIs.
import { spawn } from "node:child_process";
import os from "node:os";
import { performance } from "node:perf_hooks";
import { startFakeModel } from "../dist/dev/fakeModel.js";

const COLD_RUNS = Number(process.env.BENCH_COLD_RUNS ?? 5);
const REQUESTS = Number(process.env.BENCH_REQUESTS ?? 20);
const NAMES = ["Ada Sample", "Theo Fixture"];

const fake = await startFakeModel();

function startServer(port) {
  const env = {
    PATH: process.env.PATH,
    ICEBREAKER_MODE: "fixture",
    HOST: "127.0.0.1",
    PORT: String(port),
    OPENAI_MODEL: "fake-model",
    OPENAI_API_KEY: "not-a-real-key",
    OPENAI_BASE_URL: fake.baseURL,
  };
  const child = spawn(process.execPath, ["dist/server.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  return child;
}

async function waitForReady(base, timeoutMs = 15_000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/info`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("server did not start in time");
}

async function processOnce(base, name) {
  const t0 = performance.now();
  const res = await fetch(`${base}/process`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const body = await res.json();
  const ms = performance.now() - t0;
  // Check that the work happened: a 200 with a full, schema-valid result for this person.
  if (res.status !== 200 || body.person?.name !== name || !(body.iceBreakers?.length >= 2)) {
    throw new Error(`bad response for ${name}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
  }
  return ms;
}

function stop(child) {
  return new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
const round = (n) => Math.round(n * 10) / 10;
const median = (sorted) =>
  sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;

const basePort = 3300 + Math.floor(Math.random() * 500);

// Cold start: spawn `node dist/server.js` until GET /api/info answers, then the first /process.
const cold = [];
for (let i = 0; i < COLD_RUNS; i++) {
  const port = basePort + i;
  const base = `http://127.0.0.1:${port}`;
  const t0 = performance.now();
  const child = startServer(port);
  await waitForReady(base);
  const readyMs = performance.now() - t0;
  const firstMs = await processOnce(base, NAMES[0]);
  cold.push({ readyMs, firstMs });
  await stop(child);
}

// Warm: one server, 20 sequential requests after one warm-up request.
const port = basePort + COLD_RUNS;
const base = `http://127.0.0.1:${port}`;
const child = startServer(port);
await waitForReady(base);
await processOnce(base, NAMES[1]);
const before = fake.requestCount();
const latencies = [];
for (let i = 0; i < REQUESTS; i++) latencies.push(await processOnce(base, NAMES[i % NAMES.length]));
const modelCalls = fake.requestCount() - before;
await stop(child);
await fake.close();

const sorted = [...latencies].sort((a, b) => a - b);
const readySorted = cold.map((c) => c.readyMs).sort((a, b) => a - b);
const firstSorted = cold.map((c) => c.firstMs).sort((a, b) => a - b);

console.log(
  JSON.stringify(
    {
      label: "fixture mode, local fake model (not a real LLM), loopback HTTP",
      date: new Date().toISOString(),
      node: process.version,
      cpu: os.cpus()[0]?.model,
      platform: `${os.platform()} ${os.release()}`,
      coldStart: {
        runs: COLD_RUNS,
        spawnToReadyMs: { median: round(median(readySorted)), min: round(readySorted[0]), max: round(readySorted.at(-1)) },
        firstProcessMs: { median: round(median(firstSorted)), min: round(firstSorted[0]), max: round(firstSorted.at(-1)) },
      },
      process: {
        requests: REQUESTS,
        sequential: true,
        warmup: 1,
        medianMs: round(median(sorted)),
        p95Ms: round(percentile(sorted, 95)),
        minMs: round(sorted[0]),
        maxMs: round(sorted.at(-1)),
        fakeModelCallsPerRequest: modelCalls / REQUESTS,
      },
    },
    null,
    2
  )
);
