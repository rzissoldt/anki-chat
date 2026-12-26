"use client";

import { ThinkingBrain } from "@/components/assistant/thinking-brain";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { useAuiState } from "@assistant-ui/react";
import { useState, type CSSProperties, type FC } from "react";

const ANIMATION_DURATION = 200;

export const Reasoning: FC = () => {
  const part = useAuiState((s) => {
    if (s.part.type !== "reasoning") return null;
    return s.part;
  });
  const text = part?.text ?? "";
  const running = part?.status?.type === "running";
  const [open, setOpen] = useState(false);

  if (!text.trim()) return null;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mb-1 w-full"
      style={
        {
          "--animation-duration": `${ANIMATION_DURATION}ms`,
        } as CSSProperties
      }
    >
      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground flex w-fit origin-left items-center gap-2 py-1.5 text-sm transition-[color,scale] active:scale-[0.98]">
        <ThinkingBrain running={running} />
        <span
          className={cn(
            "inline-block text-start leading-none",
            running && "shimmer motion-reduce:animate-none",
          )}
        >
          Thinking
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent
        className={cn(
          "relative max-h-64 overflow-auto text-sm outline-none",
          "group/collapsible-content ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:animate-none",
          "data-closed:animate-collapsible-up",
          "data-open:animate-collapsible-down",
          "data-closed:fill-mode-forwards",
          "data-closed:pointer-events-none",
          "[--tw-duration:var(--animation-duration)]",
        )}
      >
        <div
          className={cn(
            "ps-6 pt-1 pb-2 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:animate-none",
            "group-data-open/collapsible-content:animate-in group-data-open/collapsible-content:fade-in-0 group-data-open/collapsible-content:blur-in-[2px] group-data-open/collapsible-content:slide-in-from-top-1",
            "group-data-closed/collapsible-content:animate-out group-data-closed/collapsible-content:fade-out-0 group-data-closed/collapsible-content:blur-out-[2px] group-data-closed/collapsible-content:slide-out-to-top-1",
            "group-data-closed/collapsible-content:animation-duration-(--animation-duration) group-data-open/collapsible-content:animation-duration-(--animation-duration)",
          )}
        >
          <pre className="text-muted-foreground font-mono text-xs leading-relaxed whitespace-pre-wrap">
            {text}
          </pre>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
