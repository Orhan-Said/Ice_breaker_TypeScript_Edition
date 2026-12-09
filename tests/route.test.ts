// End to end over HTTP: Express app -> LangChain agents and structured output
// -> a local OpenAI-compatible fake model, with fixture providers. No network.
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { startFakeModel, type ChatRequest, type FakeModel, type FakeModelOptions } from "../src/dev/fakeModel.js";
import { createServices } from "../src/services.js";

const running: FakeModel[] = [];

afterEach(async () => {
  await Promise.all(running.splice(0).map((m) => m.close()));
});

async function setup(options: FakeModelOptions = {}, baseURL?: string) {
  const requests: ChatRequest[] = [];
  const fake = await startFakeModel({ ...options, onRequest: (body) => requests.push(body) });
  running.push(fake);
  const config = loadConfig({
    OPENAI_MODEL: "fake-model",
    OPENAI_API_KEY: "test-key",
    OPENAI_BASE_URL: baseURL ?? fake.baseURL,
  });
  const errors: unknown[] = [];
  const { iceBreakWith } = createServices(config);
  const app = createApp({
    mode: config.mode,
    iceBreakWith,
    modelName: "fake-model",
    log: (message, error) => errors.push([message, error]),
  });
  return { app, requests, errors };
}

describe("GET /", () => {
  it("serves the page from public/, which has all three result sections", async () => {
    const { app } = await setup();
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/html/);
    for (const id of ['id="summary"', 'id="facts"', 'id="ice-breakers"']) expect(res.text).toContain(id);
  });

  it("serves the render module and reports fixture mode", async () => {
    const { app } = await setup();
    expect((await request(app).get("/render.js")).status).toBe(200);
    const info = await request(app).get("/api/info");
    expect(info.body).toEqual({ mode: "fixture", model: "fake-model", fixtureNames: ["Ada Sample", "Theo Fixture"] });
  });
});

describe("POST /process", () => {
  it("returns a summary, facts and ice breakers for a fixture person", async () => {
    const { app, requests } = await setup();
    const res = await request(app).post("/process").send({ name: "Ada Sample" });

    expect(res.status).toBe(200);
    expect(res.body.mode).toBe("fixture");
    expect(res.body.person).toMatchObject({
      name: "Ada Sample",
      profileUrl: "https://www.linkedin.com/in/ada-sample-fictional",
      fictional: true,
    });
    expect(res.body.summary).toBe(
      "Ada Sample is a data engineer who builds pipelines for river-level sensors, based in Rotterdam, Netherlands. Ada works as Senior Data Engineer at Example Waterworks."
    );
    expect(res.body.facts).toHaveLength(3);
    expect(res.body.iceBreakers).toEqual([
      'Hi Ada, I saw your post: "Our flood alert pipeline now runs on 40 sensors. The hard..." How did that turn out?',
      'Hi Ada, your post about "Weekend project: a sourdough starter log in a s..." made me smile. Any tips?',
      "Hi Ada, what are you working on at Example Waterworks these days?",
    ]);
    expect(res.body.sources).toEqual({
      profiles: "fixture-profiles",
      posts: "fixture-posts",
      xUsername: "ada_sample_fx",
      postCount: 3,
    });
    expect(res.body.warnings).toEqual([]);

    // Two lookups of two model calls each (tool call, then answer), then one structured call.
    expect(requests).toHaveLength(5);
    const toolNames = requests
      .filter((r) => r.tools)
      .map((r) => (r.tools ?? []).map((t) => t.function.name).join());
    expect(new Set(toolNames)).toEqual(new Set(["search_linkedin_profiles", "search_x_profiles"]));
    const structured = requests.filter((r) => r.response_format);
    expect(structured).toHaveLength(1);
    const format = structured[0].response_format as unknown as {
      type: string;
      json_schema: { name: string; schema: { required: string[] } };
    };
    expect(format.type).toBe("json_schema");
    expect(format.json_schema.name).toBe("ice_breaker");
    expect(format.json_schema.schema.required).toEqual(["summary", "facts", "iceBreakers"]);
  });

  it("accepts a URL-encoded form post", async () => {
    const { app } = await setup();
    const res = await request(app).post("/process").type("form").send("name=Theo%20Fixture");
    expect(res.status).toBe(200);
    expect(res.body.person.name).toBe("Theo Fixture");
  });

  it("returns 404 for a name with no profile", async () => {
    const { app } = await setup();
    const res = await request(app).post("/process").send({ name: "Nobody Known" });
    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({ code: "not_found", message: 'No LinkedIn profile found for "Nobody Known".' });
  });

  it("returns 400 for a missing or unsafe name without calling the model", async () => {
    const { app, requests } = await setup();
    expect((await request(app).post("/process").send({})).body.error.code).toBe("invalid_name");
    const res = await request(app).post("/process").send({ name: "<img src=x>" });
    expect(res.status).toBe(400);
    expect(requests).toHaveLength(0);
  });

  it("returns 502 when the model answers with text that is not JSON", async () => {
    const { app, errors } = await setup({ summaryOverride: () => "Sure! Ada is great." });
    const res = await request(app).post("/process").send({ name: "Ada Sample" });
    expect(res.status).toBe(502);
    expect(res.body.error).toEqual({ code: "model_output_invalid", message: "Model output is not valid JSON" });
    expect(errors).toHaveLength(1);
  });

  it("returns 502 when the model JSON misses the ice breakers", async () => {
    const { app } = await setup({
      summaryOverride: () => JSON.stringify({ summary: "Ada.", facts: ["a", "b"] }),
    });
    const res = await request(app).post("/process").send({ name: "Ada Sample" });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("model_output_invalid");
    expect(res.body.error.message).toMatch(/iceBreakers/);
  });

  it("returns 502 when the model server cannot be reached", async () => {
    const { app } = await setup({}, "http://127.0.0.1:9/v1");
    const res = await request(app).post("/process").send({ name: "Ada Sample" });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("provider_error");
  });
});
