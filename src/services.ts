import type { Config } from "./config.js";
import { createIceBreaker, type IceBreakWith } from "./iceBreaker.js";
import { createChatModel } from "./model.js";
import { createProviders } from "./providers/index.js";
import { createSummarizer } from "./summarize.js";
import type { Providers } from "./types.js";

/** Wires the model and the providers for the configured mode. */
export function createServices(config: Config, overrides: { providers?: Providers } = {}): {
  iceBreakWith: IceBreakWith;
  providers: Providers;
} {
  const model = createChatModel(config.model);
  const providers = overrides.providers ?? createProviders(config);
  const iceBreakWith = createIceBreaker({
    model,
    providers,
    summarize: createSummarizer(model),
  });
  return { iceBreakWith, providers };
}
