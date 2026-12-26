"use client";

import { ScoreCell } from "@/components/stats/score-cell";
import { SortHeader } from "@/components/stats/sort-header";
import type { StatsSortSpec } from "@/lib/stats/sort";
import type { StructureStatItem, StructureStatsSort } from "@/lib/stats/types";

type StructureStatsTableProps = {
  rows: StructureStatItem[];
  sorts: StatsSortSpec<StructureStatsSort>[];
  onSort: (key: StructureStatsSort) => void;
  loading: boolean;
  error: string | null;
};

function sortMeta(
  sorts: StatsSortSpec<StructureStatsSort>[],
  key: StructureStatsSort,
): { active: boolean; order: "asc" | "desc"; priority?: number } {
  const index = sorts.findIndex((spec) => spec.key === key);
  if (index === -1) {
    return { active: false, order: "asc" };
  }
  return {
    active: true,
    order: sorts[index]!.order,
    priority: sorts.length > 1 ? index + 1 : undefined,
  };
}

export function StructureStatsTable({
  rows,
  sorts,
  onSort,
  loading,
  error,
}: StructureStatsTableProps) {
  if (error) {
    return (
      <p className="text-destructive px-4 py-8 text-sm" role="alert">
        {error}
      </p>
    );
  }

  if (loading && rows.length === 0) {
    return <p className="text-muted-foreground px-4 py-8 text-sm">Lade Struktur-Scores…</p>;
  }

  if (!loading && rows.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-8 text-sm">Keine Struktur-Scores gefunden.</p>
    );
  }

  const scoreMeta = sortMeta(sorts, "normalized_score");
  const nMeta = sortMeta(sorts, "evaluation_count");

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="bg-background sticky top-0">
          <tr className="border-border/60 border-b">
            <th className="text-muted-foreground w-[60%] px-3 py-2 text-left text-xs font-medium uppercase tracking-wide">
              Satzstruktur
            </th>
            <SortHeader
              label="Score"
              active={scoreMeta.active}
              order={scoreMeta.order}
              priority={scoreMeta.priority}
              onClick={() => onSort("normalized_score")}
              className="w-[25%]"
            />
            <SortHeader
              label="n"
              active={nMeta.active}
              order={nMeta.order}
              priority={nMeta.priority}
              onClick={() => onSort("evaluation_count")}
              className="w-[15%]"
            />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.grammar_point_id} className="border-border/40 hover:bg-muted/30 border-b">
              <td className="px-3 py-2.5">
                <div className="font-medium">{row.pattern}</div>
                {row.hint_de ? (
                  <div className="text-foreground/80 text-xs leading-snug">{row.hint_de}</div>
                ) : null}
                <div className="text-muted-foreground text-xs">
                  HSK {row.hsk_level}
                  {row.category_de || row.category ? ` · ${row.category_de || row.category}` : ""}
                </div>
              </td>
              <td className="px-3 py-2.5">
                <ScoreCell normalizedScore={row.normalized_score} />
              </td>
              <td className="text-muted-foreground px-3 py-2.5 font-mono text-xs tabular-nums">
                {row.evaluation_count}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
