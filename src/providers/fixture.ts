import type {
  Post,
  PostsProvider,
  Profile,
  ProfileProvider,
  SearchOptions,
  SearchProvider,
  SearchResult,
} from "../types.js";
import { FIXTURE_PEOPLE, type FixturePerson } from "./fixtureData.js";

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** A person matches when every word of their name appears in the query. */
function matchPeople(query: string, people: readonly FixturePerson[]): FixturePerson[] {
  const queryWords = new Set(words(query));
  return people.filter((p) => words(p.profile.fullName).every((w) => queryWords.has(w)));
}

function hostMatches(url: string, domains: string[] | undefined): boolean {
  if (!domains || domains.length === 0) return true;
  const host = new URL(url).hostname.replace(/^www\./, "");
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

export function createFixtureSearch(people = FIXTURE_PEOPLE): SearchProvider {
  return {
    name: "fixture-search",
    async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
      const results = matchPeople(query, people).flatMap((p) => [
        {
          title: `${p.profile.fullName} | LinkedIn (fixture)`,
          url: p.profile.profileUrl,
          content: p.profile.headline ?? "",
        },
        {
          title: `${p.profile.fullName} (@${p.xUsername}) on X (fixture)`,
          url: `https://x.com/${p.xUsername}`,
          content: p.posts[0]?.text ?? "",
        },
      ]);
      return results
        .filter((r) => hostMatches(r.url, options.includeDomains))
        .slice(0, options.maxResults ?? 5);
    },
  };
}

const normaliseUrl = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

export function createFixtureProfiles(people = FIXTURE_PEOPLE): ProfileProvider {
  return {
    name: "fixture-profiles",
    async getProfile(profileUrl: string): Promise<Profile | null> {
      const wanted = normaliseUrl(profileUrl);
      const person = people.find((p) => normaliseUrl(p.profile.profileUrl) === wanted);
      return person ? structuredClone(person.profile) : null;
    },
  };
}

export function createFixturePosts(people = FIXTURE_PEOPLE): PostsProvider {
  return {
    name: "fixture-posts",
    async getRecentPosts(username: string, limit: number): Promise<Post[]> {
      const person = people.find((p) => p.xUsername.toLowerCase() === username.toLowerCase());
      return person ? person.posts.slice(0, limit).map((post) => ({ ...post })) : [];
    },
  };
}
