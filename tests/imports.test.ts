// The old modules ran debug code on import (an always-true `import.meta.url`
// guard), which made paid API calls on every start. Library modules must not
// touch the network when imported.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("module imports", () => {
  it("make no network calls", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network not allowed in this test")));
    vi.stubGlobal("fetch", fetchSpy);
    vi.resetModules();
    await Promise.all([
      import("../src/app.js"),
      import("../src/iceBreaker.js"),
      import("../src/lookup.js"),
      import("../src/summarize.js"),
      import("../src/services.js"),
      import("../src/providers/index.js"),
      import("../src/providers/x.js"),
      import("../src/providers/reverseContact.js"),
      import("../src/providers/tavily.js"),
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
