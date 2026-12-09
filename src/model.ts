import { ChatOpenAI } from "@langchain/openai";
import type { ModelConfig } from "./config.js";

/**
 * An OpenAI chat model, or any server that speaks the OpenAI Chat Completions
 * API when `baseURL` points at it (the local fake model, a proxy, a gateway).
 */
export function createChatModel(config: ModelConfig): ChatOpenAI {
  return new ChatOpenAI({
    model: config.model,
    apiKey: config.apiKey,
    ...(config.temperature === undefined ? {} : { temperature: config.temperature }),
    ...(config.baseURL ? { configuration: { baseURL: config.baseURL } } : {}),
    maxRetries: 1,
    timeout: 60_000,
  });
}
