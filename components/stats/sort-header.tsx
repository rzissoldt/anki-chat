"use client";

import type { StatsOrder } from "@/lib/stats/types";
import { cn } from "@/lib/utils";

type SortHeaderProps = {
  label: string;
  active: boolean;
  order: StatsOrder;
  /** 1-based priority when multiple columns are active; omit when only one. */
  priority?: number;
  onClick: () => void;
  className?: string;
};

export function SortHeader({
  label,
  active,
  order,
  priority,
  onClick,
  className,
}: SortHeaderProps) {
  return (
    <th
      className={cn("px-3 py-2 text-left text-xs font-medium uppercase tracking-wide", className)}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "hover:text-foreground inline-flex items-center gap-1",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {label}
        {active ? (
          <span aria-hidden className="inline-flex items-center gap-0.5">
            <span>{order === "asc" ? "↑" : "↓"}</span>
            {priority != null ? (
              <span className="text-muted-foreground text-[0.65rem] font-normal normal-case">
                {priority}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
    </th>
  );
}
