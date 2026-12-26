import { describe, expect, it } from "vitest";
import type { ModelMessage, UIMessage } from "ai";
import {
  hasPracticeSamplingCall,
  prunePracticeContext,
  stripHistoricalToolPayloads,
} from "./prune-practice-context";

function textMessage(id: string, role: "user" | "assistant", text: string): UIMessage {
  return { id, role, parts: [{ type: "text", text }] };
}

function toolMessage(id: string, toolName: string): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      {
        type: "dynamic-tool",
        toolName,
        toolCallId: `${id}-${toolName}`,
        state: "output-available",
        input: {},
        output: { ok: true },
      },
    ],
  };
}

describe("prunePracticeContext", () => {
  it("leaves messages without practice tools unchanged", () => {
    const messages = [textMessage("u1", "user", "hello"), textMessage("a1", "assistant", "hi")];
    expect(prunePracticeContext(messages)).toEqual(messages);
  });

  it("leaves the first unfinished practice round unchanged", () => {
    const messages = [
      textMessage("u1", "user", "start"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "**你好**"),
      textMessage("u2", "user", "hello"),
    ];
    expect(prunePracticeContext(messages)).toEqual(messages);
  });

  it("keeps the evaluated round for post-eval follow-ups", () => {
    const messages = [
      textMessage("u0", "user", "intro chatter"),
      textMessage("a0", "assistant", "ok"),
      textMessage("u1", "user", "give me a sentence"),
      toolMessage("a1", "sample_sentence_frame"),
      toolMessage("a2", "sample_vocabulary"),
      textMessage("a3", "assistant", "**你好**"),
      textMessage("u2", "user", "hello"),
      toolMessage("a4", "record_practice_evaluation"),
      textMessage("a5", "assistant", "Good."),
      textMessage("u3", "user", "why was that wrong?"),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u1", "a1", "a2", "a3", "u2", "a4", "a5", "u3"]);
  });

  it("drops the previous round once new sampling starts after an eval", () => {
    const messages = [
      textMessage("u1", "user", "first sentence please"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "**第一句**"),
      textMessage("u2", "user", "first translation"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", "Good."),
      textMessage("u3", "user", "next please"),
      toolMessage("a5", "sample_focus_structure"),
      toolMessage("a6", "sample_vocabulary"),
      textMessage("a7", "assistant", "**第二句**"),
      textMessage("u4", "user", "second translation"),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u3", "a5", "a6", "a7", "u4"]);
  });

  it("keeps the evaluated round for translation follow-ups that are not Weiter", () => {
    const messages = [
      textMessage("u1", "user", "sentence"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "**句**"),
      textMessage("u2", "user", "translation"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", "ok"),
      textMessage("u3", "user", "warum war das falsch?"),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u1", "a1", "a2", "u2", "a3", "a4", "u3"]);
  });

  it("keeps original batch sentences while leftover translations are answered", () => {
    const originalBatch =
      "1. **Satz A**\n2. **Satz B**\n3. **Satz C**\n4. **Satz D**\n5. **Satz E**";
    const leftoverBatch = "1. **Satz C**\n2. **Satz D**\n3. **Satz E**";
    const messages = [
      textMessage("u1", "user", "5 Sätze bitte"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", originalBatch),
      textMessage("u2", "user", "1. A\n2. B"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", leftoverBatch),
      textMessage("u3", "user", "1. C\n2. D\n3. E"),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u1", "a1", "a2", "u2", "a3", "a4", "u3"]);
    expect(pruned.some((m) => m.id === "a2")).toBe(true);
  });

  it("keeps the original batch after leftover sentences are evaluated", () => {
    const messages = [
      textMessage("u1", "user", "5 Sätze bitte"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "1. **Satz A**\n2. **Satz B**\n3. **Satz C**"),
      textMessage("u2", "user", "1. A"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", "1. **Satz B**\n2. **Satz C**"),
      textMessage("u3", "user", "1. B\n2. C"),
      toolMessage("a5", "record_practice_evaluation"),
      textMessage("a6", "assistant", "Gut."),
      textMessage("u4", "user", "warum Satz B?"),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual([
      "u1",
      "a1",
      "a2",
      "u2",
      "a3",
      "a4",
      "u3",
      "a5",
      "a6",
      "u4",
    ]);
  });

  it("drops leftover-round history when Weiter starts a new batch", () => {
    const messages = [
      textMessage("u1", "user", "5 Sätze bitte"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "1. **Satz A**\n2. **Satz B**\n3. **Satz C**"),
      textMessage("u2", "user", "1. A"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", "1. **Satz B**\n2. **Satz C**"),
      textMessage("u3", "user", "1. B\n2. C"),
      toolMessage("a5", "record_practice_evaluation"),
      textMessage("a6", "assistant", "Gut."),
      textMessage(
        "u4",
        "user",
        "Weiter (wieder 5 Sätze, Chinesisch → Deutsch: chinesische Sätze vorgeben)",
      ),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u4"]);
  });

  it("drops the previous round when Weiter starts a new sentence", () => {
    const messages = [
      textMessage("u1", "user", "sentence"),
      toolMessage("a1", "sample_vocabulary"),
      textMessage("a2", "assistant", "**句**"),
      textMessage("u2", "user", "translation"),
      toolMessage("a3", "record_practice_evaluation"),
      textMessage("a4", "assistant", "ok"),
      textMessage(
        "u3",
        "user",
        "Weiter (wieder 4 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
      ),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u3"]);
  });

  it("drops history on Schnellstart even without a prior eval", () => {
    const messages = [
      textMessage("u0", "user", "hello"),
      textMessage("a0", "assistant", "hi"),
      textMessage(
        "u1",
        "user",
        "Starte Übersetzung: 5 Sätze Chinesisch → Deutsch (Erkennungsmodus: gib mir 5 chinesische Sätze zum Übersetzen ins Deutsche) mit Anki-Vokabeln",
      ),
    ];

    const pruned = prunePracticeContext(messages);
    expect(pruned.map((m) => m.id)).toEqual(["u1"]);
  });

  it("recognizes static tool-* part types", () => {
    const messages: UIMessage[] = [
      textMessage("old", "user", "old round"),
      textMessage("u1", "user", "next"),
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "tool-sample_vocabulary",
            toolCallId: "c1",
            state: "output-available",
            input: {},
            output: {},
          },
        ],
      } as UIMessage,
      textMessage("a2", "assistant", "**新**"),
    ];

    // No eval yet → unchanged
    expect(prunePracticeContext(messages)).toEqual(messages);

    const withEval: UIMessage[] = [
      textMessage("u0", "user", "prior"),
      {
        id: "eval",
        role: "assistant",
        parts: [
          {
            type: "tool-record_practice_evaluation",
            toolCallId: "e1",
            state: "output-available",
            input: {},
            output: {},
          },
        ],
      } as UIMessage,
      textMessage("u1", "user", "next"),
      {
        id: "sample",
        role: "assistant",
        parts: [
          {
            type: "tool-sample_vocabulary",
            toolCallId: "s1",
            state: "output-available",
            input: {},
            output: {},
          },
        ],
      } as UIMessage,
      textMessage("a2", "assistant", "**新**"),
    ];

    expect(prunePracticeContext(withEval).map((m) => m.id)).toEqual(["u1", "sample", "a2"]);
  });

  it("detects sampling in completed stream steps", () => {
    expect(
      hasPracticeSamplingCall([
        { toolCalls: [{ toolName: "record_practice_evaluation" }] },
        { toolCalls: [{ toolName: "sample_vocabulary" }] },
      ]),
    ).toBe(true);
    expect(
      hasPracticeSamplingCall([{ toolCalls: [{ toolName: "find_related_vocabulary" }] }]),
    ).toBe(false);
  });

  it("strips historical tool payloads but retains conversation text", () => {
    const messages: ModelMessage[] = [
      { role: "user", content: "next sentence" },
      {
        role: "assistant",
        content: [
          { type: "text", text: "Preparing a sentence." },
          {
            type: "tool-call",
            toolCallId: "old-call",
            toolName: "sample_vocabulary",
            input: {},
          },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "old-call",
            toolName: "sample_vocabulary",
            output: { type: "json", value: { large: "payload" } },
          },
        ],
      },
    ];

    expect(stripHistoricalToolPayloads(messages)).toEqual([
      { role: "user", content: "next sentence" },
      {
        role: "assistant",
        content: [{ type: "text", text: "Preparing a sentence." }],
      },
    ]);
  });
});
