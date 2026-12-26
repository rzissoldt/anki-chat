"use client";

import { NumberedComposerGhost } from "@/components/assistant-ui/elements/numbered-composer-ghost";
import {
  ensureNumberedPrefix,
  insertNumberedBreak,
  isImeComposingEvent,
} from "@/lib/chat/numbered-break";
import { ComposerPrimitive, useAui } from "@assistant-ui/react";
import {
  useCallback,
  useEffect,
  useRef,
  type ChangeEvent,
  type CompositionEvent,
  type FC,
  type KeyboardEvent,
} from "react";

export const NumberedComposerField: FC<{
  enabled: boolean;
}> = ({ enabled }) => {
  const aui = useAui();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composingRef = useRef(false);
  const prefixTimeoutRef = useRef<number | null>(null);

  const cancelPendingNumberedPrefix = useCallback(() => {
    if (prefixTimeoutRef.current == null) return;
    window.clearTimeout(prefixTimeoutRef.current);
    prefixTimeoutRef.current = null;
  }, []);

  useEffect(() => cancelPendingNumberedPrefix, [cancelPendingNumberedPrefix]);

  const applyNumberedPrefix = useCallback(
    (textarea: HTMLTextAreaElement) => {
      if (composingRef.current) return;

      const cursor = textarea.selectionStart ?? textarea.value.length;
      const result = ensureNumberedPrefix(textarea.value, cursor);
      if (!result) return;

      // Mutate before any composed handler reads e.target.value.
      textarea.value = result.text;
      aui.composer.setText(result.text);
      requestAnimationFrame(() => {
        if (composingRef.current) return;
        textarea.setSelectionRange(result.cursor, result.cursor);
      });
    },
    [aui],
  );

  const scheduleNumberedPrefix = useCallback(
    (textarea: HTMLTextAreaElement) => {
      cancelPendingNumberedPrefix();
      prefixTimeoutRef.current = window.setTimeout(() => {
        prefixTimeoutRef.current = null;
        if (composingRef.current) return;
        applyNumberedPrefix(textarea);
      }, 0);
    },
    [applyNumberedPrefix, cancelPendingNumberedPrefix],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (isImeComposingEvent(event.nativeEvent)) {
        composingRef.current = true;
        cancelPendingNumberedPrefix();
        return;
      }
      if (!enabled) return;
      if (event.key !== "Enter" || !event.shiftKey) return;
      if (event.ctrlKey || event.metaKey) return;

      event.preventDefault();

      const textarea = event.currentTarget;
      const { text, cursor } = insertNumberedBreak(
        textarea.value,
        textarea.selectionStart,
        textarea.selectionEnd,
      );
      aui.composer.setText(text);
      requestAnimationFrame(() => {
        textarea.setSelectionRange(cursor, cursor);
      });
    },
    [aui, cancelPendingNumberedPrefix, enabled],
  );

  const handleChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      if (!enabled) return;
      if (composingRef.current || isImeComposingEvent(event.nativeEvent)) {
        composingRef.current = true;
        cancelPendingNumberedPrefix();
        return;
      }

      // Safari/macOS Pinyin can emit the first input before compositionstart.
      scheduleNumberedPrefix(event.currentTarget);
    },
    [cancelPendingNumberedPrefix, enabled, scheduleNumberedPrefix],
  );

  const handleCompositionStart = useCallback(() => {
    composingRef.current = true;
    cancelPendingNumberedPrefix();
  }, [cancelPendingNumberedPrefix]);

  const handleCompositionEnd = useCallback(
    (event: CompositionEvent<HTMLTextAreaElement>) => {
      composingRef.current = false;
      if (!enabled) return;
      scheduleNumberedPrefix(event.currentTarget);
    },
    [enabled, scheduleNumberedPrefix],
  );

  return (
    <div className="relative w-full">
      <NumberedComposerGhost textareaRef={textareaRef} enabled={enabled} />
      <ComposerPrimitive.Input
        ref={textareaRef}
        placeholder={enabled ? "" : "Message..."}
        className="aui-composer-input placeholder:text-muted-foreground/60 max-h-48 min-h-10 w-full resize-none bg-transparent px-2.5 py-1 text-base leading-6 outline-none"
        rows={1}
        autoFocus
        aria-label="Message input"
        onKeyDown={handleKeyDown}
        onChange={handleChange}
        onCompositionStart={handleCompositionStart}
        onCompositionUpdate={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
      />
    </div>
  );
};
