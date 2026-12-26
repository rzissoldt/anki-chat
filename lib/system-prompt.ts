import { readFileSync } from "node:fs";
import { join } from "node:path";

const systemPromptPath = join(process.cwd(), "Systemprompt.md");
const lessonPromptPath = join(process.cwd(), "Systemprompt.lesson.md");

function readPrompt(path: string): string {
  const text = readFileSync(path, "utf8").trim();
  if (!text) {
    throw new Error(`System prompt is empty: ${path}`);
  }
  return text;
}

// Fail fast if the files are missing or empty when the module loads.
readPrompt(systemPromptPath);
readPrompt(lessonPromptPath);

export function buildSystemPrompt(lesson: boolean): string {
  const systemPrompt = readPrompt(systemPromptPath);
  return lesson ? `${systemPrompt}\n\n${readPrompt(lessonPromptPath)}` : systemPrompt;
}
