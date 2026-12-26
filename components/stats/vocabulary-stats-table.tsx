"use client";

import { ScoreCell } from "@/components/stats/score-cell";
import { SortHeader } from "@/components/stats/sort-header";
import type { StatsSortSpec } from "@/lib/stats/sort";
import type { VocabularyStatItem, VocabularyStatsSort } from "@/lib/stats/types";

type VocabularyStatsTableProps = {
  rows: VocabularyStatItem[];
  sorts: StatsSortSpec<VocabularyStatsSort>[];
  onSort: (key: VocabularyStatsSort) => void;
  loading: boolean;
  error: string | null;
};

function sortMeta(
  sorts: StatsSortSpec<VocabularyStatsSort>[],
  key: VocabularyStatsSort,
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

export function VocabularyStatsTable({
  rows,
  sorts,
  onSort,
  loading,
  error,
}: VocabularyStatsTableProps) {
  if (error) {
    return (
      <p className="text-destructive px-4 py-8 text-sm" role="alert">
        {error}
      </p>
    );
  }

  if (loading && rows.length === 0) {
    return <p className="text-muted-foreground px-4 py-8 text-sm">Lade Vokabel-Scores…</p>;
  }

  if (!loading && rows.length === 0) {
    return (
      <p className="text-muted-foreground px-4 py-8 text-sm">Keine Vokabel-Scores gefunden.</p>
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
              Vokabel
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
            <tr
              key={row.word_id != null ? `id:${row.word_id}` : `surface:${row.word}`}
              className="border-border/40 hover:bg-muted/30 border-b"
            >
              <td className="px-3 py-2.5">
                <div className="font-medium" lang="zh">
                  {row.word}
                </div>
                {row.pinyin ? (
                  <div className="text-muted-foreground text-xs">{row.pinyin}</div>
                ) : null}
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
