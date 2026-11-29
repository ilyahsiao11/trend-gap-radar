import { normalizeSearchText } from "./literal-match";

export const wordListLimit = 12;
type WordList = { words: string[]; error?: string };
type WordStorage = Pick<Storage, "getItem" | "setItem">;

export function normalizeWord(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function createWordList(key: string, label: string) {
  function add(words: string[], raw: string): WordList {
    const word = normalizeWord(raw);
    if (!word) return { words, error: `请输入${label}。` };
    if (words.some(other => normalizeSearchText(other) === word.toLowerCase())) return { words, error: `该${label}已添加。` };
    if (words.length >= wordListLimit) return { words, error: `最多可添加 ${wordListLimit} 个${label}。` };
    return { words: [...words, word] };
  }

  function read(storage: Pick<Storage, "getItem">) {
    const raw = storage.getItem(key);
    if (!raw) return [];
    let data: unknown;
    try { data = JSON.parse(raw); } catch { return []; }
    if (!Array.isArray(data)) return [];
    let words: string[] = [];
    for (const item of data) {
      if (typeof item === "string") words = add(words, item).words;
      if (words.length === wordListLimit) break;
    }
    return words;
  }

  function write(storage: Pick<Storage, "setItem">, words: string[]) {
    storage.setItem(key, JSON.stringify(words));
  }

  function clear(confirmed: readonly string[], storage?: WordStorage) {
    let remaining: string[] = [];
    try {
      storage ??= window.localStorage;
      // Preserve words added in another tab before its storage event reaches this page.
      remaining = read(storage).filter(word => !confirmed.includes(word));
      write(storage, remaining);
      return { words: remaining, sessionOnly: false };
    } catch {
      return { words: remaining, sessionOnly: true };
    }
  }

  function edit(current: string[], word: string, action: "add" | "remove" | "toggle", sessionOnly: boolean,
    storage?: WordStorage): WordList & { sessionOnly: boolean } {
    let previous = current;
    try {
      storage ??= window.localStorage;
      if (!sessionOnly) previous = read(storage);
    } catch { sessionOnly = true; }
    const term = normalizeSearchText(word);
    const present = action === "toggle" && previous.some(value => normalizeSearchText(value) === term);
    const result = action === "remove" || present
      ? { words: previous.filter(value => normalizeSearchText(value) !== term) }
      : add(previous, word);
    if (!result.error && storage) {
      try {
        write(storage, result.words);
        sessionOnly = false;
      } catch { sessionOnly = true; }
    }
    return { ...result, sessionOnly };
  }

  return { key, add, read, write, clear, edit };
}
