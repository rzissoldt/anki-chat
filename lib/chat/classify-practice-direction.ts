import { generateObject } from "ai";
import { z } from "zod";
import { createVllmModel } from "@/lib/ai/vllm";
import { getServerConfig } from "@/lib/config";
import type { PracticeDirection } from "@/lib/chat/practice-state";

export const practiceDirectionSchema = z.object({
  direction: z
    .enum(["production", "recognition", "unknown"])
    .describe(
      "production = German prompts for Chinese translation; recognition = Chinese prompts for German translation; unknown if unclear",
    ),
});

export type PracticeDirectionClassification = z.infer<typeof practiceDirectionSchema>;

type GenericPart = {
  type?: string;
  text?: string;
  toolName?: string;
};

type GenericMessage = {
  role?: string;
  parts?: readonly GenericPart[];
};

const SYSTEM_PROMPT = `You classify the translation practice direction of a Chinese learning chat.

Return JSON: { "direction": "production" | "recognition" | "unknown" }

- production: the learner translates German → Chinese (practice task shows German sentences)
- recognition: the learner translates Chinese → German (practice task shows Chinese sentences)
- unknown: not enough evidence

Prefer the latest practice TASK (numbered sentences the student must translate), not corrections or feedback.
Ignore tool names and evaluation scores. Do not invent a direction.`;

function getPartToolName(part: GenericPart): string | undefined {
  if (typeof part.toolName === "string") return part.toolName;
  if (typeof part.type === "string" && part.type.startsWith("tool-")) {
    return part.type.slice("tool-".length);
  }
  return undefined;
}

function getMessageText(message: GenericMessage): string {
  if (!Array.isArray(message.parts)) return "";
  const chunks: string[] = [];
  for (const part of message.parts) {
    if (part.type === "text" && typeof part.text === "string") {
      chunks.push(part.text);
    }
  }
  return chunks.join("\n").trim();
}

/**
 * Compact thread summary for the direction classifier: recent user text plus
 * the latest practice-task assistant text (skip eval-only messages).
 */
export function buildPracticeDirectionContext(
  messages: readonly GenericMessage[] = [],
  maxUserSnippets = 4,
): string {
  const lines: string[] = [];
  const userSnippets: string[] = [];

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg || msg.role !== "user") continue;
    const text = getMessageText(msg);
    if (!text) continue;
    userSnippets.push(text.slice(0, 400));
    if (userSnippets.length >= maxUserSnippets) break;
  }
  userSnippets.reverse();
  for (const text of userSnippets) {
    lines.push(`user: ${text}`);
  }

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg || msg.role !== "assistant" || !Array.isArray(msg.parts)) continue;

    let hasEval = false;
    for (const part of msg.parts) {
      if (getPartToolName(part) === "record_practice_evaluation") {
        hasEval = true;
        break;
      }
    }
    if (hasEval) continue;

    const text = getMessageText(msg);
    if (!text) continue;
    lines.push(`assistant_task: ${text.slice(0, 1200)}`);
    break;
  }

  return lines.join("\n\n");
}

export function mapClassificationToDirection(
  classification: PracticeDirectionClassification,
): PracticeDirection | null {
  if (classification.direction === "production" || classification.direction === "recognition") {
    return classification.direction;
  }
  return null;
}

/**
 * Classify practice direction from recent thread context via structured output.
 * Returns null on unknown / missing config / model failure.
 */
export async function classifyPracticeDirection(
  messages: readonly GenericMessage[],
  signal?: AbortSignal,
): Promise<PracticeDirection | null> {
  const context = buildPracticeDirectionContext(messages);
  if (!context.trim()) return null;

  try {
    const config = getServerConfig();
    if (!config.chat.baseUrl || !config.chat.model) return null;

    const model = createVllmModel(config, {
      enableThinking: false,
      supportsStructuredOutputs: true,
    });
    const { object } = await generateObject({
      model,
      schema: practiceDirectionSchema,
      schemaName: "practice_direction",
      schemaDescription: "Translation practice direction for sticky Weiter prompts",
      system: SYSTEM_PROMPT,
      prompt: context,
      abortSignal: signal,
      temperature: 0,
    });

    return mapClassificationToDirection(object);
  } catch (error) {
    console.error("Practice direction classification failed:", error);
    return null;
  }
}
