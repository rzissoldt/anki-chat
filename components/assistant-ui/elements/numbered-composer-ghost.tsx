"use client";

import { getGhostListMarker } from "@/lib/chat/numbered-break";
import { useAuiState } from "@assistant-ui/react";
import { useEffect, useLayoutEffect, useRef, useState, type FC, type RefObject } from "react";

const MIRROR_STYLE_PROPS = [
  "boxSizing",
  "width",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "letterSpacing",
  "lineHeight",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "textIndent",
  "whiteSpace",
  "wordWrap",
  "overflowWrap",
  "wordBreak",
  "tabSize",
] as const;

type GhostPosition = {
  marker: string;
  top: number;
  left: number;
};

type GhostSnapshot = {
  text: string;
  cursor: number;
  composing: boolean;
};

function measureGhostPosition(
  textarea: HTMLTextAreaElement,
  text: string,
  cursor: number,
): GhostPosition | null {
  const hint = getGhostListMarker(text, cursor);
  if (!hint) return null;

  const style = window.getComputedStyle(textarea);
  const mirror = document.createElement("div");
  mirror.setAttribute("aria-hidden", "true");
  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.pointerEvents = "none";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.overflowWrap = "break-word";
  mirror.style.top = "0";
  mirror.style.left = "-9999px";

  for (const prop of MIRROR_STYLE_PROPS) {
    mirror.style[prop] = style[prop];
  }
  mirror.style.width = `${textarea.clientWidth}px`;

  const lines = text.split("\n");
  const before = lines.slice(0, hint.lineIndex).join("\n");
  mirror.textContent = hint.lineIndex === 0 ? "" : `${before}\n`;

  const marker = document.createElement("span");
  marker.textContent = hint.marker;
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const top = marker.offsetTop - textarea.scrollTop;
  const left = marker.offsetLeft;
  document.body.removeChild(mirror);

  return { marker: hint.marker, top, left };
}

function readSnapshot(textarea: HTMLTextAreaElement, composing: boolean): GhostSnapshot {
  return {
    text: textarea.value,
    cursor: textarea.selectionStart ?? textarea.value.length,
    composing,
  };
}

export const NumberedComposerGhost: FC<{
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  enabled: boolean;
}> = ({ textareaRef, enabled }) => {
  const composerText = useAuiState((s) => s.composer.text);
  const [snapshot, setSnapshot] = useState<GhostSnapshot>({
    text: "",
    cursor: 0,
    composing: false,
  });
  const [position, setPosition] = useState<GhostPosition | null>(null);

  const composingRef = useRef(false);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!enabled || !textarea) {
      composingRef.current = false;
      setSnapshot({ text: "", cursor: 0, composing: false });
      return;
    }

    const sync = () => {
      setSnapshot(readSnapshot(textarea, composingRef.current));
    };

    const onCompositionStart = () => {
      composingRef.current = true;
      sync();
    };
    const onCompositionEnd = () => {
      composingRef.current = false;
      sync();
    };

    sync();
    textarea.addEventListener("input", sync);
    textarea.addEventListener("select", sync);
    textarea.addEventListener("keyup", sync);
    textarea.addEventListener("click", sync);
    textarea.addEventListener("scroll", sync);
    textarea.addEventListener("compositionstart", onCompositionStart);
    textarea.addEventListener("compositionupdate", onCompositionStart);
    textarea.addEventListener("compositionend", onCompositionEnd);

    const observer = new ResizeObserver(sync);
    observer.observe(textarea);

    return () => {
      observer.disconnect();
      textarea.removeEventListener("input", sync);
      textarea.removeEventListener("select", sync);
      textarea.removeEventListener("keyup", sync);
      textarea.removeEventListener("click", sync);
      textarea.removeEventListener("scroll", sync);
      textarea.removeEventListener("compositionstart", onCompositionStart);
      textarea.removeEventListener("compositionupdate", onCompositionStart);
      textarea.removeEventListener("compositionend", onCompositionEnd);
    };
  }, [enabled, textareaRef]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!enabled || !textarea) return;
    setSnapshot(readSnapshot(textarea, composingRef.current));
  }, [composerText, enabled, textareaRef]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!enabled || snapshot.composing || !textarea) {
      setPosition(null);
      return;
    }
    setPosition(measureGhostPosition(textarea, snapshot.text, snapshot.cursor));
  }, [enabled, snapshot, textareaRef]);

  if (!position) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="aui_composer-numbered-ghost"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <span
        className="text-muted-foreground/60 absolute text-base leading-6 whitespace-pre"
        style={{ top: position.top, left: position.left }}
      >
        {position.marker}
      </span>
    </div>
  );
};
