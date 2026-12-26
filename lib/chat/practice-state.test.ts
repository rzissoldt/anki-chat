import { describe, expect, it } from "vitest";
import {
  detectPracticeState,
  findLastExplicitPracticeDirection,
  hasOpenMultiSentencePractice,
  inferPracticeDirectionFromUserText,
  isNewPracticeRoundRequest,
  resolvePracticeDirectionForModel,
} from "./practice-state";

describe("inferPracticeDirectionFromUserText", () => {
  it("reads Weiter and Schnellstart production cues", () => {
    expect(
      inferPracticeDirectionFromUserText(
        "Weiter (wieder 4 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
      ),
    ).toBe("production");
    expect(
      inferPracticeDirectionFromUserText(
        "Starte Übersetzung: 5 Sätze Deutsch → Chinesisch (Produktionsmodus: gib mir 5 deutsche Sätze zum Übersetzen ins Chinesische) mit Anki-Vokabeln",
      ),
    ).toBe("production");
  });

  it("reads organic production phrases", () => {
    expect(
      inferPracticeDirectionFromUserText("erzeuge mir 3 Sätze von deutsch nach chinesisch"),
    ).toBe("production");
    expect(inferPracticeDirectionFromUserText("deutsch zu chinesisch bitte")).toBe("production");
    expect(inferPracticeDirectionFromUserText("ins Chinesische übersetzen")).toBe("production");
  });

  it("reads recognition cues", () => {
    expect(
      inferPracticeDirectionFromUserText(
        "Weiter (Chinesisch → Deutsch: chinesische Sätze vorgeben)",
      ),
    ).toBe("recognition");
    expect(inferPracticeDirectionFromUserText("gib mir sätze chinesisch nach deutsch")).toBe(
      "recognition",
    );
    expect(inferPracticeDirectionFromUserText("ins Deutsche übersetzen")).toBe("recognition");
  });
});

describe("isNewPracticeRoundRequest", () => {
  it("recognizes Weiter, Start, and follow-on cues", () => {
    expect(isNewPracticeRoundRequest("Weiter")).toBe(true);
    expect(
      isNewPracticeRoundRequest(
        "Weiter (wieder 4 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
      ),
    ).toBe(true);
    expect(
      isNewPracticeRoundRequest(
        "Starte Übersetzung: 5 Sätze Chinesisch → Deutsch (Erkennungsmodus: gib mir 5 chinesische Sätze zum Übersetzen ins Deutsche) mit Anki-Vokabeln",
      ),
    ).toBe(true);
    expect(isNewPracticeRoundRequest("Nochmal mit gleicher Grammatik (Vergleich mit 比)")).toBe(
      true,
    );
    expect(isNewPracticeRoundRequest("bitte nächster Satz")).toBe(true);
    expect(isNewPracticeRoundRequest("noch einen")).toBe(true);
  });

  it("rejects translations and follow-up questions", () => {
    expect(isNewPracticeRoundRequest("Ich trinke Kaffee.")).toBe(false);
    expect(isNewPracticeRoundRequest("回家吧")).toBe(false);
    expect(isNewPracticeRoundRequest("warum war das falsch?")).toBe(false);
    expect(
      isNewPracticeRoundRequest("1. Er ist größer als sein Bruder.\n2. Ich möchte Kaffee."),
    ).toBe(false);
  });
});

describe("resolvePracticeDirectionForModel", () => {
  it("prefers explicit user direction over mistaken Chinese-only practice round", () => {
    const messages = [
      {
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "1. **他在写。** <grammar-hint>进行态</grammar-hint>",
          },
        ],
      },
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Weiter (wieder 4 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
          },
        ],
      },
    ];

    expect(resolvePracticeDirectionForModel(messages)).toBe("production");
  });

  it("keeps sticky direction from an earlier Start when the latest user message has no cue", () => {
    const messages = [
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Starte Übersetzung: 5 Sätze Deutsch → Chinesisch (Produktionsmodus: gib mir 5 deutsche Sätze zum Übersetzen ins Chinesische) mit Anki-Vokabeln",
          },
        ],
      },
      {
        role: "assistant",
        parts: [{ type: "text", text: "1. Geh nach Hause." }],
      },
      { role: "user", parts: [{ type: "text", text: "回家吧" }] },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "recognition" },
          },
          { type: "text", text: "Korrektur: **回家吧**." },
        ],
      },
      { role: "user", parts: [{ type: "text", text: "ok" }] },
    ];

    expect(resolvePracticeDirectionForModel(messages)).toBe("production");
    expect(findLastExplicitPracticeDirection(messages)).toBe("production");
  });

  it("keeps sticky direction from an organic start across plain Weiter", () => {
    const messages = [
      {
        role: "user",
        parts: [{ type: "text", text: "erzeuge mir 3 Sätze von deutsch nach chinesisch" }],
      },
      {
        role: "assistant",
        parts: [
          { type: "text", text: "1. Die Tante hat Äpfel.\n2. Der Junge liest.\n3. Sie sitzt." },
        ],
      },
      {
        role: "user",
        parts: [{ type: "text", text: "1. a\n2. b\n3. c" }],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "production" },
          },
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "production" },
          },
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "production" },
          },
          { type: "text", text: "Gut!" },
        ],
      },
      { role: "user", parts: [{ type: "text", text: "Weiter (wieder 3 Sätze)" }] },
    ];

    expect(resolvePracticeDirectionForModel(messages)).toBe("production");
    expect(detectPracticeState(messages).continuePrompt).toBe(
      "Weiter (wieder 3 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
    );
  });

  it("returns null when no user message ever set a direction", () => {
    const messages = [
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "production" },
          },
        ],
      },
      { role: "user", parts: [{ type: "text", text: "回家吧" }] },
    ];

    expect(resolvePracticeDirectionForModel(messages)).toBeNull();
  });
});

describe("detectPracticeState", () => {
  it("handles empty or new conversation", () => {
    const state = detectPracticeState([]);
    expect(state.hasPracticeSession).toBe(false);
    expect(state.hasEvaluatedRound).toBe(false);
    expect(state.batchCount).toBe(5);
    expect(state.direction).toBeNull();
    expect(state.grammarHint).toBeNull();
    expect(state.continuePrompt).toBe("Weiter (wieder 5 Sätze)");
    expect(state.repeatGrammarPrompt).toBeNull();
    expect(state.startChineseToGermanPrompt).toContain("5 Sätze Chinesisch → Deutsch");
    expect(state.startGermanToChinesePrompt).toContain("5 Sätze Deutsch → Chinesisch");
  });

  it("detects single evaluated sentence with sticky recognition direction", () => {
    const messages = [
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Starte Übersetzung: 5 Sätze Chinesisch → Deutsch (Erkennungsmodus: gib mir 5 chinesische Sätze zum Übersetzen ins Deutsche) mit Anki-Vokabeln",
          },
        ],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "**我喝咖啡。**\n<grammar-hint>einfacher Aussagesatz</grammar-hint>",
          },
        ],
      },
      {
        role: "user",
        parts: [{ type: "text", text: "Ich trinke Kaffee." }],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "recognition", source_text: "我喝咖啡。" },
          },
          { type: "text", text: "Sehr gut! Alles richtig." },
        ],
      },
    ];

    const state = detectPracticeState(messages);
    expect(state.hasPracticeSession).toBe(true);
    expect(state.hasEvaluatedRound).toBe(true);
    expect(state.batchCount).toBe(1);
    expect(state.direction).toBe("recognition");
    expect(state.grammarHint).toBe("einfacher Aussagesatz");
    expect(state.continuePrompt).toBe("Weiter (Chinesisch → Deutsch: chinesische Sätze vorgeben)");
    expect(state.repeatGrammarPrompt).toBe(
      "Nochmal mit gleicher Grammatik (einfacher Aussagesatz)",
    );
  });

  it("keeps production direction sticky even when eval mode is wrong", () => {
    const messages = [
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Starte Übersetzung: 5 Sätze Deutsch → Chinesisch (Produktionsmodus: gib mir 5 deutsche Sätze zum Übersetzen ins Chinesische) mit Anki-Vokabeln",
          },
        ],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "1. Satz A\n<grammar-hint>Vergleich mit 比</grammar-hint>\n2. Satz B\n3. Satz C",
          },
        ],
      },
      {
        role: "user",
        parts: [{ type: "text", text: "1. Antwort A\n2. Antwort B\n3. Antwort C" }],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "recognition" },
          },
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "recognition" },
          },
          {
            type: "tool-call",
            toolName: "record_practice_evaluation",
            args: { mode: "recognition" },
          },
          { type: "text", text: "Korrektur mit **中文**!" },
        ],
      },
    ];

    const state = detectPracticeState(messages);
    expect(state.hasPracticeSession).toBe(true);
    expect(state.hasEvaluatedRound).toBe(true);
    expect(state.batchCount).toBe(3);
    expect(state.direction).toBe("production");
    expect(state.grammarHint).toBe("Vergleich mit 比");
    expect(state.continuePrompt).toBe(
      "Weiter (wieder 3 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
    );
    expect(state.repeatGrammarPrompt).toBe(
      "Nochmal mit gleicher Grammatik (Vergleich mit 比) (wieder 3 Sätze)",
    );
  });

  it("supports dynamic-tool parts and takes the latest explicit direction", () => {
    const messages = [
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Starte Übersetzung: 5 Sätze Chinesisch → Deutsch (Erkennungsmodus: gib mir 5 chinesische Sätze zum Übersetzen ins Deutsche) mit Anki-Vokabeln",
          },
        ],
      },
      {
        role: "assistant",
        parts: [{ type: "text", text: "**你好**\n<grammar-hint>Grußformel</grammar-hint>" }],
      },
      {
        role: "user",
        parts: [{ type: "text", text: "Hallo" }],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolName: "record_practice_evaluation",
            input: { mode: "recognition" },
          },
        ],
      },
      {
        role: "user",
        parts: [
          {
            type: "text",
            text: "Weiter (wieder 2 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
          },
        ],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "1. Geh nach Hause.\n<grammar-hint>Imperativ mit 吧</grammar-hint>\n2. Komm her.",
          },
        ],
      },
      {
        role: "user",
        parts: [{ type: "text", text: "1. 回家吧 2. 过来" }],
      },
      {
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolName: "record_practice_evaluation",
            input: { mode: "production" },
          },
          {
            type: "dynamic-tool",
            toolName: "record_practice_evaluation",
            input: { mode: "production" },
          },
        ],
      },
    ];

    const state = detectPracticeState(messages);
    expect(state.hasPracticeSession).toBe(true);
    expect(state.hasEvaluatedRound).toBe(true);
    expect(state.batchCount).toBe(2);
    expect(state.direction).toBe("production");
    expect(state.grammarHint).toBe("Imperativ mit 吧");
    expect(state.continuePrompt).toBe(
      "Weiter (wieder 2 Sätze, Deutsch → Chinesisch: deutsche Sätze vorgeben)",
    );
  });

  it("detects batch count from practice sentences without inventing a direction", () => {
    const messages = [
      {
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "1. **他去商店。** <grammar-hint>Struktur 1</grammar-hint>\n2. **我买苹果。** <grammar-hint>Struktur 2</grammar-hint>",
          },
        ],
      },
    ];

    const state = detectPracticeState(messages);
    expect(state.hasPracticeSession).toBe(true);
    expect(state.hasEvaluatedRound).toBe(false);
    expect(state.batchCount).toBe(2);
    expect(state.direction).toBeNull();
    expect(state.grammarHint).toBe("Struktur 1, Struktur 2");
    expect(state.continuePrompt).toBe("Weiter (wieder 2 Sätze)");
  });
});

describe("hasOpenMultiSentencePractice", () => {
  it("is true for an unanswered numbered multi-sentence task", () => {
    expect(
      hasOpenMultiSentencePractice([
        {
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "1. **他去商店。** <grammar-hint>Struktur 1</grammar-hint>\n2. **我买苹果。** <grammar-hint>Struktur 2</grammar-hint>",
            },
          ],
        },
      ]),
    ).toBe(true);
  });

  it("is true when multiple grammar hints mark the batch without clear numbering", () => {
    expect(
      hasOpenMultiSentencePractice([
        {
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "**他去商店。** <grammar-hint>A</grammar-hint>\n**我买苹果。** <grammar-hint>B</grammar-hint>",
            },
          ],
        },
      ]),
    ).toBe(true);
  });

  it("is false for a single practice sentence", () => {
    expect(
      hasOpenMultiSentencePractice([
        {
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "**他在写。** <grammar-hint>进行态</grammar-hint>\n\nÜbersetze den Satz ins Deutsche.",
            },
          ],
        },
      ]),
    ).toBe(false);
  });

  it("is false after the round was evaluated", () => {
    expect(
      hasOpenMultiSentencePractice([
        {
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "1. Satz A\n2. Satz B",
            },
          ],
        },
        {
          role: "user",
          parts: [{ type: "text", text: "1. A\n2. B" }],
        },
        {
          role: "assistant",
          parts: [
            {
              type: "tool-call",
              toolName: "record_practice_evaluation",
              args: { mode: "production" },
            },
            {
              type: "tool-call",
              toolName: "record_practice_evaluation",
              args: { mode: "production" },
            },
            { type: "text", text: "Gut gemacht!" },
          ],
        },
      ]),
    ).toBe(false);
  });

  it("is false when the latest message is not the open assistant task", () => {
    expect(
      hasOpenMultiSentencePractice([
        {
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "1. Satz A\n2. Satz B",
            },
          ],
        },
        {
          role: "user",
          parts: [{ type: "text", text: "Was bedeutet das?" }],
        },
      ]),
    ).toBe(false);
  });
});
