import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { AppError, ProviderError } from "./errors.js";
import type { SearchProvider } from "./types.js";

/** What to look for, and how to turn a search hit into the value we want. */
export interface LookupTarget {
  label: string;
  toolName: string;
  domains: string[];
  /** Returns the canonical value (a profile URL or a username) or null if the URL does not fit. */
  extract(url: string): string | null;
}

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export const LINKEDIN_TARGET: LookupTarget = {
  label: "LinkedIn profile URL",
  toolName: "search_linkedin_profiles",
  domains: ["linkedin.com"],
  extract(url) {
    const u = parseUrl(url);
    if (!u || !/(^|\.)linkedin\.com$/.test(u.hostname)) return null;
    const slug = u.pathname.match(/^\/in\/([^/?#]+)\/?$/)?.[1];
    return slug ? `https://www.linkedin.com/in/${slug}` : null;
  },
};

const X_RESERVED = new Set(["home", "search", "i", "intent", "share", "hashtag", "explore", "settings"]);

export const X_TARGET: LookupTarget = {
  label: "X (Twitter) profile URL",
  toolName: "search_x_profiles",
  domains: ["x.com", "twitter.com"],
  extract(url) {
    const u = parseUrl(url);
    if (!u || !/(^|\.)(x|twitter)\.com$/.test(u.hostname)) return null;
    const name = u.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/)?.[1];
    return name && !X_RESERVED.has(name.toLowerCase()) ? name : null;
  },
};

const SYSTEM_PROMPT = `You find the public profile of a named person.
Call the search tool with the person's name, adding context from the request if it helps.
Then reply with only the single URL of the best matching profile from the search results.
If no result plausibly belongs to that person, reply with NOT_FOUND.
Never invent a URL that the tool did not return.`;

function messageText(message: unknown): string {
  const m = message as { content?: unknown; text?: unknown };
  if (typeof m.content === "string") return m.content;
  if (typeof m.text === "string") return m.text;
  return "";
}

/**
 * Runs a small tool-calling agent (LangChain 1.x `createAgent`) that searches
 * for the person's profile. The answer is only accepted if it is one of the
 * URLs the search tool actually returned.
 */
export async function lookupProfile(
  model: BaseChatModel,
  search: SearchProvider,
  name: string,
  target: LookupTarget
): Promise<string | null> {
  const seen: string[] = [];
  let searchError: unknown;

  const searchTool = tool(
    async ({ query }: { query: string }) => {
      try {
        const results = await search.search(query, {
          includeDomains: target.domains,
          maxResults: 5,
        });
        seen.push(...results.map((r) => r.url));
        return JSON.stringify(
          results.map((r) => ({ title: r.title, url: r.url, snippet: r.content.slice(0, 300) }))
        );
      } catch (error) {
        searchError = error;
        return "Search failed.";
      }
    },
    {
      name: target.toolName,
      description: `Web search limited to ${target.domains.join(", ")}. Returns JSON results with title, url and snippet.`,
      schema: z.object({
        query: z.string().describe("Search query, usually the person's full name"),
      }),
    }
  );

  const agent = createAgent({ model, tools: [searchTool], systemPrompt: SYSTEM_PROMPT });
  let state: Awaited<ReturnType<typeof agent.invoke>>;
  try {
    state = await agent.invoke(
      { messages: [{ role: "user", content: `Find the ${target.label} for: ${name}` }] },
      { recursionLimit: 8 }
    );
  } catch (cause) {
    if (cause instanceof AppError) throw cause;
    throw new ProviderError("model", `lookup agent failed (${target.label})`, undefined, { cause });
  }

  const answer = messageText(state.messages.at(-1));
  const seenValues = new Set(seen.map((url) => target.extract(url)).filter(Boolean));

  if (seen.length === 0 && searchError) throw searchError;
  if (/\bNOT_FOUND\b/.test(answer)) return null;

  for (const url of answer.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? []) {
    const value = target.extract(url);
    if (value && seenValues.has(value)) return value;
  }
  // The answer had no usable URL from the results: fall back to the first fitting hit.
  for (const url of seen) {
    const value = target.extract(url);
    if (value) return value;
  }
  return null;
}
