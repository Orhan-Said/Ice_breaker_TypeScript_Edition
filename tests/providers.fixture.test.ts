import { describe, expect, it } from "vitest";
import { createFixturePosts, createFixtureProfiles, createFixtureSearch } from "../src/providers/fixture.js";
import { FIXTURE_NAMES } from "../src/providers/fixtureData.js";
import { createProviders } from "../src/providers/index.js";
import { loadConfig } from "../src/config.js";

describe("fixture search", () => {
  const search = createFixtureSearch();

  it("finds the LinkedIn URL of a fixture person, limited to linkedin.com", async () => {
    const results = await search.search("Ada Sample", { includeDomains: ["linkedin.com"] });
    expect(results.map((r) => r.url)).toEqual(["https://www.linkedin.com/in/ada-sample-fictional"]);
  });

  it("finds the X profile when limited to x.com", async () => {
    const results = await search.search("theo fixture", { includeDomains: ["x.com", "twitter.com"] });
    expect(results.map((r) => r.url)).toEqual(["https://x.com/theo_fixture"]);
  });

  it("returns nothing for a name that is not in the fixtures", async () => {
    expect(await search.search("Grace Hopper")).toEqual([]);
  });

  it("needs every word of the name, not just one", async () => {
    expect(await search.search("Ada Lovelace")).toEqual([]);
  });
});

describe("fixture profiles", () => {
  const profiles = createFixtureProfiles();

  it("returns the fictional profile for its URL, ignoring a trailing slash", async () => {
    const profile = await profiles.getProfile("https://www.linkedin.com/in/ada-sample-fictional/");
    expect(profile?.fullName).toBe("Ada Sample");
    expect(profile?.fictional).toBe(true);
    expect(profile?.experience[0]).toEqual({
      title: "Senior Data Engineer",
      company: "Example Waterworks",
      period: "2021 to now",
    });
  });

  it("returns null for an unknown URL", async () => {
    expect(await profiles.getProfile("https://www.linkedin.com/in/someone-else")).toBeNull();
  });

  it("returns a copy, so callers cannot change the fixture", async () => {
    const first = await profiles.getProfile("https://www.linkedin.com/in/theo-fixture-fictional");
    first!.experience.length = 0;
    const second = await profiles.getProfile("https://www.linkedin.com/in/theo-fixture-fictional");
    expect(second?.experience).toHaveLength(2);
  });
});

describe("fixture posts", () => {
  const posts = createFixturePosts();

  it("returns at most `limit` posts for a fixture handle", async () => {
    const result = await posts.getRecentPosts("ada_sample_fx", 2);
    expect(result).toHaveLength(2);
    expect(result[0].url).toBe("https://x.com/ada_sample_fx/status/1001");
  });

  it("returns an empty list for an unknown handle", async () => {
    expect(await posts.getRecentPosts("nobody", 5)).toEqual([]);
  });
});

describe("provider selection", () => {
  it("uses fixture providers by default", () => {
    const providers = createProviders(loadConfig({ OPENAI_MODEL: "m", OPENAI_API_KEY: "k" }));
    expect([providers.search.name, providers.profiles.name, providers.posts?.name]).toEqual([
      "fixture-search",
      "fixture-profiles",
      "fixture-posts",
    ]);
  });

  it("uses Tavily, Reverse Contact and X in live mode", () => {
    const providers = createProviders(
      loadConfig({
        ICEBREAKER_MODE: "live",
        OPENAI_MODEL: "m",
        OPENAI_API_KEY: "k",
        TAVILY_API_KEY: "t",
        REVERSECONTACT_API_KEY: "r",
        X_BEARER_TOKEN: "x",
      })
    );
    expect([providers.search.name, providers.profiles.name, providers.posts?.name]).toEqual([
      "tavily",
      "reversecontact",
      "x",
    ]);
  });

  it("skips posts in live mode when no X token is set", () => {
    const providers = createProviders(
      loadConfig({
        ICEBREAKER_MODE: "live",
        OPENAI_MODEL: "m",
        OPENAI_API_KEY: "k",
        TAVILY_API_KEY: "t",
        REVERSECONTACT_API_KEY: "r",
      })
    );
    expect(providers.posts).toBeNull();
  });

  it("lists the fixture names shown on the page", () => {
    expect(FIXTURE_NAMES).toEqual(["Ada Sample", "Theo Fixture"]);
  });
});
