import type { GrammarStructure, StructureFamily, StructureRole } from "@/lib/grammar/types";
import {
  DEFAULT_OFF_FAMILIES,
  STRUCTURE_FAMILY_LABELS_DE,
  STRUCTURE_ROLE_LABELS_DE,
} from "@/lib/grammar/types";
import { catalogHskToUiBand, formatHskLevel, type HskLevel } from "@/lib/hsk-level";
import type { LessonConfig } from "@/lib/lessons/types";

export function structuresForLevel(
  structures: readonly GrammarStructure[],
  level: HskLevel,
): GrammarStructure[] {
  return structures.filter((structure) => catalogHskToUiBand(structure.hsk_level) === level);
}

export function structuresForRole(
  structures: readonly GrammarStructure[],
  role: StructureRole,
): GrammarStructure[] {
  return structures.filter((structure) => structure.role === role);
}

export function structuresForFamily(
  structures: readonly GrammarStructure[],
  role: StructureRole,
  family: StructureFamily,
): GrammarStructure[] {
  return structures.filter((structure) => structure.role === role && structure.family === family);
}

/** Max catalog HSK for the lesson (UI band 9 → allow up to level 9). */
export function lessonMaxCatalogHsk(enabledHskLevels: readonly HskLevel[]): number | null {
  if (enabledHskLevels.length === 0) return null;
  return Math.max(...enabledHskLevels);
}

export function passesHskFilter(
  structure: GrammarStructure,
  enabledHskLevels: readonly HskLevel[],
  roleMode: boolean,
): boolean {
  if (enabledHskLevels.length === 0) return false;
  if (roleMode) {
    const max = lessonMaxCatalogHsk(enabledHskLevels);
    return max !== null && structure.hsk_level <= max;
  }
  const band = catalogHskToUiBand(structure.hsk_level);
  return band !== null && enabledHskLevels.includes(band);
}

export function resolveSelectedStructureIds(
  structures: readonly GrammarStructure[],
  config: Pick<
    LessonConfig,
    | "useRoleSelection"
    | "enabledHskLevels"
    | "enabledRoles"
    | "enabledFamilies"
    | "excludedStructureIds"
  >,
): number[] {
  const roleMode = config.useRoleSelection || config.enabledRoles.length > 0;
  if (roleMode) {
    if (config.enabledRoles.length === 0 || config.enabledHskLevels.length === 0) {
      return [];
    }
  } else if (config.enabledHskLevels.length === 0) {
    return [];
  }

  const enabledRoles = new Set(config.enabledRoles);
  const enabledFamilies = new Set(config.enabledFamilies);
  const excluded = new Set(config.excludedStructureIds);
  const ids: number[] = [];

  for (const structure of structures) {
    if (!passesHskFilter(structure, config.enabledHskLevels, roleMode)) continue;
    if (excluded.has(structure.id)) continue;

    if (roleMode) {
      if (!structure.role || !enabledRoles.has(structure.role)) continue;
      if (!structure.family || !enabledFamilies.has(structure.family)) continue;
    }

    ids.push(structure.id);
  }
  return ids;
}

/** @deprecated Prefer resolveSelectedStructureIds(config). Kept for older call sites. */
export function resolveSelectedStructureIdsLegacy(
  structures: readonly GrammarStructure[],
  enabledHskLevels: readonly HskLevel[],
  excludedStructureIds: readonly number[],
): number[] {
  return resolveSelectedStructureIds(structures, {
    useRoleSelection: false,
    enabledHskLevels: [...enabledHskLevels],
    enabledRoles: [],
    enabledFamilies: [],
    excludedStructureIds: [...excludedStructureIds],
  });
}

export function groupStructuresByHsk(
  structures: readonly GrammarStructure[],
): Map<HskLevel, GrammarStructure[]> {
  const groups = new Map<HskLevel, GrammarStructure[]>();
  for (const structure of structures) {
    const band = catalogHskToUiBand(structure.hsk_level);
    if (band === null) continue;
    const list = groups.get(band);
    if (list) list.push(structure);
    else groups.set(band, [structure]);
  }
  return groups;
}

export function familiesForRole(
  structures: readonly GrammarStructure[],
  role: StructureRole,
): StructureFamily[] {
  const seen = new Set<StructureFamily>();
  const order: StructureFamily[] = [];
  for (const structure of structures) {
    if (structure.role !== role || !structure.family) continue;
    if (seen.has(structure.family)) continue;
    seen.add(structure.family);
    order.push(structure.family);
  }
  return order;
}

/** Default families to enable when turning a role on (legacy / partial defaults). */
export function defaultFamiliesForRole(
  structures: readonly GrammarStructure[],
  role: StructureRole,
): StructureFamily[] {
  return familiesForRole(structures, role).filter((family) => !DEFAULT_OFF_FAMILIES.has(family));
}

export type TriSelectionState = "all" | "none" | "partial";

/** Structures within the lesson HSK-max filter (role-mode catalog ≤ max). */
export function structuresWithinHskMax(
  structures: readonly GrammarStructure[],
  enabledHskLevels: readonly HskLevel[],
): GrammarStructure[] {
  const max = lessonMaxCatalogHsk(enabledHskLevels);
  if (max === null) return [];
  return structures.filter((structure) => structure.hsk_level <= max);
}

/** All families present in the HSK-max scope (any role). */
export function allFamiliesInScope(
  structures: readonly GrammarStructure[],
  enabledHskLevels: readonly HskLevel[],
): StructureFamily[] {
  const scoped = structuresWithinHskMax(structures, enabledHskLevels);
  const seen = new Set<StructureFamily>();
  const order: StructureFamily[] = [];
  for (const structure of scoped) {
    if (!structure.family || seen.has(structure.family)) continue;
    seen.add(structure.family);
    order.push(structure.family);
  }
  return order;
}

/** Full inclusive selection for a chosen HSK maximum (both roles, all families). */
export function bulkSelectionForHskMax(
  structures: readonly GrammarStructure[],
  max: HskLevel,
): Pick<
  LessonConfig,
  "enabledHskLevels" | "enabledRoles" | "enabledFamilies" | "excludedStructureIds"
> {
  const enabledHskLevels = levelsUpToMax(max);
  return {
    enabledHskLevels,
    enabledRoles: ["core", "focus"],
    enabledFamilies: allFamiliesInScope(structures, enabledHskLevels),
    excludedStructureIds: [],
  };
}

function sameSortedStrings(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((value, index) => value === right[index]);
}

function sameSortedNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.every((value, index) => value === right[index]);
}

/**
 * True when the config differs from the simple "all structures up to HSK max" bulk default.
 * Used to auto-open Erweiterte Optionen when editing a customized lesson.
 */
export function isCustomStructureSelection(
  config: Pick<
    LessonConfig,
    "enabledHskLevels" | "enabledRoles" | "enabledFamilies" | "excludedStructureIds"
  >,
  structures: readonly GrammarStructure[],
): boolean {
  const max = lessonMaxCatalogHsk(config.enabledHskLevels);
  if (max === null) return false;
  const uiMax = (max >= 7 ? 9 : max) as HskLevel;
  const bulk = bulkSelectionForHskMax(structures, uiMax);
  if (!sameSortedNumbers(config.enabledHskLevels, bulk.enabledHskLevels)) return true;
  if (!sameSortedStrings(config.enabledRoles, bulk.enabledRoles)) return true;
  if (!sameSortedStrings(config.enabledFamilies, bulk.enabledFamilies)) return true;
  if (config.excludedStructureIds.length > 0) return true;
  return false;
}

export function familySelectionState(
  structures: readonly GrammarStructure[],
  role: StructureRole,
  family: StructureFamily,
  config: Pick<
    LessonConfig,
    "enabledHskLevels" | "enabledRoles" | "enabledFamilies" | "excludedStructureIds"
  >,
): TriSelectionState {
  const scoped = structuresWithinHskMax(structures, config.enabledHskLevels);
  const familyStructures = structuresForFamily(scoped, role, family);
  if (familyStructures.length === 0) return "none";

  const roleEnabled = config.enabledRoles.includes(role);
  const familyEnabled = config.enabledFamilies.includes(family);
  if (!roleEnabled || !familyEnabled) return "none";

  const excluded = new Set(config.excludedStructureIds);
  const selectedCount = familyStructures.filter((s) => !excluded.has(s.id)).length;
  if (selectedCount === 0) return "none";
  if (selectedCount === familyStructures.length) return "all";
  return "partial";
}

export function roleSelectionState(
  structures: readonly GrammarStructure[],
  role: StructureRole,
  config: Pick<
    LessonConfig,
    "enabledHskLevels" | "enabledRoles" | "enabledFamilies" | "excludedStructureIds"
  >,
): TriSelectionState {
  const scoped = structuresWithinHskMax(structures, config.enabledHskLevels);
  const roleStructures = scoped.filter((s) => s.role === role);
  if (roleStructures.length === 0) return "none";
  if (!config.enabledRoles.includes(role)) return "none";

  const enabledFamilies = new Set(config.enabledFamilies);
  const excluded = new Set(config.excludedStructureIds);
  const selectedCount = roleStructures.filter(
    (s) => s.family && enabledFamilies.has(s.family) && !excluded.has(s.id),
  ).length;
  if (selectedCount === 0) return "none";
  if (selectedCount === roleStructures.length) return "all";
  return "partial";
}

export function defaultLessonTitle(
  config: Pick<LessonConfig, "enabledRoles" | "enabledHskLevels" | "enabledFamilies">,
  selectedCount: number,
): string {
  if (selectedCount === 0) return "New Lesson";

  if (config.enabledRoles.length > 0) {
    const roleLabels = config.enabledRoles.map((role) => STRUCTURE_ROLE_LABELS_DE[role]);
    const max = lessonMaxCatalogHsk(config.enabledHskLevels);
    const hskPart =
      max !== null ? ` · ${formatHskLevel(max === 9 || max >= 7 ? 9 : (max as HskLevel))}` : "";
    return `${roleLabels.join(" + ")}${hskPart} · ${selectedCount} Strukturen`;
  }

  if (config.enabledHskLevels.length === 0) return "New Lesson";
  const labels = [...config.enabledHskLevels]
    .sort((a, b) => a - b)
    .map((level) => formatHskLevel(level))
    .join(", ");
  return `${labels} · ${selectedCount} Strukturen`;
}

export function withResolvedSelection(
  config: LessonConfig,
  structures: readonly GrammarStructure[],
): LessonConfig {
  const roleMode = config.useRoleSelection || config.enabledRoles.length > 0;
  const excluded = config.excludedStructureIds.filter((id) => {
    const structure = structures.find((item) => item.id === id);
    if (!structure) return false;
    if (!passesHskFilter(structure, config.enabledHskLevels, roleMode)) return false;
    if (roleMode) {
      if (!structure.role || !config.enabledRoles.includes(structure.role)) return false;
      if (!structure.family || !config.enabledFamilies.includes(structure.family)) return false;
    }
    return true;
  });

  const selectedStructureIds = resolveSelectedStructureIds(structures, {
    ...config,
    excludedStructureIds: excluded,
  });
  const selectedSet = new Set(selectedStructureIds);
  const selectedFrameIds: number[] = [];
  const selectedFocusIds: number[] = [];
  for (const structure of structures) {
    if (!selectedSet.has(structure.id)) continue;
    if (structure.role === "core") selectedFrameIds.push(structure.id);
    else if (structure.role === "focus") selectedFocusIds.push(structure.id);
  }

  return {
    ...config,
    excludedStructureIds: excluded,
    selectedStructureIds,
    selectedFrameIds,
    selectedFocusIds,
  };
}

export function levelsUpToMax(max: HskLevel): HskLevel[] {
  const all: HskLevel[] = [1, 2, 3, 4, 5, 6, 9];
  return all.filter((level) => level <= max);
}

export { STRUCTURE_FAMILY_LABELS_DE, STRUCTURE_ROLE_LABELS_DE };
