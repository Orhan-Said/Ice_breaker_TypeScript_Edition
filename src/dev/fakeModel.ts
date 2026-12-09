import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A tiny OpenAI-compatible Chat Completions server for demos and tests.
 * It is not a language model. It answers in three ways:
 *  - a request with `tools`: first a call to the first tool with the person's
 *    name, then (after the tool result) the first URL from that result;
 *  - a request with `response_format: json_schema`: an ice-breaker JSON built
 *    by templates from the <profile> and <posts> blocks in the prompt;
 *  - anything else: "OK".
 * Everything it writes is template text over the given data.
 */

interface ChatMessage {
  role: string;
  content?: unknown;
  tool_calls?: unknown[];
}

export interface ChatRequest {
  model?: string;
  messages: ChatMessage[];
  tools?: { type: string; function: { name: string } }[];
  response_format?: { type: string };
  stream?: boolean;
}

interface AssistantReply {
  content: string | null;
  toolCalls?: { id: string; name: string; arguments: string }[];
}

export interface FakeModelOptions {
  port?: number;
  host?: string;
  /** Added before every answer, to imitate model latency. */
  delayMs?: number;
  /** Replace the structured (summary) answer, for example with invalid JSON in tests. */
  summaryOverride?: () => string;
  /** Called with every parsed request body, for tests that check what was sent. */
  onRequest?: (body: ChatRequest) => void;
}

export interface FakeModel {
  /** Base URL to use as OPENAI_BASE_URL, ending in /v1. */
  baseURL: string;
  requestCount(): number;
  close(): Promise<void>;
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((p) => (typeof p === "string" ? p : (p as { text?: string }).text ?? "")).join("");
  }
  return "";
}

function block<T>(prompt: string, tag: string, fallback: T): T {
  const match = prompt.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!match) return fallback;
  try {
    return JSON.parse(match[1]) as T;
  } catch {
    return fallback;
  }
}

const clip = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max - 3).trimEnd()}...` : text);
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

interface ProfileBlock {
  fullName?: string;
  headline?: string;
  location?: string;
  experience?: { title?: string; company?: string }[];
  education?: { school?: string; field?: string }[];
  skills?: string[];
}

export function templateIceBreaker(prompt: string): string {
  const profile = block<ProfileBlock>(prompt, "profile", {});
  const posts = block<string[]>(prompt, "posts", []);
  const name = profile.fullName ?? "This person";
  const first = name.split(" ")[0];
  const [current, previous] = profile.experience ?? [];
  const school = profile.education?.[0];
  const skills = profile.skills ?? [];

  const summary = [
    `${name} is a ${profile.headline ? lowerFirst(profile.headline) : "professional"}${
      profile.location ? `, based in ${profile.location}` : ""
    }.`,
    current?.title ? `${first} works as ${current.title} at ${current.company}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const facts = [
    school?.school ? `Studied ${school.field ?? "at university"} at ${school.school}.` : "",
    previous?.title ? `Was ${previous.title} at ${previous.company} before the current role.` : "",
    posts[0] ? `Recently posted: "${clip(posts[0])}"` : "",
    skills.length ? `Lists ${skills.slice(0, 3).join(", ")} among their skills.` : "",
  ]
    .filter(Boolean)
    .slice(0, 3);
  while (facts.length < 2) facts.push(`${first} has a public professional profile.`);

  const iceBreakers = [
    posts[0] ? `Hi ${first}, I saw your post: "${clip(posts[0], 60)}" How did that turn out?` : "",
    posts[1] ? `Hi ${first}, your post about "${clip(posts[1], 50)}" made me smile. Any tips?` : "",
    current?.company ? `Hi ${first}, what are you working on at ${current.company} these days?` : "",
    skills[0] ? `Hi ${first}, how did you get into ${skills[0].toLowerCase()}?` : "",
  ]
    .filter(Boolean)
    .slice(0, 3);
  while (iceBreakers.length < 2) iceBreakers.push(`Hi ${first}, what are you most excited about right now?`);

  return JSON.stringify({ summary, facts, iceBreakers });
}

function reply(body: ChatRequest, options: FakeModelOptions): AssistantReply {
  const messages = body.messages ?? [];
  if (body.response_format?.type === "json_schema" || body.response_format?.type === "json_object") {
    if (options.summaryOverride) return { content: options.summaryOverride() };
    const userText = messages.filter((m) => m.role === "user").map((m) => textOf(m.content)).join("\n");
    return { content: templateIceBreaker(userText) };
  }
  if (body.tools && body.tools.length > 0) {
    const last = messages.at(-1);
    if (last?.role === "tool") {
      let url: string | undefined;
      try {
        const results = JSON.parse(textOf(last.content)) as { url?: string }[];
        url = results.find((r) => typeof r.url === "string")?.url;
      } catch {
        url = undefined;
      }
      return { content: url ?? "NOT_FOUND" };
    }
    const userText = textOf(messages.filter((m) => m.role === "user").at(-1)?.content);
    const query = userText.split("for:").pop()?.trim() || userText;
    return {
      content: null,
      toolCalls: [
        { id: "call_fake_1", name: body.tools[0].function.name, arguments: JSON.stringify({ query }) },
      ],
    };
  }
  return { content: "OK" };
}

function completion(body: ChatRequest, answer: AssistantReply) {
  return {
    id: "chatcmpl-fake",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: body.model ?? "fake-model",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: answer.content,
          ...(answer.toolCalls
            ? {
                tool_calls: answer.toolCalls.map((c) => ({
                  id: c.id,
                  type: "function",
                  function: { name: c.name, arguments: c.arguments },
                })),
              }
            : {}),
        },
        finish_reason: answer.toolCalls ? "tool_calls" : "stop",
      },
    ],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

function streamChunks(body: ChatRequest, answer: AssistantReply): string {
  const base = { id: "chatcmpl-fake", object: "chat.completion.chunk", created: 0, model: body.model ?? "fake-model" };
  const delta = answer.toolCalls
    ? {
        role: "assistant",
        content: null,
        tool_calls: answer.toolCalls.map((c, index) => ({
          index,
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: c.arguments },
        })),
      }
    : { role: "assistant", content: answer.content };
  const chunks = [
    { ...base, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: answer.toolCalls ? "tool_calls" : "stop" }] },
  ];
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}

export function startFakeModel(options: FakeModelOptions = {}): Promise<FakeModel> {
  let count = 0;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
        send(404, { error: { message: `Fake model does not serve ${req.method} ${req.url}` } });
        return;
      }
      let body: ChatRequest;
      try {
        body = JSON.parse(raw) as ChatRequest;
      } catch {
        send(400, { error: { message: "Invalid JSON body" } });
        return;
      }
      count += 1;
      options.onRequest?.(body);
      const answer = reply(body, options);
      setTimeout(() => {
        if (body.stream) {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.end(streamChunks(body, answer));
        } else {
          send(200, completion(body, answer));
        }
      }, options.delayMs ?? 0);
    });
  });

  return new Promise((resolve) => {
    server.listen(options.port ?? 0, options.host ?? "127.0.0.1", () => {
      const { address, port } = server.address() as AddressInfo;
      resolve({
        baseURL: `http://${address}:${port}/v1`,
        requestCount: () => count,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
