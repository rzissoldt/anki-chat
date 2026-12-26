import { describe, expect, it } from "vitest";
import {
  applyColumnSort,
  primarySortSpec,
  sortStatsRows,
  type StatsSortSpec,
} from "@/lib/stats/sort";
import type { VocabularyStatsSort } from "@/lib/stats/types";

type Row = {
  id: string;
  normalized_score: number;
  evaluation_count: number;
};

const rows: Row[] = [
  { id: "a", normalized_score: 0.5, evaluation_count: 10 },
  { id: "b", normalized_score: 0.5, evaluation_count: 2 },
  { id: "c", normalized_score: 0.8, evaluation_count: 5 },
  { id: "d", normalized_score: 0.2, evaluation_count: 5 },
];

function getValue(row: Row, key: VocabularyStatsSort): number {
  return row[key];
}

describe("applyColumnSort", () => {
  it("appends a new column ascending (click order = priority)", () => {
    expect(applyColumnSort([], "normalized_score")).toEqual([
      { key: "normalized_score", order: "asc" },
    ]);
    expect(
      applyColumnSort([{ key: "normalized_score", order: "asc" }], "evaluation_count"),
    ).toEqual([
      { key: "normalized_score", order: "asc" },
      { key: "evaluation_count", order: "asc" },
    ]);
  });

  it("lets n become priority 1 when clicked before score", () => {
    const afterN = applyColumnSort([], "evaluation_count");
    expect(afterN).toEqual([{ key: "evaluation_count", order: "asc" }]);
    expect(applyColumnSort(afterN, "normalized_score")).toEqual([
      { key: "evaluation_count", order: "asc" },
      { key: "normalized_score", order: "asc" },
    ]);
  });

  it("cycles asc → desc → remove", () => {
    const specs: StatsSortSpec<VocabularyStatsSort>[] = [
      { key: "normalized_score", order: "asc" },
      { key: "evaluation_count", order: "asc" },
    ];
    const desc = applyColumnSort(specs, "evaluation_count");
    expect(desc).toEqual([
      { key: "normalized_score", order: "asc" },
      { key: "evaluation_count", order: "desc" },
    ]);
    expect(applyColumnSort(desc, "evaluation_count")).toEqual([
      { key: "normalized_score", order: "asc" },
    ]);
  });

  it("shifts remaining priorities up when primary is removed", () => {
    const specs: StatsSortSpec<VocabularyStatsSort>[] = [
      { key: "normalized_score", order: "desc" },
      { key: "evaluation_count", order: "asc" },
    ];
    expect(applyColumnSort(specs, "normalized_score")).toEqual([
      { key: "evaluation_count", order: "asc" },
    ]);
  });

  it("preserves position when toggling an earlier column to desc", () => {
    const specs: StatsSortSpec<VocabularyStatsSort>[] = [
      { key: "normalized_score", order: "asc" },
      { key: "evaluation_count", order: "desc" },
    ];
    expect(applyColumnSort(specs, "normalized_score")).toEqual([
      { key: "normalized_score", order: "desc" },
      { key: "evaluation_count", order: "desc" },
    ]);
  });
});

describe("primarySortSpec", () => {
  it("returns the first spec", () => {
    expect(
      primarySortSpec([
        { key: "normalized_score" as const, order: "asc" as const },
        { key: "evaluation_count" as const, order: "desc" as const },
      ]),
    ).toEqual({ key: "normalized_score", order: "asc" });
  });

  it("returns undefined for empty specs", () => {
    expect(primarySortSpec([])).toBeUndefined();
  });
});

describe("sortStatsRows", () => {
  it("sorts by primary then secondary (score then n)", () => {
    const sorted = sortStatsRows(
      rows,
      [
        { key: "normalized_score", order: "asc" },
        { key: "evaluation_count", order: "asc" },
      ],
      getValue,
    );
    expect(sorted.map((r) => r.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("sorts by primary then secondary (n then score)", () => {
    const sorted = sortStatsRows(
      rows,
      [
        { key: "evaluation_count", order: "asc" },
        { key: "normalized_score", order: "asc" },
      ],
      getValue,
    );
    expect(sorted.map((r) => r.id)).toEqual(["b", "d", "c", "a"]);
  });

  it("respects descending order", () => {
    const sorted = sortStatsRows(rows, [{ key: "normalized_score", order: "desc" }], getValue);
    expect(sorted.map((r) => r.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("returns rows unchanged when specs are empty", () => {
    const sorted = sortStatsRows(rows, [], getValue);
    expect(sorted).toBe(rows);
  });
});
