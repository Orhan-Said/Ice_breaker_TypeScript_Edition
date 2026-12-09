import { z } from "zod";
import { ModelOutputError } from "./errors.js";

const Sentence = z.string().trim().min(1).max(400);

/** What the model must return. Sent to the model as a JSON schema and checked again here. */
export const IceBreakerSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(800)
    .describe("Two or three sentences about who the person is and what they work on."),
  facts: z
    .array(Sentence)
    .min(2)
    .max(3)
    .describe("Two or three specific, interesting facts drawn only from the given data."),
  iceBreakers: z
    .array(Sentence)
    .min(2)
    .max(3)
    .describe(
      "Two or three friendly opening lines for a first message, each tied to something in the data."
    ),
});

export type IceBreaker = z.infer<typeof IceBreakerSchema>;

/** The same schema as JSON Schema, as sent in `response_format.json_schema.schema`. */
export const ICE_BREAKER_JSON_SCHEMA: Record<string, unknown> = (() => {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(IceBreakerSchema);
  return schema;
})();

function stripCodeFence(text: string): string {
  const fenced = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : text.trim();
}

/** Validates an already-parsed value against the schema. */
export function validateIceBreaker(value: unknown): IceBreaker {
  const result = IceBreakerSchema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new ModelOutputError(`Model output does not match the schema: ${details}`);
  }
  return result.data;
}

/**
 * Parses the model's text answer. Accepts bare JSON or JSON inside a code
 * fence, then validates it. Throws ModelOutputError on anything else.
 */
export function parseIceBreaker(text: string): IceBreaker {
  let value: unknown;
  try {
    value = JSON.parse(stripCodeFence(text));
  } catch (cause) {
    throw new ModelOutputError("Model output is not valid JSON", { cause });
  }
  return validateIceBreaker(value);
}
