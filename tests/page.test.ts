// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { init, renderInfo, renderResult, safeImageUrl } from "../public/render.js";

const html = readFileSync(join(process.cwd(), "public", "index.html"), "utf8");

function loadPage() {
  // Body only: the inline module script is replaced by calling init() ourselves.
  document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)![1].replace(/<script[\s\S]*?<\/script>/, "");
}

const response = {
  mode: "fixture" as const,
  person: {
    name: "Ada Sample",
    headline: "Data engineer",
    pictureUrl: "data:image/svg+xml;utf8,x",
    profileUrl: "https://www.linkedin.com/in/ada-sample-fictional",
    fictional: true,
  },
  summary: "Ada is a data engineer.",
  facts: ["Studied hydrology.", "Runs a sourdough log."],
  iceBreakers: ["How is the pipeline?", "What got you into time series?", "Any meetup tips?"],
  sources: { profiles: "fixture-profiles", posts: "fixture-posts", xUsername: "ada_sample_fx", postCount: 3 },
  warnings: [],
};

const texts = (selector: string) => [...document.querySelectorAll(selector)].map((el) => el.textContent);
const byId = (id: string) => document.getElementById(id)!;

beforeEach(loadPage);

describe("renderResult", () => {
  it("renders the summary, the facts and the ice breakers", () => {
    renderResult(document, response);
    expect(byId("result").hidden).toBe(false);
    expect(byId("summary").textContent).toBe("Ada is a data engineer.");
    expect(texts("#facts li")).toEqual(["Studied hydrology.", "Runs a sourdough log."]);
    expect(texts("#ice-breakers ol li")).toEqual([
      "How is the pipeline?",
      "What got you into time series?",
      "Any meetup tips?",
    ]);
    expect(byId("person-name").textContent).toBe("Ada Sample");
    expect(byId("person-label").textContent).toBe("Fictional person (fixture data)");
    expect(byId("sources").textContent).toBe(
      "Sources: profile from fixture-profiles, 3 recent posts from @ada_sample_fx (fixture-posts)."
    );
  });

  it("treats model text as text, not HTML", () => {
    renderResult(document, { ...response, summary: '<img src=x onerror="alert(1)">' });
    expect(byId("summary").querySelector("img")).toBeNull();
    expect(byId("summary").textContent).toBe('<img src=x onerror="alert(1)">');
  });

  it("drops a picture URL that is not http(s) or inline image data", () => {
    expect(safeImageUrl("javascript:alert(1)")).toBe("");
    expect(safeImageUrl("https://media.example/a.jpg")).toBe("https://media.example/a.jpg");
    renderResult(document, { ...response, person: { ...response.person, pictureUrl: "javascript:alert(1)" } });
    expect(byId("profile-pic").hidden).toBe(true);
  });

  it("shows warnings when there are any", () => {
    renderResult(document, { ...response, warnings: ["Could not fetch recent posts."] });
    expect(byId("warnings").hidden).toBe(false);
    expect(byId("warnings").textContent).toBe("Could not fetch recent posts.");
  });
});

describe("renderInfo", () => {
  it("labels fixture mode on the page", () => {
    renderInfo(document, { mode: "fixture", model: "fake-model", fixtureNames: ["Ada Sample", "Theo Fixture"] });
    expect(byId("mode-banner").hidden).toBe(false);
    expect(byId("mode-banner").textContent).toBe(
      "Fixture mode: fictional people and sample data, no live lookups. Model: fake-model. Try Ada Sample or Theo Fixture."
    );
  });

  it("shows no banner in live mode", () => {
    renderInfo(document, { mode: "live", model: "m", fixtureNames: [] });
    expect(byId("mode-banner").hidden).toBe(true);
  });
});

describe("form submit", () => {
  function fakeFetch(processStatus: number, processBody: unknown) {
    const calls: { url: string; body?: string }[] = [];
    const impl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body as string | undefined });
      const body =
        url === "/api/info" ? { mode: "fixture", model: "fake-model", fixtureNames: ["Ada Sample"] } : processBody;
      const status = url === "/api/info" ? 200 : processStatus;
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    return { impl, calls };
  }

  async function submit(name: string) {
    (document.getElementById("name") as HTMLInputElement).value = name;
    const form = document.getElementById("name-form") as HTMLFormElement;
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  it("posts the name as JSON and renders the answer", async () => {
    const { impl, calls } = fakeFetch(200, response);
    init(document, impl);
    await submit("Ada Sample");
    expect(calls.map((c) => c.url)).toEqual(["/api/info", "/process"]);
    expect(JSON.parse(calls[1].body!)).toEqual({ name: "Ada Sample" });
    expect(texts("#ice-breakers li")).toHaveLength(3);
    expect(byId("spinner").hidden).toBe(true);
    expect((byId("magic-button") as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the server's error message and stops the spinner on failure", async () => {
    const { impl } = fakeFetch(404, { error: { code: "not_found", message: 'No LinkedIn profile found for "Zed".' } });
    init(document, impl);
    await submit("Zed");
    expect(byId("error").hidden).toBe(false);
    expect(byId("error").textContent).toBe('No LinkedIn profile found for "Zed".');
    expect(byId("result").hidden).toBe(true);
    expect(byId("spinner").hidden).toBe(true);
  });
});
