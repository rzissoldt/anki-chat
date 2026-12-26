"use client";

import { SentenceLengthSlider } from "@/components/lessons/sentence-length-slider";
import { StructurePicker } from "@/components/lessons/structure-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchGrammarStructures } from "@/lib/grammar/client";
import type { GrammarStructure, StructureFamily, StructureRole } from "@/lib/grammar/types";
import type { ChineseScript } from "@/lib/dictionary/script-convert";
import { type HskLevel } from "@/lib/hsk-level";
import {
  bulkSelectionForHskMax,
  defaultLessonTitle,
  familiesForRole,
  isCustomStructureSelection,
  levelsUpToMax,
  structuresWithinHskMax,
  withResolvedSelection,
} from "@/lib/lessons/selection";
import { DEFAULT_LESSON_CONFIG, type LessonConfig } from "@/lib/lessons/types";
import { useEffect, useMemo, useState } from "react";

type LessonDialogProps = {
  open: boolean;
  mode: "create" | "edit";
  initialConfig?: LessonConfig;
  initialTitle?: string;
  onOpenChange: (open: boolean) => void;
  onSave: (input: { title: string; config: LessonConfig }) => void;
};

export function LessonDialog({
  open,
  mode,
  initialConfig,
  initialTitle,
  onOpenChange,
  onSave,
}: LessonDialogProps) {
  const [config, setConfig] = useState<LessonConfig>(initialConfig ?? DEFAULT_LESSON_CONFIG);
  const [title, setTitle] = useState(initialTitle ?? "");
  const [structures, setStructures] = useState<GrammarStructure[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const nextConfig = initialConfig ?? DEFAULT_LESSON_CONFIG;
    setConfig(nextConfig);
    setTitle(initialTitle ?? "");
    setError(null);
    setAdvancedOpen(false);

    const controller = new AbortController();
    setLoading(true);
    void fetchGrammarStructures({}, controller.signal)
      .then((response) => {
        const loaded = response.structures ?? [];
        setStructures(loaded);
        if (isCustomStructureSelection(nextConfig, loaded)) {
          setAdvancedOpen(true);
        }
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setStructures([]);
        setError(
          caught instanceof Error
            ? caught.message
            : "Grammatikstrukturen konnten nicht geladen werden.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, initialConfig, initialTitle]);

  const resolved = useMemo(() => withResolvedSelection(config, structures), [config, structures]);
  const canSave = resolved.selectedStructureIds.length > 0 && !loading && !error;

  const generatedTitle = defaultLessonTitle(resolved, resolved.selectedStructureIds.length);

  const handleMaxHskChange = (max: HskLevel | null) => {
    setConfig((current) => {
      if (max === null) {
        return {
          ...current,
          enabledHskLevels: [],
          enabledRoles: [],
          enabledFamilies: [],
          excludedStructureIds: [],
        };
      }
      if (!advancedOpen) {
        return {
          ...current,
          ...bulkSelectionForHskMax(structures, max),
        };
      }
      return {
        ...current,
        enabledHskLevels: levelsUpToMax(max),
      };
    });
  };

  const handleToggleRole = (role: StructureRole, enabled: boolean) => {
    setConfig((current) => {
      const enabledRoles = enabled
        ? [...new Set([...current.enabledRoles, role])]
        : current.enabledRoles.filter((item) => item !== role);

      const scoped = structuresWithinHskMax(structures, current.enabledHskLevels);
      let enabledFamilies = [...current.enabledFamilies];
      let excludedStructureIds = [...current.excludedStructureIds];

      if (enabled) {
        const roleFamilies = familiesForRole(scoped, role);
        enabledFamilies = [...new Set([...enabledFamilies, ...roleFamilies])];
        const roleIds = new Set(scoped.filter((s) => s.role === role).map((s) => s.id));
        excludedStructureIds = excludedStructureIds.filter((id) => !roleIds.has(id));
      } else {
        const roleFamilies = new Set(
          structures.filter((s) => s.role === role && s.family).map((s) => s.family!),
        );
        const otherRole = role === "core" ? "focus" : "core";
        const keepFromOther = new Set(
          structures
            .filter((s) => s.role === otherRole && s.family && enabledRoles.includes(otherRole))
            .map((s) => s.family!),
        );
        enabledFamilies = enabledFamilies.filter(
          (family) => !roleFamilies.has(family) || keepFromOther.has(family),
        );
      }

      return { ...current, enabledRoles, enabledFamilies, excludedStructureIds };
    });
  };

  const handleToggleFamily = (role: StructureRole, family: StructureFamily, enabled: boolean) => {
    setConfig((current) => {
      const roleWasEnabled = current.enabledRoles.includes(role);
      const enabledFamilies = enabled
        ? [...new Set([...current.enabledFamilies, family])]
        : current.enabledFamilies.filter((item) => item !== family);
      const enabledRoles = enabled
        ? [...new Set([...current.enabledRoles, role])]
        : current.enabledRoles;

      const scoped = structuresWithinHskMax(structures, current.enabledHskLevels);
      const familyIds = new Set(
        scoped.filter((s) => s.role === role && s.family === family).map((s) => s.id),
      );
      const excluded = new Set(current.excludedStructureIds);
      if (enabled) {
        for (const familyId of familyIds) excluded.delete(familyId);
        // Shared family names across roles: newly enabling a role via one family
        // must not auto-select other families already kept for the other role.
        if (!roleWasEnabled) {
          for (const structure of scoped) {
            if (structure.role !== role) continue;
            if (structure.family === family) continue;
            excluded.add(structure.id);
          }
        }
      }
      return {
        ...current,
        enabledRoles,
        enabledFamilies,
        excludedStructureIds: [...excluded],
      };
    });
  };

  const handleToggleStructure = (id: number, selected: boolean) => {
    setConfig((current) => {
      const structure = structures.find((item) => item.id === id);
      if (!structure || !structure.role || !structure.family) {
        const excluded = new Set(current.excludedStructureIds);
        if (selected) excluded.delete(id);
        else excluded.add(id);
        return { ...current, excludedStructureIds: [...excluded] };
      }

      if (!selected) {
        const excluded = new Set(current.excludedStructureIds);
        excluded.add(id);
        return { ...current, excludedStructureIds: [...excluded] };
      }

      const roleWasEnabled = current.enabledRoles.includes(structure.role);
      const familyWasEnabled = roleWasEnabled && current.enabledFamilies.includes(structure.family);
      const enabledRoles = [...new Set([...current.enabledRoles, structure.role])];
      const enabledFamilies = [...new Set([...current.enabledFamilies, structure.family])];
      const scoped = structuresWithinHskMax(structures, current.enabledHskLevels);
      const excluded = new Set(current.excludedStructureIds);

      if (!roleWasEnabled) {
        // Newly enabling a role via a leaf: only this structure under the role.
        for (const item of scoped) {
          if (item.role !== structure.role) continue;
          if (item.id === id) excluded.delete(item.id);
          else excluded.add(item.id);
        }
      } else if (!familyWasEnabled) {
        // Family newly enabled via a leaf: start with only this leaf in the family.
        for (const sibling of scoped) {
          if (sibling.role !== structure.role || sibling.family !== structure.family) {
            continue;
          }
          if (sibling.id === id) excluded.delete(sibling.id);
          else excluded.add(sibling.id);
        }
      } else {
        // Family already active: add this leaf without deselecting siblings.
        excluded.delete(id);
      }

      return {
        ...current,
        enabledRoles,
        enabledFamilies,
        excludedStructureIds: [...excluded],
      };
    });
  };

  const handleSave = () => {
    if (!canSave) return;
    onSave({
      title: title.trim() || generatedTitle,
      config: resolved,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-full max-w-[calc(100%-2rem)] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "New Lesson" : "Lesson bearbeiten"}</DialogTitle>
          <DialogDescription>
            Wähle ein HSK-Maximum. Unter Erweiterte Optionen kannst du Grammatikstrukturen feiner
            einschränken.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted-foreground text-xs">Titel</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={generatedTitle}
              className="border-border/60 bg-background h-8 rounded-md border px-2.5 text-sm outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <fieldset
              className="border-border/60 text-muted-foreground flex items-center rounded-md border p-0.5 text-sm"
              aria-label="Chinese character set"
            >
              {(["simplified", "traditional"] as const).map((script) => (
                <label key={script} className="cursor-pointer">
                  <input
                    type="radio"
                    name="lesson-chinese-script"
                    value={script}
                    checked={config.chineseScript === script}
                    onChange={() =>
                      setConfig((current) => ({
                        ...current,
                        chineseScript: script as ChineseScript,
                      }))
                    }
                    className="peer sr-only"
                  />
                  <span className="hover:text-foreground peer-checked:bg-accent peer-checked:text-foreground flex size-6 items-center justify-center rounded-sm">
                    {script === "simplified" ? "简" : "繁"}
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={config.showPinyin}
                onChange={(event) =>
                  setConfig((current) => ({ ...current, showPinyin: event.target.checked }))
                }
                className="border-border/60 accent-foreground size-3.5 rounded-sm"
              />
              <span>拼音</span>
            </label>
            <label className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={config.showGrammarTips}
                onChange={(event) =>
                  setConfig((current) => ({ ...current, showGrammarTips: event.target.checked }))
                }
                className="border-border/60 accent-foreground size-3.5 rounded-sm"
              />
              <span>语法</span>
            </label>
            <label className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={config.useAnkiVocab}
                onChange={(event) =>
                  setConfig((current) => ({ ...current, useAnkiVocab: event.target.checked }))
                }
                className="border-border/60 accent-foreground size-3.5 rounded-sm"
              />
              <span>Anki-Vokabeln</span>
            </label>
          </div>

          <SentenceLengthSlider
            value={config.sentenceLength}
            onChange={(sentenceLength) => setConfig((current) => ({ ...current, sentenceLength }))}
          />

          {loading ? (
            <p className="text-muted-foreground text-sm">Lade Grammatikstrukturen…</p>
          ) : error ? (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          ) : (
            <StructurePicker
              structures={structures}
              enabledHskLevels={config.enabledHskLevels}
              enabledRoles={config.enabledRoles}
              enabledFamilies={config.enabledFamilies}
              excludedStructureIds={config.excludedStructureIds}
              selectedCount={resolved.selectedStructureIds.length}
              advancedOpen={advancedOpen}
              onAdvancedOpenChange={setAdvancedOpen}
              onMaxHskChange={handleMaxHskChange}
              onToggleRole={handleToggleRole}
              onToggleFamily={handleToggleFamily}
              onToggleStructure={handleToggleStructure}
            />
          )}
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button type="button" onClick={handleSave} disabled={!canSave}>
            {mode === "create" ? "Lesson starten" : "Speichern"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
