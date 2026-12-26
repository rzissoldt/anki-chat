const LIST_MARKER = /^\s*(?:\d+[.)]\s+|[-*]\s+)/;

/** True while an IME (e.g. macOS Pinyin) is still composing text. */
export function isImeComposingEvent(event: Event): boolean {
  const imeEvent = event as Event & { isComposing?: boolean; keyCode?: number };
  return imeEvent.isComposing === true || imeEvent.keyCode === 229;
}

function stripMarker(line: string): string {
  return line.replace(LIST_MARKER, "");
}

function isBlankLine(line: string): boolean {
  return stripMarker(line).trim() === "";
}

export type NumberedBreakResult = {
  text: string;
  cursor: number;
};

export type GhostListMarker = {
  marker: string;
  lineIndex: number;
};

function numberedLine(index: number, content: string): string {
  return `${index}. ${content}`;
}

/**
 * Insert a line break and renumber completed lines as `1. `, `2. `, …
 * Selection is replaced. Empty non-cursor lines are dropped.
 * An empty new line stays unmarked so the composer can show a ghost number.
 * Cursor lands at the start of that empty line, or after the marker when the
 * split-off line already has content.
 * Shift+Enter on an already empty line is a no-op.
 */
export function insertNumberedBreak(
  text: string,
  selectionStart: number,
  selectionEnd: number = selectionStart,
): NumberedBreakResult {
  const start = Math.max(0, Math.min(selectionStart, text.length));
  const end = Math.max(start, Math.min(selectionEnd, text.length));

  if (start === end) {
    const { lines, lineIndex } = findLineAtCursor(text, start);
    if (isBlankLine(lines[lineIndex] ?? "")) {
      return { text, cursor: start };
    }
  }

  const before = text.slice(0, start);
  const after = text.slice(end);

  const lastNlInBefore = before.lastIndexOf("\n");
  const leftPart = before.slice(lastNlInBefore + 1);
  const prefix = lastNlInBefore === -1 ? "" : before.slice(0, lastNlInBefore + 1);

  const firstNlInAfter = after.indexOf("\n");
  const rightPart = firstNlInAfter === -1 ? after : after.slice(0, firstNlInAfter);
  const suffix = firstNlInAfter === -1 ? "" : after.slice(firstNlInAfter + 1);

  const beforeLines = prefix.length === 0 ? [] : prefix.slice(0, -1).split("\n");
  const afterLines = suffix.length === 0 ? [] : suffix.split("\n");

  const beforeContent: string[] = [];
  for (const line of beforeLines) {
    if (isBlankLine(line)) continue;
    beforeContent.push(stripMarker(line));
  }

  const leftContent = stripMarker(leftPart);
  const rightContent = stripMarker(rightPart);
  const leftBlank = leftContent.trim() === "";
  const rightBlank = rightContent.trim() === "";

  if (!leftBlank) {
    beforeContent.push(leftContent);
  }

  const afterContent: string[] = [];
  if (!rightBlank) {
    afterContent.push(rightContent);
  }
  for (const line of afterLines) {
    if (isBlankLine(line)) continue;
    afterContent.push(stripMarker(line));
  }

  if (beforeContent.length === 0 && afterContent.length === 0) {
    return { text: "", cursor: 0 };
  }

  const numberedBefore = beforeContent.map((line, i) => numberedLine(i + 1, line));

  // Break at the start of a content line: keep an empty slot so the current
  // item can move down and the ghost number can occupy the new line.
  const opensEmptySlot = leftBlank && !rightBlank;
  const afterStartNumber = numberedBefore.length + (opensEmptySlot || rightBlank ? 2 : 1);
  const numberedAfter = afterContent.map((line, i) => numberedLine(afterStartNumber + i, line));

  if (rightBlank || opensEmptySlot) {
    const resultText = [...numberedBefore, "", ...numberedAfter].join("\n");
    const cursor = numberedBefore.length === 0 ? 0 : numberedBefore.join("\n").length + 1;
    return { text: resultText, cursor };
  }

  const resultText = [...numberedBefore, ...numberedAfter].join("\n");
  let cursor = 0;
  for (const line of numberedBefore) {
    cursor += line.length + 1;
  }
  cursor += `${numberedBefore.length + 1}. `.length;

  return { text: resultText, cursor };
}

function findLineAtCursor(
  text: string,
  cursor: number,
): { lineIndex: number; lineStart: number; offsetInLine: number; lines: string[] } {
  const lines = text.split("\n");
  const clamped = Math.max(0, Math.min(cursor, text.length));
  let lineStart = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const lineEnd = lineStart + line.length;
    if (clamped <= lineEnd || i === lines.length - 1) {
      return {
        lineIndex: i,
        lineStart,
        offsetInLine: clamped - lineStart,
        lines,
      };
    }
    lineStart = lineEnd + 1;
  }

  return { lineIndex: 0, lineStart: 0, offsetInLine: 0, lines };
}

/**
 * Next list marker to hint on an empty cursor line, e.g. `1. ` or `2. `.
 * Returns null when the cursor line already has text.
 */
export function getGhostListMarker(text: string, cursor: number): GhostListMarker | null {
  const { lineIndex, lines } = findLineAtCursor(text, cursor);
  const currentLine = lines[lineIndex] ?? "";
  if (currentLine.length > 0) return null;

  let contentCount = 0;
  for (let i = 0; i < lineIndex; i += 1) {
    if (isBlankLine(lines[i] ?? "")) continue;
    contentCount += 1;
  }

  return { marker: `${contentCount + 1}. `, lineIndex };
}

/**
 * If the cursor line has content but no list marker, renumber all content lines.
 * Returns null when nothing needs changing (already numbered or empty line).
 */
export function ensureNumberedPrefix(text: string, cursor: number): NumberedBreakResult | null {
  const { lineIndex, offsetInLine, lines } = findLineAtCursor(text, cursor);
  const currentLine = lines[lineIndex] ?? "";

  if (currentLine.length === 0) return null;
  if (LIST_MARKER.test(currentLine)) return null;

  const newLines: string[] = [];
  let contentCount = 0;
  let newCursor = 0;
  let pos = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const content = stripMarker(line);
    const hadMarker = LIST_MARKER.test(line);

    let newLine: string;
    if (content === "" && !hadMarker) {
      newLine = "";
    } else {
      contentCount += 1;
      newLine = `${contentCount}. ${content}`;
    }

    if (i === lineIndex) {
      // Cursor line had no marker (guarded above); keep offset inside the typed content.
      newCursor = pos + `${contentCount}. `.length + offsetInLine;
    }

    newLines.push(newLine);
    pos += newLine.length + (i < lines.length - 1 ? 1 : 0);
  }

  const resultText = newLines.join("\n");
  if (resultText === text) return null;
  return { text: resultText, cursor: newCursor };
}
