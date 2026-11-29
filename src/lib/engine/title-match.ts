// These forms only affect title comparison. SourceItem.title is kept intact.
const wrapperPrefix = /^(?:["“‘「『]\s*)?(?:(?:show|ask|launch|tell)\s+hn\s*:\s*|[\[【]\s*(?:快讯|独家|实测|突发|重磅|最新|官方)\s*[\]】]\s*[:\-]?\s*|(?:快讯|独家|实测|突发|重磅|最新|官方)\s*:\s*|(?:如何|怎么|怎样)(?:评价|看待)\s*[:\-]?\s*)/iu;
const standardDashes = /[‐‑‒–—―−]/gu;
const tokens = /\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{M}])+[+#]*|\p{N}+(?:\.\p{N}+)*/gu;

const englishFiller = new Set("a an the in on at and of as or by to for from with its their this that new officially just today now".split(" "));
const englishForms: Readonly<Record<string, string>> = {
  announces: "release", announced: "release", announce: "release",
  releases: "release", released: "release", release: "release",
  launches: "release", launched: "release", launch: "release",
  unveils: "release", unveiled: "release", unveil: "release",
  rolls: "roll", rolled: "roll", backups: "backup", clusters: "cluster",
};

type Model = { generation: string; variant: string };
const knockoutResult = /^(?<fixture>(?:湘超|苏超|赣超|川超|中超|中甲)(?:四分之一决赛|半决赛|总决赛|决赛))(?<winner>\p{Script=Han}{2,8}?)(?:(?<homeGoals>[0-9]{1,2})(?:比|:|-)(?<awayGoals>[0-9]{1,2}))?(?:绝杀|战胜|击败|淘汰|险胜|小胜|大胜)(?<loser>\p{Script=Han}{2,8})[!！?？。]?$/u;
type KnockoutResult = { fixture: string; winner: string; loser: string; score: string };

function matchResult(core: string): KnockoutResult | undefined {
  const groups = core.replace(/\s+/gu, "").match(knockoutResult)?.groups;
  if (!groups) return;
  const { fixture, winner, loser, homeGoals, awayGoals } = groups;
  return { fixture, winner, loser, score: homeGoals === undefined ? "" : `${homeGoals}:${awayGoals}` };
}

const modelPatterns = [
  ["gpt", /(?<![a-z0-9])(?:chat[ -]?)?gpt\s*[- ]?\s*(?<generation>\d+(?:\.\d+)*(?:o(?=$|[^a-z0-9]))?)(?:[ -]?(?<variant>turbo|mini|nano|pro))?(?![a-z0-9])/gu],
  ["claude", /(?<![a-z0-9])claude[ -]?(?:(?<line>sonnet|opus|haiku)[ -]+)?(?<generation>\d+(?:\.\d+)*)(?:[ -]?(?<variant>sonnet|opus|haiku))?(?![a-z0-9])/gu],
  ["iphone", /(?<![a-z0-9])iphone[ -]?(?<generation>\d+e?)(?:[ -]?(?<variant>pro[- ]?max|pro|plus|mini|air))?(?![a-z0-9])/gu],
  ["apple-silicon", /(?<![a-z0-9])m[ -]?(?<generation>\d+)(?:[ -]?(?<variant>ultra|max|pro))?(?![a-z0-9])/gu],
  ["model", /(?<![a-z0-9])model[ -]?(?<generation>[3sxy])(?![a-z0-9])/gu],
  ["pixel", /(?<![a-z0-9])pixel[ -]?(?<generation>\d+a?)(?:[ -]?(?<variant>pro[- ]?xl|pro|fold))?(?![a-z0-9])/gu],
  ["galaxy", /(?<![a-z0-9])galaxy[ -]?(?<generation>[asz][ -]?\d+)(?:[ -]?(?<variant>ultra|plus|fe))?(?![a-z0-9])/gu],
  ["rtx", /(?<![a-z0-9])rtx[ -]?(?<generation>\d{4})(?:[ -]?(?<variant>ti[- ]?super|ti|super))?(?![a-z0-9])/gu],
  ["software-release", /(?<![a-z0-9])(?<product>linux|postgresql|postgres|python|node\.js|next\.js|react|typescript|rust|kubernetes)[ -]+v?(?<generation>\d+(?:\.\d+)+)(?![a-z0-9])/gu],
  ["version", /(?:(?<![a-z0-9])(?:v(?=\d)|version\s+)|版本\s*)(?<generation>\d+(?:\.\d+)*)(?![a-z0-9])/gu],
] as const;

const opposingActions = [
  [/上调|涨价|上涨|(?<![a-z])(?:raises?|raised|hikes?|hiked|increases?|increased)(?:\s+[a-z]+){0,2}\s+(?:prices?|rates?)\b/u,
    /下调|降价|下跌|(?<![a-z])(?:cuts?|cutting|lowers?|lowered|reduces?|reduced)(?:\s+[a-z]+){0,2}\s+(?:prices?|rates?)\b/u],
  [/延长运营|延时运营|延长服务|\bextends? (?:operating|service) hours\b/u,
    /缩短运营|缩短服务|提前停运|\b(?:shortens?|reduces?) (?:operating|service) hours\b/u],
] as const;

function stripTitleWrappers(title: string) {
  const standardized = title.normalize("NFKC").toLowerCase().replace(standardDashes, "-").replace(/\s+/gu, " ").trim();
  let core = standardized;
  while (wrapperPrefix.test(core)) core = core.replace(wrapperPrefix, "").trimStart();
  return { core, removedPrefix: core !== standardized };
}

function comparisonKey(core: string) {
  return (core.match(tokens) ?? []).join(" ").replace(/(\p{Script=Han}) +(?=\p{Script=Han})/gu, "$1");
}

export function normalizeTitle(title: string) {
  return comparisonKey(stripTitleWrappers(title).core);
}

function productModels(core: string) {
  const models = new Map<string, Model[]>();
  for (const [family, pattern] of modelPatterns) {
    for (const match of core.matchAll(pattern)) {
      const { generation, line, variant, product } = match.groups!;
      const scope = product === "postgresql" ? "postgres" : product ?? family;
      const model = { generation: generation.replace(/[ -]/gu, ""), variant: (variant ?? line ?? "").replace(/[ -]/gu, "") };
      const current = models.get(scope) ?? [];
      if (!current.some(value => value.generation === model.generation && value.variant === model.variant)) current.push(model);
      models.set(scope, current);
    }
  }
  return models;
}

function hanEvidence(title: string) {
  const bigrams = new Set<string>();
  let count = 0;
  for (const word of title.match(/\p{Script=Han}+/gu) ?? []) {
    const characters = [...word];
    count += characters.length;
    for (let i = 1; i < characters.length; i++) bigrams.add(characters[i - 1] + characters[i]);
  }
  return { bigrams, count };
}

export function prepareTitle(title: string) {
  const { core, removedPrefix } = stripTitleWrappers(title);
  const normalized = comparisonKey(core);
  const { bigrams, count } = hanEvidence(normalized);
  const english = new Set(normalized.split(" ").filter(word => /^\p{Script=Latin}/u.test(word) && word.length > 1 && !englishFiller.has(word))
    .map(word => Object.hasOwn(englishForms, word) ? englishForms[word] : word));
  const isShort = count < 5 && english.size < 3 && (count < 4 || english.size === 0);
  const actions = opposingActions.map(([positive, negative]) => Number(positive.test(core)) - Number(negative.test(core)));
  return { normalized, removedPrefix, isShort, bigrams, english, models: productModels(core), actions, result: matchResult(core) };
}

type MatchTitle = ReturnType<typeof prepareTitle>;

function differentModels(left: readonly Model[], right: readonly Model[]) {
  const generations = new Set(left.map(model => model.generation));
  if (right.some(model => !generations.has(model.generation))) return true;
  for (const generation of generations) {
    const otherModels = right.filter(model => model.generation === generation);
    if (!otherModels.length) return true;
    const variants = left.filter(model => model.generation === generation && model.variant).map(model => model.variant);
    const otherVariants = otherModels.map(model => model.variant).filter(Boolean);
    if (variants.length && otherVariants.length
      && (variants.length !== otherVariants.length || variants.some(variant => !otherVariants.includes(variant)))) return true;
  }
  return false;
}

export function conflictingTitleModels(a: MatchTitle, b: MatchTitle) {
  for (const [family, left] of a.models) {
    const right = b.models.get(family);
    if (right && differentModels(left, right)) return true;
  }
  return false;
}

export function conflictingTitleActions(a: MatchTitle, b: MatchTitle) {
  const left = a.result;
  const right = b.result;
  if (left && right && left.fixture === right.fixture) {
    if (left.winner === right.loser && left.loser === right.winner) return true;
    if (left.winner === right.winner && left.loser === right.loser && left.score && right.score && left.score !== right.score) return true;
  }
  return a.actions.some((action, index) => action * b.actions[index] === -1);
}

function overlap(left: ReadonlySet<string>, right: ReadonlySet<string>) {
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return shared;
}

export function titleSimilarity(a: MatchTitle, b: MatchTitle, sameSource: boolean) {
  if (a.isShort || b.isShort || conflictingTitleModels(a, b) || conflictingTitleActions(a, b)) return 0;
  if (a.normalized === b.normalized) return 1;
  if (!sameSource && a.result && b.result && a.result.fixture === b.result.fixture
    && a.result.winner === b.result.winner && a.result.loser === b.result.loser) return 0.9;
  const sharedHan = overlap(a.bigrams, b.bigrams);
  const sharedEnglish = overlap(a.english, b.english);
  if (sharedHan < (sameSource ? 6 : 5) && sharedEnglish < (sameSource ? 4 : 3)) return 0;

  const left = a.bigrams.size + a.english.size;
  const right = b.bigrams.size + b.english.size;
  const shared = sharedHan + sharedEnglish;
  const similarity = 2 * shared / (left + right);
  const coverage = shared / Math.min(left, right);
  return similarity >= (sameSource ? 0.86 : 0.72) && coverage >= (sameSource ? 0.90 : 0.79) ? similarity : 0;
}
