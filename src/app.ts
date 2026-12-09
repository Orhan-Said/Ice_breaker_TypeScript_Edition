import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { Mode } from "./config.js";
import { AppError } from "./errors.js";
import type { IceBreakWith } from "./iceBreaker.js";
import { FIXTURE_NAMES } from "./providers/fixtureData.js";

/** `public/` sits next to `src/` and `dist/`, so this resolves from either. */
export const PUBLIC_DIR = fileURLToPath(new URL("../public/", import.meta.url));

export const NameSchema = z
  .string({ error: "Enter a name." })
  .trim()
  .min(2, "Enter a name of at least 2 characters.")
  .max(100, "Names are limited to 100 characters.")
  .regex(/^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u, "Use letters, spaces, dots, hyphens and apostrophes only.");

export interface AppOptions {
  mode: Mode;
  iceBreakWith: IceBreakWith;
  /** Shown on the page so a demo with the fake model is labelled as one. */
  modelName?: string;
  log?: (message: string, error?: unknown) => void;
}

export function createApp({ mode, iceBreakWith, modelName, log = console.error }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.urlencoded({ extended: false, limit: "4kb" }));
  app.use(express.json({ limit: "4kb" }));
  app.use(express.static(PUBLIC_DIR));

  app.get("/api/info", (_req: Request, res: Response) => {
    res.json({ mode, model: modelName ?? null, fixtureNames: mode === "fixture" ? FIXTURE_NAMES : [] });
  });

  app.post("/process", async (req: Request, res: Response) => {
    const name = NameSchema.safeParse((req.body as { name?: unknown } | undefined)?.name);
    if (!name.success) {
      res.status(400).json({ error: { code: "invalid_name", message: name.error.issues[0].message } });
      return;
    }
    const result = await iceBreakWith(name.data);
    res.json({ mode, ...result });
  });

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error instanceof AppError) {
      if (error.status >= 500) log(`${error.name}: ${error.message}`, error.cause);
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    const status = (error as { status?: unknown })?.status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json({ error: { code: "bad_request", message: "Bad request." } });
      return;
    }
    log("Unexpected error in request", error);
    res.status(500).json({ error: { code: "internal_error", message: "Something went wrong." } });
  });

  return app;
}
