import { z } from "zod";
import { ProviderError } from "../errors.js";
import type { SearchOptions, SearchProvider, SearchResult } from "../types.js";

export interface TavilyOptions {
  apiKey: string;
  /** Defaults to https://api.tavily.com. */
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const TavilyResponse = z.object({
  results: z.array(
    z.object({
      title: z.string().catch(""),
      url: z.string(),
      content: z.string().catch(""),
    })
  ),
});

/**
 * Tavily Search API: `POST /search` with `Authorization: Bearer <key>`.
 * Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search
 * The old code read `res[0].url` from the JSON string LangChain returned, so
 * no URL ever came through. This client parses the JSON body instead.
 */
export function createTavilySearch(options: TavilyOptions): SearchProvider {
  const baseUrl = (options.baseUrl ?? "https://api.tavily.com").replace(/\/+$/, "");
  const doFetch = options.fetch ?? fetch;
  return {
    name: "tavily",
    async search(query: string, searchOptions: SearchOptions = {}): Promise<SearchResult[]> {
      const body: Record<string, unknown> = {
        query,
        max_results: searchOptions.maxResults ?? 5,
        search_depth: "basic",
      };
      if (searchOptions.includeDomains?.length) body.include_domains = searchOptions.includeDomains;

      let response: Response;
      try {
        response = await doFetch(`${baseUrl}/search`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch (cause) {
        throw new ProviderError("tavily", "request failed", undefined, { cause });
      }
      if (!response.ok) {
        throw new ProviderError("tavily", `HTTP ${response.status}`, response.status);
      }
      const parsed = TavilyResponse.safeParse(await response.json());
      if (!parsed.success) throw new ProviderError("tavily", "unexpected response shape");
      return parsed.data.results;
    },
  };
}
