import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateObject, createVllmModel, getServerConfig } = vi.hoisted(() => ({
  generateObject: vi.fn(),
  createVllmModel: vi.fn(() => ({ modelId: "qwen38-chat" })),
  getServerConfig: vi.fn(() => ({
    chat: {
      baseUrl: "http://localhost:8001/v1",
      model: "qwen38-chat",
      enableThinking: true,
    },
  })),
}));

vi.mock("ai", () => ({ generateObject }));
vi.mock("@/lib/ai/vllm", () => ({ createVllmModel }));
vi.mock("@/lib/config", () => ({ getServerConfig }));

import {
  buildPracticeDirectionContext,
  classifyPracticeDirection,
  mapClassificationToDirection,
} from "./classify-practice-direction";

describe("buildPracticeDirectionContext", () => {
  it("includes recent user text and the latest non-eval assistant task", () => {
    const context = buildPracticeDirectionContext([
      { role: "user", parts: [{ type: "text", text: "erzeuge mir 3 Sätze" }] },
      {
        role: "assistant",
        parts: [{ type: "text", text: "1. Die Tante hat Äpfel.\n2. Der Junge liest." }],
      },
      { role: "user", parts: [{ type: "text", text: "1. a 2. b" }] },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            text: undefined,
          },
          { type: "text", text: "Gut! Korrektur mit **中文**." },
        ],
      },
    ]);

    expect(context).toContain("user: erzeuge mir 3 Sätze");
    expect(context).toContain("user: 1. a 2. b");
    expect(context).toContain("assistant_task: 1. Die Tante hat Äpfel.");
    expect(context).not.toContain("Korrektur mit");
  });
});

describe("mapClassificationToDirection", () => {
  it("maps known directions and drops unknown", () => {
    expect(mapClassificationToDirection({ direction: "production" })).toBe("production");
    expect(mapClassificationToDirection({ direction: "recognition" })).toBe("recognition");
    expect(mapClassificationToDirection({ direction: "unknown" })).toBeNull();
  });
});

describe("classifyPracticeDirection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when context is empty", async () => {
    await expect(classifyPracticeDirection([])).resolves.toBeNull();
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("calls generateObject and returns production for German tasks", async () => {
    generateObject.mockResolvedValue({ object: { direction: "production" } });

    const direction = await classifyPracticeDirection([
      { role: "user", parts: [{ type: "text", text: "3 sätze bitte" }] },
      {
        role: "assistant",
        parts: [{ type: "text", text: "1. Die Tante hat Äpfel." }],
      },
    ]);

    expect(createVllmModel).toHaveBeenCalledWith(expect.anything(), {
      enableThinking: false,
      supportsStructuredOutputs: true,
    });
    expect(generateObject).toHaveBeenCalledWith(
      expect.objectContaining({
        schemaName: "practice_direction",
        temperature: 0,
      }),
    );
    expect(direction).toBe("production");
  });

  it("returns recognition when the model classifies Chinese tasks", async () => {
    generateObject.mockResolvedValue({ object: { direction: "recognition" } });

    await expect(
      classifyPracticeDirection([
        { role: "user", parts: [{ type: "text", text: "üb mit mir" }] },
        { role: "assistant", parts: [{ type: "text", text: "1. **他在写。**" }] },
      ]),
    ).resolves.toBe("recognition");
  });

  it("returns null on unknown or model failure", async () => {
    generateObject.mockResolvedValue({ object: { direction: "unknown" } });
    await expect(
      classifyPracticeDirection([{ role: "user", parts: [{ type: "text", text: "hi" }] }]),
    ).resolves.toBeNull();

    generateObject.mockRejectedValue(new Error("vLLM unavailable"));
    await expect(
      classifyPracticeDirection([{ role: "user", parts: [{ type: "text", text: "hi" }] }]),
    ).resolves.toBeNull();
  });
});
