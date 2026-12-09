import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { NotFoundError } from "./errors.js";
import { LINKEDIN_TARGET, X_TARGET, lookupProfile } from "./lookup.js";
import type { IceBreaker } from "./schema.js";
import type { Summarizer } from "./summarize.js";
import type { Post, Providers } from "./types.js";

export interface IceBreakerResult extends IceBreaker {
  person: {
    name: string;
    headline?: string;
    pictureUrl?: string;
    profileUrl: string;
    fictional: boolean;
  };
  sources: {
    profiles: string;
    posts: string | null;
    xUsername: string | null;
    postCount: number;
  };
  /** Non-fatal problems, for example the X lookup failing. */
  warnings: string[];
}

export interface IceBreakerDeps {
  model: BaseChatModel;
  providers: Providers;
  summarize: Summarizer;
  log?: (message: string, error?: unknown) => void;
}

const POSTS_PER_PERSON = 5;

export function createIceBreaker(deps: IceBreakerDeps) {
  const { model, providers, summarize } = deps;
  const log = deps.log ?? ((message, error) => console.warn(message, error ?? ""));

  return async function iceBreakWith(name: string): Promise<IceBreakerResult> {
    const warnings: string[] = [];

    // The two lookups are independent, so run them at the same time.
    const [profileUrl, xUsername] = await Promise.all([
      lookupProfile(model, providers.search, name, LINKEDIN_TARGET),
      providers.posts
        ? lookupProfile(model, providers.search, name, X_TARGET).catch((error: unknown) => {
            log("X lookup failed", error);
            warnings.push("Could not look up an X account; continuing without posts.");
            return null;
          })
        : Promise.resolve(null),
    ]);

    if (!profileUrl) throw new NotFoundError(`No LinkedIn profile found for "${name}".`);
    const profile = await providers.profiles.getProfile(profileUrl);
    if (!profile) throw new NotFoundError(`No profile data available for ${profileUrl}.`);

    let posts: Post[] = [];
    if (providers.posts && xUsername) {
      try {
        posts = await providers.posts.getRecentPosts(xUsername, POSTS_PER_PERSON);
      } catch (error) {
        log("Fetching posts failed", error);
        warnings.push("Could not fetch recent posts; the result uses the profile only.");
      }
    }

    const iceBreaker = await summarize(profile, posts);
    return {
      person: {
        name: profile.fullName,
        headline: profile.headline,
        pictureUrl: profile.pictureUrl,
        profileUrl: profile.profileUrl,
        fictional: profile.fictional === true,
      },
      ...iceBreaker,
      sources: {
        profiles: providers.profiles.name,
        posts: providers.posts?.name ?? null,
        xUsername,
        postCount: posts.length,
      },
      warnings,
    };
  };
}

export type IceBreakWith = ReturnType<typeof createIceBreaker>;
