import { describe, expect, it } from "vitest";
import {
  ensureNumberedPrefix,
  getGhostListMarker,
  insertNumberedBreak,
  isImeComposingEvent,
} from "./numbered-break";

describe("insertNumberedBreak", () => {
  it("leaves an empty field unchanged so the ghost 1. can stay", () => {
    expect(insertNumberedBreak("", 0, 0)).toEqual({ text: "", cursor: 0 });
  });

  it("numbers a single line and opens an unmarked next line", () => {
    const text = "Er schreibt.";
    expect(insertNumberedBreak(text, text.length)).toEqual({
      text: "1. Er schreibt.\n",
      cursor: "1. Er schreibt.\n".length,
    });
  });

  it("splits a line at the cursor and numbers the moved content", () => {
    const text = "abcdef";
    const result = insertNumberedBreak(text, 3);
    expect(result).toEqual({
      text: "1. abc\n2. def",
      cursor: "1. abc\n2. ".length,
    });
  });

  it("replaces the selection with the break", () => {
    const text = "abcXYdef";
    expect(insertNumberedBreak(text, 3, 5)).toEqual({
      text: "1. abc\n2. def",
      cursor: "1. abc\n2. ".length,
    });
  });

  it("renumbers existing markers and leaves the new line unmarked", () => {
    const text = "1. Foo\n2. Bar";
    expect(insertNumberedBreak(text, text.length)).toEqual({
      text: "1. Foo\n2. Bar\n",
      cursor: "1. Foo\n2. Bar\n".length,
    });
  });

  it("strips dash and paren markers when renumbering", () => {
    const text = "- Foo\n2) Bar";
    expect(insertNumberedBreak(text, text.length)).toEqual({
      text: "1. Foo\n2. Bar\n",
      cursor: "1. Foo\n2. Bar\n".length,
    });
  });

  it("drops empty non-cursor lines", () => {
    const text = "Foo\n\nBar";
    expect(insertNumberedBreak(text, text.length)).toEqual({
      text: "1. Foo\n2. Bar\n",
      cursor: "1. Foo\n2. Bar\n".length,
    });
  });

  it("keeps an empty cursor line when breaking in the middle of the list", () => {
    const text = "Foo\nBar";
    // cursor at start of "Bar" → empty left line, cursor on the new blank line
    expect(insertNumberedBreak(text, 4)).toEqual({
      text: "1. Foo\n\n3. Bar",
      cursor: "1. Foo\n".length,
    });
  });

  it("does not add another blank line on an empty numbered first line", () => {
    expect(insertNumberedBreak("1. ", 3)).toEqual({
      text: "1. ",
      cursor: 3,
    });
  });

  it("does not add another blank line after an already opened next line", () => {
    expect(insertNumberedBreak("1. Foo\n", 7)).toEqual({
      text: "1. Foo\n",
      cursor: 7,
    });
  });
});

describe("getGhostListMarker", () => {
  it("hints 1. in an empty field", () => {
    expect(getGhostListMarker("", 0)).toEqual({ marker: "1. ", lineIndex: 0 });
  });

  it("hints the next number on an empty trailing line", () => {
    expect(getGhostListMarker("1. Foo\n", 7)).toEqual({ marker: "2. ", lineIndex: 1 });
  });

  it("hints the slot number on an empty line in the middle of a list", () => {
    expect(getGhostListMarker("1. Foo\n\n3. Bar", 7)).toEqual({
      marker: "2. ",
      lineIndex: 1,
    });
  });

  it("returns null when the cursor line already has text", () => {
    expect(getGhostListMarker("1. Foo", 6)).toBeNull();
    expect(getGhostListMarker("E", 1)).toBeNull();
  });
});

describe("ensureNumberedPrefix", () => {
  it("prefixes the first typed character in an empty field", () => {
    expect(ensureNumberedPrefix("E", 1)).toEqual({
      text: "1. E",
      cursor: "1. E".length,
    });
  });

  it("does nothing when the cursor line is already numbered", () => {
    expect(ensureNumberedPrefix("1. Er", 5)).toBeNull();
  });

  it("does nothing on an empty line", () => {
    expect(ensureNumberedPrefix("1. Foo\n", 7)).toBeNull();
    expect(ensureNumberedPrefix("", 0)).toBeNull();
  });

  it("numbers a new unmarked line after an existing item", () => {
    expect(ensureNumberedPrefix("1. Foo\nB", 8)).toEqual({
      text: "1. Foo\n2. B",
      cursor: "1. Foo\n2. B".length,
    });
  });

  it("renumbers earlier unmarked lines when fixing the cursor line", () => {
    expect(ensureNumberedPrefix("Foo\nB", 5)).toEqual({
      text: "1. Foo\n2. B",
      cursor: "1. Foo\n2. B".length,
    });
  });

  it("keeps the cursor offset within the typed content", () => {
    // cursor between E and r in "Er"
    expect(ensureNumberedPrefix("Er", 1)).toEqual({
      text: "1. Er",
      cursor: "1. E".length,
    });
  });
});

describe("isImeComposingEvent", () => {
  it("detects composition and IME process keys", () => {
    expect(isImeComposingEvent({ isComposing: true } as unknown as Event)).toBe(true);
    expect(isImeComposingEvent({ keyCode: 229 } as unknown as Event)).toBe(true);
    expect(isImeComposingEvent({ isComposing: false, keyCode: 13 } as unknown as Event)).toBe(
      false,
    );
  });
});
