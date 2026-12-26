"use client";

import { StatsToolbar, type StatsSection } from "@/components/stats/stats-toolbar";
import { StructureStatsTable } from "@/components/stats/structure-stats-table";
import { VocabularyStatsTable } from "@/components/stats/vocabulary-stats-table";
import type { ChineseScript } from "@/lib/dictionary/script-convert";
import { DEFAULT_HSK_LEVEL, type HskLevel } from "@/lib/hsk-level";
import { fetchStructureStats, fetchVocabularyStats } from "@/lib/stats/client";
import { filterStructureRows, filterVocabularyRows } from "@/lib/stats/filter";
import {
  applyColumnSort,
  primarySortSpec,
  sortStatsRows,
  type StatsSortSpec,
} from "@/lib/stats/sort";
import type {
  PracticeStatsMode,
  StructureStatItem,
  StructureStatsSort,
  VocabularyStatItem,
  VocabularyStatsSort,
} from "@/lib/stats/types";
import { useCallback, useEffect, useMemo, useState } from "react";

const DEFAULT_LIMIT = 1000;

/** Fetch fallback when no column sort is active (does not show as UI priority). */
const FETCH_FALLBACK_SORT: StatsSortSpec<"normalized_score"> = {
  key: "normalized_score",
  order: "asc",
};

function vocabularySortValue(row: VocabularyStatItem, key: VocabularyStatsSort): number {
  return row[key];
}

function structureSortValue(row: StructureStatItem, key: StructureStatsSort): number {
  return row[key];
}

type StatsPanelProps = {
  chineseScript: ChineseScript;
  onChineseScriptChange: (script: ChineseScript) => void;
};

export function StatsPanel({ chineseScript, onChineseScriptChange }: StatsPanelProps) {
  const [section, setSection] = useState<StatsSection>("vocabulary");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<PracticeStatsMode>("all");
  const [onlyKnown, setOnlyKnown] = useState(false);
  const [maxHskLevel, setMaxHskLevel] = useState<HskLevel>(DEFAULT_HSK_LEVEL);

  // Empty until the user clicks a column — click order defines priority.
  const [vocabSorts, setVocabSorts] = useState<StatsSortSpec<VocabularyStatsSort>[]>([]);
  const [structSorts, setStructSorts] = useState<StatsSortSpec<StructureStatsSort>[]>([]);

  const vocabPrimary = primarySortSpec(vocabSorts) ?? FETCH_FALLBACK_SORT;
  const structPrimary = primarySortSpec(structSorts) ?? FETCH_FALLBACK_SORT;

  const [vocabRows, setVocabRows] = useState<VocabularyStatItem[]>([]);
  const [structRows, setStructRows] = useState<StructureStatItem[]>([]);
  const [vocabLoading, setVocabLoading] = useState(false);
  const [structLoading, setStructLoading] = useState(false);
  const [vocabError, setVocabError] = useState<string | null>(null);
  const [structError, setStructError] = useState<string | null>(null);

  useEffect(() => {
    if (section !== "vocabulary") return;
    const controller = new AbortController();
    setVocabLoading(true);
    setVocabError(null);
    void fetchVocabularyStats(
      {
        mode,
        only_known: onlyKnown,
        sort: vocabPrimary.key,
        order: vocabPrimary.order,
        limit: DEFAULT_LIMIT,
        script: chineseScript,
      },
      controller.signal,
    )
      .then((response) => {
        setVocabRows(response.words);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : "Vokabel-Scores konnten nicht geladen werden.";
        setVocabError(message);
        setVocabRows([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setVocabLoading(false);
      });
    return () => controller.abort();
  }, [section, mode, onlyKnown, vocabPrimary.key, vocabPrimary.order, chineseScript]);

  useEffect(() => {
    if (section !== "structures") return;
    const controller = new AbortController();
    setStructLoading(true);
    setStructError(null);
    void fetchStructureStats(
      {
        mode,
        max_hsk_level: maxHskLevel,
        sort: structPrimary.key,
        order: structPrimary.order,
        limit: DEFAULT_LIMIT,
      },
      controller.signal,
    )
      .then((response) => {
        setStructRows(response.structures);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error ? error.message : "Struktur-Scores konnten nicht geladen werden.";
        setStructError(message);
        setStructRows([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setStructLoading(false);
      });
    return () => controller.abort();
  }, [section, mode, maxHskLevel, structPrimary.key, structPrimary.order]);

  const filteredVocab = useMemo(() => {
    const filtered = filterVocabularyRows(vocabRows, search);
    return sortStatsRows(filtered, vocabSorts, vocabularySortValue);
  }, [vocabRows, search, vocabSorts]);

  const filteredStruct = useMemo(() => {
    const filtered = filterStructureRows(structRows, search);
    return sortStatsRows(filtered, structSorts, structureSortValue);
  }, [structRows, search, structSorts]);

  const handleVocabSort = useCallback((key: VocabularyStatsSort) => {
    setVocabSorts((prev) => applyColumnSort(prev, key));
  }, []);

  const handleStructSort = useCallback((key: StructureStatsSort) => {
    setStructSorts((prev) => applyColumnSort(prev, key));
  }, []);

  const handleSectionChange = useCallback((next: StatsSection) => {
    setSection(next);
    setSearch("");
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StatsToolbar
        section={section}
        onSectionChange={handleSectionChange}
        search={search}
        onSearchChange={setSearch}
        mode={mode}
        onModeChange={setMode}
        onlyKnown={onlyKnown}
        onOnlyKnownChange={setOnlyKnown}
        maxHskLevel={maxHskLevel}
        onMaxHskLevelChange={setMaxHskLevel}
        chineseScript={chineseScript}
        onChineseScriptChange={onChineseScriptChange}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {section === "vocabulary" ? (
          <VocabularyStatsTable
            rows={filteredVocab}
            sorts={vocabSorts}
            onSort={handleVocabSort}
            loading={vocabLoading}
            error={vocabError}
          />
        ) : (
          <StructureStatsTable
            rows={filteredStruct}
            sorts={structSorts}
            onSort={handleStructSort}
            loading={structLoading}
            error={structError}
          />
        )}
      </div>
    </div>
  );
}
