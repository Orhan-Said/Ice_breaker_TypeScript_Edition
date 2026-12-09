/** A web search hit, as returned by a search provider. */
export interface SearchResult {
  title: string;
  url: string;
  content: string;
}

export interface SearchOptions {
  /** Only return results from these domains, for example ["linkedin.com"]. */
  includeDomains?: string[];
  maxResults?: number;
}

export interface SearchProvider {
  readonly name: string;
  search(query: string, options?: SearchOptions): Promise<SearchResult[]>;
}

export interface Position {
  title: string;
  company: string;
  period?: string;
}

export interface School {
  school: string;
  degree?: string;
  field?: string;
}

/** A public professional profile, normalised from whichever provider served it. */
export interface Profile {
  fullName: string;
  profileUrl: string;
  headline?: string;
  summary?: string;
  location?: string;
  pictureUrl?: string;
  experience: Position[];
  education: School[];
  skills: string[];
  /** True for the invented people in the fixture data set. */
  fictional?: boolean;
}

export interface ProfileProvider {
  readonly name: string;
  /** Returns null when the provider has no profile for this URL. */
  getProfile(profileUrl: string): Promise<Profile | null>;
}

export interface Post {
  text: string;
  url: string;
}

export interface PostsProvider {
  readonly name: string;
  getRecentPosts(username: string, limit: number): Promise<Post[]>;
}

export interface Providers {
  search: SearchProvider;
  profiles: ProfileProvider;
  /** Null when no posts source is configured (live mode without an X token). */
  posts: PostsProvider | null;
}
