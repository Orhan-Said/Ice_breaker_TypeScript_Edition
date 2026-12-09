# Ice Breaker (TypeScript edition)

Type a person's name. The app finds their public professional profile and, if
configured, their recent posts on X, then asks a chat model for:

- a short summary,
- two or three interesting facts,
- two or three ice-breaker openers for a first message.

It is an Express server with one page. Lookups run as small LangChain 1.x
tool-calling agents. The model's answer is requested as structured output and
checked with a Zod schema before it reaches the page.

This began as a TypeScript port of Eden Marco's Python
[ice_breaker](https://github.com/emarco177/ice_breaker) project from his
LangChain course. The structure (lookup agents, a profile scraper, a tweet
scraper, one summary prompt) comes from there. The December 2026 refresh moved
it to current LangChain, replaced the sunset Proxycurl API, and added fixture
mode, tests and the ice-breaker output that the original page promised.

## Quick start (no keys, nothing leaves your machine)

Needs Node.js 22.12 or newer (`.nvmrc` pins 24).

```bash
git clone https://github.com/Orhan-Said/Ice_breaker_TypeScript_Edition.git
cd Ice_breaker_TypeScript_Edition
npm ci
npm run demo
```

Open http://127.0.0.1:3000 and try **Ada Sample** or **Theo Fixture**.

`npm run demo` starts two things in one process:

- the app in **fixture mode**: search, profiles and posts come from
  `src/providers/fixtureData.ts`, two invented people;
- a **local fake model** (`src/dev/fakeModel.ts`) that speaks the OpenAI Chat
  Completions API. It is not a language model. It calls the search tool, returns
  the URL it found, and fills a template from the profile data.

The page shows a banner in fixture mode, and each result is tagged
"Fictional person (fixture data)". Any other name returns "No LinkedIn profile
found".

## Modes and configuration

Copy `.env.example` to `.env` (`npm run copy-env`). Values already set in your
shell win over the file.

| Variable | Needed for | Notes |
|----------|-----------|-------|
| `ICEBREAKER_MODE` | both | `fixture` (default) or `live` |
| `OPENAI_MODEL` | both | Chat model name. It must support tool calling and `json_schema` structured outputs on Chat Completions. Check the [model list](https://developers.openai.com/api/docs/models). |
| `OPENAI_API_KEY` | both | Any value works with the fake model |
| `OPENAI_BASE_URL` | optional | Any OpenAI-compatible server: a proxy, a gateway, or the fake model (`http://127.0.0.1:4010/v1` while `npm run demo` runs) |
| `OPENAI_TEMPERATURE` | optional | Left unset by default; some reasoning models reject it |
| `TAVILY_API_KEY` | live | Web search for profile URLs |
| `REVERSECONTACT_API_KEY` | live | Profile data |
| `X_BEARER_TOKEN` | optional | Recent posts. Without it, live mode uses the profile only |
| `PORT`, `HOST` | optional | Default `3000` and `127.0.0.1` |

The server checks the configuration at start and lists every missing value.

### Fixture mode with a real model

Fixture data, but a real model writes the text:

```bash
ICEBREAKER_MODE=fixture OPENAI_MODEL=<model> OPENAI_API_KEY=<key> npm run dev
```

### Live mode

```bash
ICEBREAKER_MODE=live \
OPENAI_MODEL=<model> OPENAI_API_KEY=<key> \
TAVILY_API_KEY=tvly-... REVERSECONTACT_API_KEY=rc_... \
X_BEARER_TOKEN=... \
npm run dev
```

Each `/process` request in live mode makes roughly: 5 model calls (two lookups
of two calls each, one summary), 2 Tavily searches (1 if X is off), 1 Reverse
Contact profile fetch, and, with X on, 1 user lookup plus 1 timeline read of up
to 5 posts. All of these are paid. The app has no login, so keep it on
`127.0.0.1` or put it behind your own auth.

### Services that live mode uses

| Service | What for | API used | Access you need |
|---------|----------|----------|-----------------|
| OpenAI (or compatible) | Lookup agents and the summary | Chat Completions with tools and `response_format: json_schema` | An API key with credit |
| [Tavily](https://docs.tavily.com/documentation/api-reference/endpoint/search) | Finding the LinkedIn and X profile URLs | `POST https://api.tavily.com/search`, `Authorization: Bearer tvly-...`, basic depth (1 credit per search) | A Tavily API key |
| [Reverse Contact](https://docs.reversecontact.com/endpoints/fetch-profile) | Profile data from a LinkedIn URL | `POST https://api.reversecontact.com/v2/fetch/persons`, body `{"url": ...}`, `Authorization: Bearer rc_...`. A 404 costs nothing. | A paid plan or credits. Scrapin.io is now part of Reverse Contact ([Scrapin pricing page](https://www.scrapin.io/pricing)) |
| [X API v2](https://docs.x.com/x-api/getting-started/pricing) | Recent original posts | `GET /2/users/by/username/:username` and `GET /2/users/:id/tweets` with an app-only bearer token | The pay-per-use plan (credits bought up front; on 2026-12-09 the pricing page listed $0.010 per user read and $0.005 per post read) or Enterprise. The pricing page describes no other plan. |

Why Reverse Contact: Proxycurl, which the original code called, answers HTTP 410
`API_SUNSET`. The original README named Scrapin.io; Scrapin's own API reference
is only shown after sign-up, but Scrapin now belongs to Reverse Contact, whose
API docs are public. The client in `src/providers/reverseContact.ts` follows
those docs and is tested against stubbed responses. It has not been run against
the real service yet.

## How it works

```
POST /process {name}
  -> lookup agent "search_linkedin_profiles" (model + search tool) -> LinkedIn URL
  -> lookup agent "search_x_profiles" (in parallel, only if posts are enabled) -> X username
  -> ProfileProvider.getProfile(url) -> Profile
  -> PostsProvider.getRecentPosts(username, 5) -> Post[]
  -> model.withStructuredOutput(json_schema "ice_breaker") -> validated by Zod
  -> { person, summary, facts, iceBreakers, sources, warnings }
```

- `src/types.ts`: the three provider interfaces (`SearchProvider`,
  `ProfileProvider`, `PostsProvider`).
- `src/providers/`: fixture providers and the live ones (`tavily.ts`,
  `reverseContact.ts`, `x.ts`), chosen in `providers/index.ts` by mode.
- `src/lookup.ts`: the agent, built with `createAgent` from `langchain`. Its
  answer is accepted only if it is one of the URLs the search tool returned.
- `src/schema.ts`: the Zod schema and `parseIceBreaker`.
- `src/summarize.ts`: the prompt and the structured-output call.
- `src/app.ts`: routes. `src/server.ts` starts the server; importing any other
  module has no side effects.
- `public/`: the page (`index.html`, `render.js`, `styles.css`). No external
  CSS or scripts.

Errors come back as JSON `{error: {code, message}}`: 400 `invalid_name`,
404 `not_found`, 502 `model_output_invalid` or `provider_error`.

## Scripts

| Command | What it does |
|---------|--------------|
| `npm run demo` | Fixture mode plus the fake model, no keys |
| `npm run dev` | Watch mode with `tsx`, reads `.env` |
| `npm run build` / `npm start` | Compile to `dist/` and run it |
| `npm run cli -- "Ada Sample"` | One lookup from the terminal, prints JSON |
| `npm test` | Vitest: providers, schema, the HTTP route end to end with the fake model, the page |
| `npm run typecheck` | `tsc --noEmit` over source, tests and the browser script |
| `npm run lint` | ESLint with typescript-eslint |
| `npm run bench` | Fixture-mode latency with the fake model (see below) |

## Measured (fixture mode, fake model)

`npm run bench` on an Apple M3 Max, Node 24.18.0, 2026-12-09, three runs.
These numbers cover this app's own work (Express, the LangChain agents, schema
checks, five loopback calls to the fake model per request). They say nothing
about live latency, which the real model and the paid APIs will dominate.

| What | Result across 3 runs |
|------|----------------------|
| `/process`, 20 sequential requests after 1 warm-up, median | 25 to 39 ms |
| `/process`, same, p95 | 32 to 50 ms |
| Cold start: spawn `node dist/server.js` until it answers, median of 5 | 0.66 to 1.5 s |
| First `/process` after a cold start, median of 5 | 94 to 194 ms |

Importing `langchain` and `@langchain/openai` alone took 534 ms on the same
machine, so most of the cold start is module loading.

## License

MIT, see [LICENSE](LICENSE).
