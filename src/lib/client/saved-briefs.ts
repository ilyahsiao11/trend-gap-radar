import { aiBriefStyleLabels, aiBriefStyles, type AiBriefStyle } from "../ai-brief-style";
import { parseAiBrief, validAiDigestDate, type AiBrief } from "../ai-content";
import { record } from "./validation";

export interface SavedBrief {
  brief: AiBrief;
  savedAt: string;
}

export type SavedBriefs = Partial<Record<AiBriefStyle, SavedBrief>>;

function validSavedBrief(value: unknown): value is SavedBrief {
  if (!record(value) || Object.keys(value).length !== 2 || typeof value.savedAt !== "string" || value.savedAt.length > 35
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value.savedAt)
    || !validAiDigestDate(value.savedAt.slice(0, 10)) || !Number.isFinite(Date.parse(value.savedAt))
    || !record(value.brief) || !parseAiBrief(value.brief)) return false;

  // The model parser normalizes whitespace. Keep accepted archive text verbatim, within bounded storage.
  return Object.values(value.brief).every(field => (Array.isArray(field) ? field : [field])
    .every(text => typeof text === "string" && text.length <= 500));
}

export function validSavedBriefs(value: unknown): value is SavedBriefs {
  return record(value) && Object.entries(value).every(([style, brief]) =>
    Object.hasOwn(aiBriefStyleLabels, style) && validSavedBrief(brief));
}

export function readSavedBriefs(value: unknown): SavedBriefs | undefined {
  if (!record(value)) return undefined;
  const savedBriefs: SavedBriefs = {};
  for (const style of aiBriefStyles) {
    const brief = value[style];
    if (validSavedBrief(brief)) savedBriefs[style] = brief;
  }
  return Object.keys(savedBriefs).length ? savedBriefs : undefined;
}
