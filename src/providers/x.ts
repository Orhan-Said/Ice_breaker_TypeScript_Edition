import { TwitterApi } from "twitter-api-v2";
import { ProviderError } from "../errors.js";
import type { Post, PostsProvider } from "../types.js";

/** The two X API v2 read calls this app makes. `TwitterApi#readOnly.v2` satisfies it. */
export interface XReadClient {
  userByUsername(username: string): Promise<{ data?: { id: string } }>;
  userTimeline(
    userId: string,
    options: { exclude: ("replies" | "retweets")[]; max_results: number }
  ): Promise<{ tweets: { id: string; text: string }[] }>;
}

export interface XPostsOptions {
  /** App-only bearer token from the X developer console. */
  bearerToken?: string;
  /** Inject a client in tests instead of a token. */
  client?: XReadClient;
}

const USERNAME = /^[A-Za-z0-9_]{1,15}$/;

/**
 * Recent original posts (no replies, no reposts) through the X API v2:
 * `GET /2/users/by/username/:username`, then `GET /2/users/:id/tweets`.
 * Reads are billed per resource on X's pay-per-use plan; see the README.
 */
export function createXPosts(options: XPostsOptions): PostsProvider {
  let client = options.client;
  const getClient = (): XReadClient => {
    if (!client) {
      if (!options.bearerToken) throw new ProviderError("x", "no bearer token configured");
      client = new TwitterApi(options.bearerToken).readOnly.v2;
    }
    return client;
  };
  return {
    name: "x",
    async getRecentPosts(username: string, limit: number): Promise<Post[]> {
      if (!USERNAME.test(username)) return [];
      try {
        const api = getClient();
        const user = await api.userByUsername(username);
        if (!user.data) return [];
        // The timeline endpoint accepts max_results from 5 to 100.
        const timeline = await api.userTimeline(user.data.id, {
          exclude: ["replies", "retweets"],
          max_results: Math.min(100, Math.max(5, limit)),
        });
        return timeline.tweets.slice(0, limit).map((tweet) => ({
          text: tweet.text,
          url: `https://x.com/${username}/status/${tweet.id}`,
        }));
      } catch (cause) {
        if (cause instanceof ProviderError) throw cause;
        const status = (cause as { code?: unknown })?.code;
        throw new ProviderError(
          "x",
          "request failed",
          typeof status === "number" ? status : undefined,
          { cause }
        );
      }
    },
  };
}
