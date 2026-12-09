import type { Config } from "../config.js";
import type { Providers } from "../types.js";
import { createFixturePosts, createFixtureProfiles, createFixtureSearch } from "./fixture.js";
import { createReverseContactProfiles } from "./reverseContact.js";
import { createTavilySearch } from "./tavily.js";
import { createXPosts } from "./x.js";

/** Picks providers by mode. `loadConfig` has already checked the live keys. */
export function createProviders(config: Config): Providers {
  if (config.mode === "fixture") {
    return {
      search: createFixtureSearch(),
      profiles: createFixtureProfiles(),
      posts: createFixturePosts(),
    };
  }
  return {
    search: createTavilySearch({ apiKey: config.tavilyApiKey as string }),
    profiles: createReverseContactProfiles({ apiKey: config.reverseContactApiKey as string }),
    posts: config.xBearerToken ? createXPosts({ bearerToken: config.xBearerToken }) : null,
  };
}
