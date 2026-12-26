import { describe, expect, it } from "vitest";
import { getQwenChatSampling } from "@/lib/ai/sampling";

describe("getQwenChatSampling", () => {
  it("uses the Qwen4 thinking-off recipe", () => {
    expect(getQwenChatSampling(false)).toEqual({
      temperature: 0.7,
      topP: 0.8,
      presencePenalty: 1.5,
      topK: 20,
    });
  });

  it("uses the Qwen4 thinking-on recipe", () => {
    expect(getQwenChatSampling(true)).toEqual({
      temperature: 1,
      topP: 0.95,
      topK: 20,
    });
  });
});
