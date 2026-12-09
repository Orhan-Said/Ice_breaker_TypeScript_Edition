import { describe, expect, it } from "vitest";
import { ModelOutputError } from "../src/errors.js";
import { IceBreakerSchema, parseIceBreaker } from "../src/schema.js";

const valid = {
  summary: "Ada is a data engineer in Rotterdam.",
  facts: ["Studied hydrology.", "Runs a sourdough log."],
  iceBreakers: ["How is the flood alert pipeline going?", "What got you into time series?"],
};

describe("parseIceBreaker", () => {
  it("accepts a valid JSON answer", () => {
    expect(parseIceBreaker(JSON.stringify(valid))).toEqual(valid);
  });

  it("accepts JSON wrapped in a ```json code fence", () => {
    expect(parseIceBreaker("```json\n" + JSON.stringify(valid) + "\n```")).toEqual(valid);
  });

  it("trims whitespace inside strings", () => {
    const result = parseIceBreaker(JSON.stringify({ ...valid, summary: "  Ada.  " }));
    expect(result.summary).toBe("Ada.");
  });

  it("rejects text that is not JSON", () => {
    expect(() => parseIceBreaker("Sure! Here is a summary of Ada.")).toThrow(ModelOutputError);
    expect(() => parseIceBreaker("Sure! Here is a summary of Ada.")).toThrow("not valid JSON");
  });

  it("rejects the old shape with no ice breakers", () => {
    const old = { summary: valid.summary, facts: valid.facts };
    expect(() => parseIceBreaker(JSON.stringify(old))).toThrow(/iceBreakers/);
  });

  it("rejects fewer than two or more than three openers", () => {
    expect(() => parseIceBreaker(JSON.stringify({ ...valid, iceBreakers: ["Hi"] }))).toThrow(/iceBreakers/);
    expect(() =>
      parseIceBreaker(JSON.stringify({ ...valid, iceBreakers: ["a", "b", "c", "d"] }))
    ).toThrow(/iceBreakers/);
  });

  it("rejects an empty summary and non-string facts", () => {
    expect(() => parseIceBreaker(JSON.stringify({ ...valid, summary: "   " }))).toThrow(/summary/);
    expect(() => parseIceBreaker(JSON.stringify({ ...valid, facts: [1, 2] }))).toThrow(/facts/);
  });

  it("reports a 502 model_output_invalid error", () => {
    try {
      parseIceBreaker("{}");
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ status: 502, code: "model_output_invalid" });
    }
  });
});

describe("IceBreakerSchema as JSON schema", () => {
  it("describes all three fields to the model, with the 2 to 3 item limits", async () => {
    const { toJSONSchema } = await import("zod");
    const json = toJSONSchema(IceBreakerSchema) as {
      required: string[];
      properties: Record<string, { minItems?: number; maxItems?: number }>;
    };
    expect(json.required).toEqual(["summary", "facts", "iceBreakers"]);
    expect(json.properties.iceBreakers).toMatchObject({ minItems: 2, maxItems: 3 });
    expect(json.properties.facts).toMatchObject({ minItems: 2, maxItems: 3 });
  });
});
