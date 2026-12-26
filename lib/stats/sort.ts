import type { StatsOrder } from "@/lib/stats/types";

export type StatsSortSpec<T extends string> = {
  key: T;
  order: StatsOrder;
};

/**
 * Cycle a column through the sort list by click order:
 * absent → append asc (next priority) → desc → remove (later columns shift up).
 */
export function applyColumnSort<T extends string>(
  specs: StatsSortSpec<T>[],
  key: T,
): StatsSortSpec<T>[] {
  const index = specs.findIndex((spec) => spec.key === key);
  if (index === -1) {
    return [...specs, { key, order: "asc" }];
  }
  const current = specs[index]!;
  if (current.order === "asc") {
    return specs.map((spec, i) => (i === index ? { ...spec, order: "desc" } : spec));
  }
  // desc → remove; remaining specs keep relative order (priorities shift up)
  return specs.filter((_, i) => i !== index);
}

export function primarySortSpec<T extends string>(
  specs: StatsSortSpec<T>[],
): StatsSortSpec<T> | undefined {
  return specs[0];
}

/** Stable multi-column sort: specs[0] is highest priority (first clicked). */
export function sortStatsRows<TRow, TKey extends string>(
  rows: TRow[],
  specs: StatsSortSpec<TKey>[],
  getValue: (row: TRow, key: TKey) => number | string | null | undefined,
): TRow[] {
  if (specs.length === 0) return rows;

  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      const aVal = getValue(a, spec.key);
      const bVal = getValue(b, spec.key);
      const cmp = compareSortValues(aVal, bVal);
      if (cmp !== 0) {
        return spec.order === "asc" ? cmp : -cmp;
      }
    }
    return 0;
  });
}

function compareSortValues(
  a: number | string | null | undefined,
  b: number | string | null | undefined,
): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}
