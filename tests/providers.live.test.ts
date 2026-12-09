// Live providers against stubbed fetch and a stub X client. No network, no keys.
import { describe, expect, it } from "vitest";
import { ProviderError } from "../src/errors.js";
import { createReverseContactProfiles } from "../src/providers/reverseContact.js";
import { createTavilySearch } from "../src/providers/tavily.js";
import { createXPosts, type XReadClient } from "../src/providers/x.js";

interface Captured {
  url: string;
  init: RequestInit;
}

function stubFetch(status: number, body: unknown, captured: Captured[] = []): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(input), init: init ?? {} });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

describe("Tavily search", () => {
  it("posts the query with a bearer key and returns the parsed results", async () => {
    const captured: Captured[] = [];
    const search = createTavilySearch({
      apiKey: "tvly-test",
      fetch: stubFetch(
        200,
        { query: "q", results: [{ title: "Jane", url: "https://www.linkedin.com/in/jane", content: "c", score: 0.9 }] },
        captured
      ),
    });
    const results = await search.search("Jane Doe", { includeDomains: ["linkedin.com"], maxResults: 3 });

    expect(results).toEqual([{ title: "Jane", url: "https://www.linkedin.com/in/jane", content: "c" }]);
    expect(captured[0].url).toBe("https://api.tavily.com/search");
    expect(captured[0].init.method).toBe("POST");
    expect((captured[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tvly-test");
    expect(JSON.parse(String(captured[0].init.body))).toEqual({
      query: "Jane Doe",
      max_results: 3,
      search_depth: "basic",
      include_domains: ["linkedin.com"],
    });
  });

  it("turns an HTTP error into a ProviderError with the status", async () => {
    const search = createTavilySearch({ apiKey: "bad", fetch: stubFetch(401, { detail: "unauthorized" }) });
    await expect(search.search("x")).rejects.toMatchObject({ name: "ProviderError", upstreamStatus: 401 });
  });
});

describe("Reverse Contact profiles", () => {
  const person = {
    success: true,
    data: {
      linkedinUrl: "https://www.linkedin.com/in/jane",
      firstName: "Jane",
      lastName: "Doe",
      headline: "Engineer",
      summary: "Builds things",
      photoUrl: "https://media.example/jane.jpg",
      location: { city: "Lisbon", rawLocation: "Lisbon, Portugal" },
      experience: [
        { title: "CTO", companyName: "Acme", startEndDate: { start: { month: 1, year: 2020 }, end: null } },
        { title: "Engineer", companyName: "Initech", startEndDate: { start: { year: 2015 }, end: { year: 2019 } } },
      ],
      education: [{ schoolName: "Example U", degreeName: "BSc", fieldOfStudy: "CS" }],
      skills: ["Go", "Rust"],
    },
    error: null,
  };

  it("posts the profile URL with a bearer key and normalises the person", async () => {
    const captured: Captured[] = [];
    const profiles = createReverseContactProfiles({ apiKey: "rc_test", fetch: stubFetch(200, person, captured) });
    const profile = await profiles.getProfile("https://www.linkedin.com/in/jane");

    expect(captured[0].url).toBe("https://api.reversecontact.com/v2/fetch/persons");
    expect((captured[0].init.headers as Record<string, string>).Authorization).toBe("Bearer rc_test");
    expect(JSON.parse(String(captured[0].init.body))).toEqual({ url: "https://www.linkedin.com/in/jane" });
    expect(profile).toEqual({
      fullName: "Jane Doe",
      profileUrl: "https://www.linkedin.com/in/jane",
      headline: "Engineer",
      summary: "Builds things",
      location: "Lisbon, Portugal",
      pictureUrl: "https://media.example/jane.jpg",
      experience: [
        { title: "CTO", company: "Acme", period: "2020 to now" },
        { title: "Engineer", company: "Initech", period: "2015 to 2019" },
      ],
      education: [{ school: "Example U", degree: "BSc", field: "CS" }],
      skills: ["Go", "Rust"],
    });
  });

  it("accepts skills as a comma-separated string, as the docs' type table says", async () => {
    const profiles = createReverseContactProfiles({
      apiKey: "k",
      fetch: stubFetch(200, { success: true, data: { ...person.data, skills: "Go, Rust" } }),
    });
    expect((await profiles.getProfile("https://www.linkedin.com/in/jane"))?.skills).toEqual(["Go", "Rust"]);
  });

  it("returns null on 404 (not found, no credit charged)", async () => {
    const profiles = createReverseContactProfiles({ apiKey: "k", fetch: stubFetch(404, { success: false }) });
    expect(await profiles.getProfile("https://www.linkedin.com/in/nobody")).toBeNull();
  });

  it("throws a ProviderError on 401", async () => {
    const profiles = createReverseContactProfiles({
      apiKey: "bad",
      fetch: stubFetch(401, { success: false, error: { code: "API_KEY_INVALID" } }),
    });
    await expect(profiles.getProfile("https://www.linkedin.com/in/jane")).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("X posts", () => {
  function stubClient(calls: unknown[]): XReadClient {
    return {
      async userByUsername(username) {
        calls.push(["userByUsername", username]);
        return username === "ghost" ? {} : { data: { id: "42" } };
      },
      async userTimeline(userId, options) {
        calls.push(["userTimeline", userId, options]);
        return {
          tweets: [
            { id: "1", text: "first" },
            { id: "2", text: "second" },
            { id: "3", text: "third" },
          ],
        };
      },
    };
  }

  it("looks up the user, then reads original posts only", async () => {
    const calls: unknown[] = [];
    const posts = createXPosts({ client: stubClient(calls) });
    const result = await posts.getRecentPosts("jane_doe", 2);

    expect(result).toEqual([
      { text: "first", url: "https://x.com/jane_doe/status/1" },
      { text: "second", url: "https://x.com/jane_doe/status/2" },
    ]);
    // The API's minimum page size is 5, so 2 is asked for as 5 and trimmed.
    expect(calls).toEqual([
      ["userByUsername", "jane_doe"],
      ["userTimeline", "42", { exclude: ["replies", "retweets"], max_results: 5 }],
    ]);
  });

  it("returns no posts for an unknown user", async () => {
    const posts = createXPosts({ client: stubClient([]) });
    expect(await posts.getRecentPosts("ghost", 5)).toEqual([]);
  });

  it("does not call the API for a string that cannot be a username", async () => {
    const calls: unknown[] = [];
    const posts = createXPosts({ client: stubClient(calls) });
    expect(await posts.getRecentPosts("not a/username", 5)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("builds no client and does not throw at import time without a token", async () => {
    const posts = createXPosts({});
    await expect(posts.getRecentPosts("jane", 5)).rejects.toThrow("no bearer token configured");
  });
});
