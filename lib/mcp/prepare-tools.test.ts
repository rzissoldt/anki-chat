import { describe, expect, it, vi } from "vitest";
import { inlineJsonSchemaRefs, pinEvaluationMode, prepareChatTools } from "@/lib/mcp/prepare-tools";

describe("inlineJsonSchemaRefs", () => {
  it("inlines $defs $ref used by record_practice_evaluation", () => {
    const schema = {
      type: "object",
      required: ["word_scores"],
      properties: {
        word_scores: {
          type: "array",
          items: { $ref: "#/$defs/WordScoreInput" },
        },
      },
      $defs: {
        WordScoreInput: {
          type: "object",
          required: ["word", "score"],
          properties: {
            word: { type: "string" },
            score: { type: "integer" },
          },
        },
      },
    };

    expect(inlineJsonSchemaRefs(schema)).toEqual({
      type: "object",
      required: ["word_scores"],
      properties: {
        word_scores: {
          type: "array",
          items: {
            type: "object",
            required: ["word", "score"],
            properties: {
              word: { type: "string" },
              score: { type: "integer" },
            },
          },
        },
      },
    });
  });
});

describe("prepareChatTools", () => {
  it("flattens eval schema and prepends a must-call description", () => {
    const prepared = prepareChatTools({
      record_practice_evaluation: {
        description: "Store scores.",
        inputSchema: {
          type: "object",
          properties: {
            word_scores: { type: "array", items: { $ref: "#/$defs/WordScoreInput" } },
          },
          $defs: {
            WordScoreInput: { type: "object", properties: { word: { type: "string" } } },
          },
        },
      },
      sample_vocabulary: { description: "Draw words.", execute: () => undefined },
    });

    const evalTool = prepared.record_practice_evaluation as {
      description: string;
      inputSchema: { properties: { word_scores: { items: { properties?: unknown } } } };
    };
    expect(evalTool.description).toMatch(/^REQUIRED after every user translation/);
    expect(evalTool.description).toContain("Store scores.");
    expect(evalTool.inputSchema.properties.word_scores.items.properties).toEqual({
      word: { type: "string" },
    });
    expect(prepared.sample_vocabulary).toEqual({
      description: "Draw words.",
      execute: expect.any(Function),
    });
  });

  it("pins record_practice_evaluation.mode to the sticky practice direction", async () => {
    const execute = vi.fn(async (input: unknown) => input);
    const pinned = pinEvaluationMode(
      {
        record_practice_evaluation: {
          description: "Store scores.",
          execute,
        },
      },
      "production",
    );
    const tool = pinned.record_practice_evaluation as {
      execute: (input: unknown) => Promise<unknown>;
    };

    await tool.execute({ mode: "recognition", source_text: "Geh." });
    expect(execute).toHaveBeenCalledWith({ mode: "production", source_text: "Geh." }, undefined);
  });

  it("leaves tools unchanged when practice mode is unknown", () => {
    const tools = {
      record_practice_evaluation: { description: "Store scores.", execute: vi.fn() },
    };
    expect(pinEvaluationMode(tools, null)).toBe(tools);
  });

  it("flattens AI SDK jsonSchema() wrappers used by MCP tools", () => {
    const inner = {
      type: "object",
      properties: {
        word_scores: { type: "array", items: { $ref: "#/$defs/WordScoreInput" } },
      },
      $defs: {
        WordScoreInput: { type: "object", properties: { word: { type: "string" } } },
      },
    };
    const prepared = prepareChatTools({
      record_practice_evaluation: {
        description: "Store scores.",
        inputSchema: {
          jsonSchema: inner,
        },
      },
    });
    const evalTool = prepared.record_practice_evaluation as {
      inputSchema: {
        jsonSchema: { properties: { word_scores: { items: { properties?: unknown } } } };
      };
    };
    expect(evalTool.inputSchema.jsonSchema.properties.word_scores.items.properties).toEqual({
      word: { type: "string" },
    });
  });
});
