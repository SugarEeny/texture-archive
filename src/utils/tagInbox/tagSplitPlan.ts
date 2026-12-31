import type { TagSuggestion } from '../../services/api';
import type { TagSplitRequest } from '../../services/api/inboxTagsApi';
import { suggestSplit } from '../tagSplit';

/**
 * 未登録の `キャラA(制服)` を `キャラA` と `制服` に分ける計算。
 *
 * 分けた先に別名は付けないので、次に届いたときも同じように付くのは、サーバーが自動で分ける形
 * （`server/helpers/autoSplitTags.ts`）だけ。ここでは同じ規則で、分けられるものとその理由を出す。
 * 最後の判定はサーバーがもう一度する。
 */

export type SplitTagRef = Pick<TagSuggestion, 'id' | 'name' | 'primaryParentTitle' | 'categoryId'>;
/** 名前（本名か別名）→ タグ。別名が先に当たる */
export type TagNameIndex = ReadonlyMap<string, readonly SplitTagRef[]>;

export interface NewTagOptions {
  categoryId: number | null;
  adult: boolean;
}

/** 分ける先の 1 つ。`tag` が null なら新しく作る */
export interface SplitTarget {
  name: string;
  tag: SplitTagRef | null;
}

export interface SplitRow {
  /** 採録に届いた表記のまま */
  name: string;
  /** 括弧の外（キャラ）と中（衣装） */
  base: SplitTarget;
  inner: SplitTarget;
}

export interface SplitPlan {
  rows: SplitRow[];
  /** 分けずに残すものと、その理由 */
  skipped: { name: string; reason: string }[];
  /** 新しく作るタグ */
  newBase: string[];
  newInner: string[];
}

const normalize = (name: string) => name.trim().normalize('NFC');

export function buildTagNameIndex(
  tags: readonly (SplitTagRef & Pick<TagSuggestion, 'aliases'>)[]
): TagNameIndex {
  const titles = new Map<string, SplitTagRef[]>();
  const aliases = new Map<string, SplitTagRef[]>();
  const push = (map: Map<string, SplitTagRef[]>, name: string, tag: SplitTagRef) => {
    const list = map.get(normalize(name));
    if (list) list.push(tag);
    else map.set(normalize(name), [tag]);
  };
  for (const tag of tags) {
    push(titles, tag.name, tag);
    for (const alias of tag.aliases) push(aliases, alias, tag);
  }
  return new Map([...titles, ...aliases]);
}

const REASON = {
  noCategory:
    '分けるには、先にカテゴリーの編集画面で、衣装のカテゴリーの「キャラと分けて付ける」を あり にしてください',
  shape:
    '「キャラA(制服)」の形（括弧が 1 組）ではないので、分けられません。キャラの別名にするか、そのまま登録してください',
  ambiguous: (name: string) => `「${name}」は 1 つのタグに決まらないので、分けられません`,
  notCostume: (name: string) =>
    `「${name}」のカテゴリーが「キャラと分けて付ける」ものではないので、分けられません。キャラの別名にするか、「${name}」のカテゴリーを変えてください`,
  createsOther: '分けた先の名前を、一緒に選んだほかのタグでも使うので、後で分けてください'
};

/** 1 つを分ける。分けられなければ、その理由 */
function planOne(
  name: string,
  index: TagNameIndex,
  autoSplitIds: ReadonlySet<number>
): SplitRow | string {
  if (autoSplitIds.size === 0) return REASON.noCategory;
  const suggestion = suggestSplit(normalize(name));
  if (suggestion?.inner.length !== 1 || suggestion.base === suggestion.inner[0]) {
    return REASON.shape;
  }
  const [base, inner] = [suggestion.base, suggestion.inner[0]].map((part) => ({
    name: part,
    tags: index.get(part) ?? []
  }));
  const ambiguous = [base, inner].find(({ tags }) => tags.length > 1);
  if (ambiguous) return REASON.ambiguous(ambiguous.name);
  const costume = inner.tags[0];
  if (costume && !autoSplitIds.has(costume.categoryId ?? 0)) return REASON.notCostume(inner.name);
  return {
    name,
    base: { name: base.name, tag: base.tags[0] ?? null },
    inner: { name: inner.name, tag: costume ?? null }
  };
}

const newNamesOf = (targets: readonly SplitTarget[]) => [
  ...new Set(targets.filter(({ tag }) => tag === null).map(({ name }) => name))
];

export function planSplits(
  names: readonly string[],
  index: TagNameIndex,
  autoSplitIds: ReadonlySet<number>
): SplitPlan {
  const skipped: SplitPlan['skipped'] = [];
  const planned: SplitRow[] = [];
  for (const name of names) {
    const row = planOne(name, index, autoSplitIds);
    if (typeof row === 'string') skipped.push({ name, reason: row });
    else planned.push(row);
  }
  const splitting = new Set(planned.map(({ name }) => normalize(name)));
  const bases = new Set(newNamesOf(planned.map(({ base }) => base)));
  const rows = planned.filter(({ name, base, inner }) => {
    // 一緒に分ける表記そのものをタグにすると、そちらが先に当たって分かれなくなる。
    // 括弧の外と中の両方に出る新しい名前は、キャラの方のカテゴリーになるので、衣装としては使えない
    const conflicts =
      newNamesOf([base, inner]).some((part) => splitting.has(part)) ||
      (inner.tag === null && bases.has(inner.name));
    if (conflicts) skipped.push({ name, reason: REASON.createsOther });
    return !conflicts;
  });
  return {
    rows,
    skipped,
    newBase: newNamesOf(rows.map(({ base }) => base)),
    newInner: newNamesOf(rows.map(({ inner }) => inner))
  };
}

export function toSplitRequest(
  { rows, newBase, newInner }: SplitPlan,
  base: NewTagOptions,
  inner: NewTagOptions
): TagSplitRequest {
  return {
    splits: rows.map((row) => ({
      name: row.name,
      tagIds: [row.base, row.inner].flatMap(({ tag }) => (tag ? [tag.id] : [])),
      newNames: newNamesOf([row.base, row.inner])
    })),
    newTags: [
      ...newBase.map((name) => ({ name, ...base })),
      ...newInner.map((name) => ({ name, ...inner }))
    ]
  };
}
