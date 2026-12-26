"use client";

import { cn } from "@/lib/utils";
import { BrainIcon } from "lucide-react";
import type { FC } from "react";

/** Unicode escapes so glyphs stay Chinese even if tooling mangles source encoding. */
const THINKING_GLYPHS = ["\u601d", "\u8003", "\u60f3", "\u8bed"] as const;

type ThinkingBrainProps = {
  running?: boolean;
};

export const ThinkingBrain: FC<ThinkingBrainProps> = ({ running = false }) => {
  return (
    <span className="relative isolate inline-flex size-4 shrink-0 overflow-visible">
      <BrainIcon
        className={cn("size-4", running && "animate-brain-think motion-reduce:animate-none")}
      />
      {running ? (
        <span
          aria-hidden
          className="thinking-glyph-stage pointer-events-none absolute inset-x-1/2 top-0 h-8 w-10 -translate-x-1/2 -translate-y-1/2 overflow-visible motion-reduce:hidden"
        >
          {THINKING_GLYPHS.map((ch, i) => (
            <span key={i} className={`thinking-glyph thinking-glyph-${i}`}>
              {ch}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
};
