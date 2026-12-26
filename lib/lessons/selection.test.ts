import { describe, expect, it } from "vitest";
import type { GrammarStructure, StructureFamily, StructureRole } from "@/lib/grammar/types";
import type { HskLevel } from "@/lib/hsk-level";
import {
  bulkSelectionForHskMax,
  defaultLessonTitle,
  familySelectionState,
  isCustomStructureSelection,
  resolveSelectedStructureIds,
  roleSelectionState,
  withResolvedSelection,
} from "@/lib/lessons/selection";
import { DEFAULT_LESSON_CONFIG } from "@/lib/lessons/types";

const structures: GrammarStructure[] = [
  {
    id: 1,
    hsk_level: 1,
    band_label: "1",
    pattern: "是字句",
    category: "句子的类型",
    subcategory: "特殊句型",
    detail: "是",
    role: "core",
    family: "shi_you",
  },
  {
    id: 2,
    hsk_level: 1,
    band_label: "1",
    pattern: "了",
    category: "动作的态",
    subcategory: "",
    detail: "了",
    role: "core",
    family: "aspect",
  },
  {
    id: 3,
    hsk_level: 3,
    band_label: "3",
    pattern: "把字句",
    category: "句子的类型",
    subcategory: "特殊句型",
    detail: "把",
    role: "focus",
    family: "ba",
  },
  {
    id: 7,
    hsk_level: 7,
    band_label: "7-9",
    pattern: "复合句",
    category: "语段（句群）",
    subcategory: "",
    detail: "复合",
    role: "focus",
    family: "discourse",
  },
];

describe("resolveSelectedStructureIds", () => {
  it("starts empty until roles or legacy HSK bands are enabled", () => {
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: true,
        enabledHskLevels: [],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [],
      }),
    ).toEqual([]);
  });

  it("keeps HSK-max idle until a role is enabled", () => {
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: true,
        enabledHskLevels: [1, 2, 3],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [],
      }),
    ).toEqual([]);
  });

  it("supports legacy HSK-band opt-out when role selection is off", () => {
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: false,
        enabledHskLevels: [1],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [],
      }),
    ).toEqual([1, 2]);
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: false,
        enabledHskLevels: [1],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [2],
      }),
    ).toEqual([1]);
  });

  it("maps catalog HSK 7–9 onto UI band 9 in legacy mode", () => {
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: false,
        enabledHskLevels: [9],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [],
      }),
    ).toEqual([7]);
  });

  it("selects by role + family with HSK max filter", () => {
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: true,
        enabledHskLevels: [1, 2, 3],
        enabledRoles: ["core", "focus"],
        enabledFamilies: ["shi_you", "aspect", "ba"],
        excludedStructureIds: [],
      }),
    ).toEqual([1, 2, 3]);

    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: true,
        enabledHskLevels: [1, 2],
        enabledRoles: ["core", "focus"],
        enabledFamilies: ["shi_you", "aspect", "ba"],
        excludedStructureIds: [],
      }),
    ).toEqual([1, 2]);
  });
});

describe("withResolvedSelection", () => {
  it("splits selected ids into frame and focus pools", () => {
    const next = withResolvedSelection(
      {
        ...DEFAULT_LESSON_CONFIG,
        enabledHskLevels: [1, 2, 3],
        enabledRoles: ["core", "focus"],
        enabledFamilies: ["shi_you", "ba"],
        excludedStructureIds: [],
      },
      structures,
    );
    expect(next.selectedStructureIds).toEqual([1, 3]);
    expect(next.selectedFrameIds).toEqual([1]);
    expect(next.selectedFocusIds).toEqual([3]);
  });

  it("drops exclusions that no longer belong to the selection", () => {
    const next = withResolvedSelection(
      {
        ...DEFAULT_LESSON_CONFIG,
        useRoleSelection: false,
        enabledHskLevels: [3],
        enabledRoles: [],
        enabledFamilies: [],
        excludedStructureIds: [2, 3],
      },
      structures,
    );
    expect(next.excludedStructureIds).toEqual([3]);
    expect(next.selectedStructureIds).toEqual([]);
  });
});

describe("defaultLessonTitle", () => {
  it("summarizes roles and selected count", () => {
    expect(
      defaultLessonTitle(
        {
          enabledRoles: ["core", "focus"],
          enabledHskLevels: [1, 2, 3],
          enabledFamilies: ["shi_you"],
        },
        4,
      ),
    ).toBe("Grundstrukturen + Komplexe Strukturen · HSK 3 · 4 Strukturen");
  });
});

describe("bulkSelectionForHskMax", () => {
  it("selects both roles and all families up to HSK max with no exclusions", () => {
    const bulk = bulkSelectionForHskMax(structures, 3);
    expect(bulk.enabledHskLevels).toEqual([1, 2, 3]);
    expect(bulk.enabledRoles).toEqual(["core", "focus"]);
    expect(bulk.enabledFamilies.sort()).toEqual(["aspect", "ba", "shi_you"]);
    expect(bulk.excludedStructureIds).toEqual([]);
    expect(
      resolveSelectedStructureIds(structures, {
        useRoleSelection: true,
        ...bulk,
      }),
    ).toEqual([1, 2, 3]);
  });

  it("includes families that are DEFAULT_OFF when bulk-selecting", () => {
    const withFixed: GrammarStructure[] = [
      ...structures,
      {
        id: 8,
        hsk_level: 2,
        band_label: "2",
        pattern: "一…就…",
        category: "固定格式",
        subcategory: "",
        detail: "一就",
        role: "focus",
        family: "fixed_pattern",
      },
    ];
    const bulk = bulkSelectionForHskMax(withFixed, 3);
    expect(bulk.enabledFamilies).toContain("fixed_pattern");
    expect(
      resolveSelectedStructureIds(withFixed, {
        useRoleSelection: true,
        ...bulk,
      }),
    ).toEqual([1, 2, 3, 8]);
  });
});

describe("isCustomStructureSelection", () => {
  it("is false for an exact bulk default", () => {
    const bulk = bulkSelectionForHskMax(structures, 3);
    expect(isCustomStructureSelection(bulk, structures)).toBe(false);
  });

  it("is true when exclusions or families diverge", () => {
    const bulk = bulkSelectionForHskMax(structures, 3);
    expect(isCustomStructureSelection({ ...bulk, excludedStructureIds: [2] }, structures)).toBe(
      true,
    );
    expect(
      isCustomStructureSelection(
        { ...bulk, enabledFamilies: bulk.enabledFamilies.filter((f) => f !== "ba") },
        structures,
      ),
    ).toBe(true);
  });
});

describe("familySelectionState / roleSelectionState", () => {
  it("reports all / none / partial for family parents", () => {
    const base = {
      enabledHskLevels: [1, 2, 3] as HskLevel[],
      enabledRoles: ["core"] as StructureRole[],
      enabledFamilies: ["shi_you", "aspect"] as StructureFamily[],
      excludedStructureIds: [] as number[],
    };
    expect(familySelectionState(structures, "core", "shi_you", { ...base })).toBe("all");
    expect(
      familySelectionState(structures, "core", "shi_you", {
        ...base,
        excludedStructureIds: [1],
      }),
    ).toBe("none");
    expect(
      familySelectionState(structures, "core", "aspect", {
        ...base,
        excludedStructureIds: [],
      }),
    ).toBe("all");
  });

  it("reports partial when siblings are excluded within an enabled family", () => {
    const multi: GrammarStructure[] = [
      structures[0]!,
      {
        id: 11,
        hsk_level: 1,
        band_label: "1",
        pattern: "有字句",
        category: "句子的类型",
        subcategory: "特殊句型",
        detail: "有",
        role: "core",
        family: "shi_you",
      },
    ];
    expect(
      familySelectionState(multi, "core", "shi_you", {
        enabledHskLevels: [1],
        enabledRoles: ["core"],
        enabledFamilies: ["shi_you"],
        excludedStructureIds: [11],
      }),
    ).toBe("partial");
    expect(
      roleSelectionState(multi, "core", {
        enabledHskLevels: [1],
        enabledRoles: ["core"],
        enabledFamilies: ["shi_you"],
        excludedStructureIds: [11],
      }),
    ).toBe("partial");
  });

  it("leaf-only selection: family enabled with all siblings excluded", () => {
    const multi: GrammarStructure[] = [
      structures[0]!,
      {
        id: 11,
        hsk_level: 1,
        band_label: "1",
        pattern: "有字句",
        category: "句子的类型",
        subcategory: "特殊句型",
        detail: "有",
        role: "core",
        family: "shi_you",
      },
    ];
    const config = {
      useRoleSelection: true,
      enabledHskLevels: [1] as HskLevel[],
      enabledRoles: ["core"] as StructureRole[],
      enabledFamilies: ["shi_you"] as StructureFamily[],
      excludedStructureIds: [11],
    };
    expect(resolveSelectedStructureIds(multi, { ...config })).toEqual([1]);
    expect(familySelectionState(multi, "core", "shi_you", config)).toBe("partial");
  });
});
