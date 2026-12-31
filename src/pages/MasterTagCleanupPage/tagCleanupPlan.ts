import { suggestSplit } from '@/utils/tagSplit';
import type { TagDetail, TagRemapOp } from '@/services/api';

/**
 * タグ棚卸し（括弧を含むタグの一括分割）の写像を組み立てる純粋関数群。
 * DB にも API にも触らない — 副作用は `useTagCleanupState` が持つ。
 */

/** 分割先1件。**`id: null` は「まだタグとして存在しない」**（適用前に作成が要る）ことを表す */
export interface CleanupTarget {
  id: number | null;
  name: string;
}

export interface CleanupCandidate {
  /** 分割される元タグ */
  tag: TagDetail;
  /** 検出結果から作った分割先の初期値。行内で編集できる（＝あくまで初期値） */
  initialTargets: CleanupTarget[];
}

/** 画面に出ている1行（候補 + 編集後の分割先） */
export interface CleanupRow {
  tag: TagDetail;
  targets: CleanupTarget[];
}

/** 引き継ぎ先の上限（サーバーの zod スキーマと同じ）。行の追加操作もこの数で止める */
export const MAX_TARGETS_PER_ROW = 20;

/** 1リクエストに載せられる写像の上限（サーバーの zod スキーマと同じ） */
export const MAX_OPS_PER_REQUEST = 200;

/** 照合キー。NFD で入力された名前が既存タグと別物に見えないよう NFC へ寄せる */
export function nameKey(name: string): string {
  return name.trim().normalize('NFC');
}

/**
 * タグ名 → id の索引。
 *
 * Tag は `@@unique([title, primaryParentId])` なので**同名タグが親違いで複数あり得る**。
 * ここは「その名前のタグが既にあるか」だけを見たいので先勝ちで1つに寄せる
 * （どのタグに寄せるかは行の候補パネルで選び直せる）。
 */
export function buildNameIndex(tags: readonly TagDetail[]): Map<string, number> {
  const index = new Map<string, number>();
  for (const t of tags) {
    const key = nameKey(t.name);
    if (!index.has(key)) index.set(key, t.id);
  }
  return index;
}

/** 名前から分割先を作る。既存タグに当たれば id 付き（＝統合）、無ければ id=null（＝新規作成） */
export function resolveTarget(name: string, index: Map<string, number>): CleanupTarget | null {
  const trimmed = name.trim();
  if (trimmed === '') return null;
  return { id: index.get(nameKey(trimmed)) ?? null, name: trimmed };
}

/**
 * 括弧を含むタグを検出して分割先の初期値を付ける。
 *
 * **判定は生の `name`（DB の title）に対して行う**。`formatTagName()` の出力
 * （`制服 (佐藤太郎)`）に `suggestSplit` を当てると、同名のタグが候補に化ける。
 */
export function buildCandidates(tags: readonly TagDetail[]): CleanupCandidate[] {
  const index = buildNameIndex(tags);
  const candidates: CleanupCandidate[] = [];
  for (const tag of tags) {
    const split = suggestSplit(tag.name);
    if (split === null) continue;
    const initialTargets: CleanupTarget[] = [];
    const seen = new Set<string>();
    for (const name of [split.base, ...split.inner]) {
      const target = resolveTarget(name, index);
      // 同じ名前が2回出る（`太郎(太郎)`）と引き継ぎ先の重複でサーバーが 400 を返す
      if (target === null || seen.has(nameKey(target.name))) continue;
      seen.add(nameKey(target.name));
      initialTargets.push(target);
    }
    candidates.push({ tag, initialTargets });
  }
  return candidates;
}

/**
 * 選択行のうち「まだ存在しない分割先」の名前を重複なく集める。
 * `toTagIds` は id の配列でしか指定できないため、適用の前にこの名前ぶんだけタグを作る。
 */
export function collectMissingNames(rows: readonly CleanupRow[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const target of row.targets) {
      if (target.id !== null) continue;
      const key = nameKey(target.name);
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(target.name);
    }
  }
  return names;
}

/**
 * 新しく作る名前のうち、衣装（括弧の中）のもの。元の名前を別名に残さないので、衣装のカテゴリーに
 * しておかないと、同じ表記がまた届いたときに自動で分かれない。
 * 自動で分かれない形（括弧が 2 組以上）と、ほかの行でキャラとして作る名前は含めない。
 */
export function collectCostumeNames(rows: readonly CleanupRow[]): ReadonlySet<string> {
  const missing = new Set(collectMissingNames(rows).map(nameKey));
  const splits = rows.map((row) => suggestSplit(nameKey(row.tag.name)));
  const bases = new Set(splits.map((split) => split?.base));
  const costumes = splits.flatMap((split) => (split?.inner.length === 1 ? split.inner : []));
  return new Set(costumes.filter((name) => missing.has(name) && !bases.has(name)));
}

/**
 * 選択行を API の写像へ変換する。`idByName` には「適用直前に作成したタグ」の
 * 名前 → id を渡す（既に id を持つ分割先はそのまま使う）。
 *
 * 引き継ぎ先が1つも解決できない行は写像に含めない。id の無い引き継ぎ先を送ると
 * リクエスト全体が 400 で落ち、選んだ他の行まで巻き添えになるため。
 */
export function buildOps(
  rows: readonly CleanupRow[],
  idByName: ReadonlyMap<string, number>
): TagRemapOp[] {
  const ops: TagRemapOp[] = [];
  for (const row of rows) {
    const toTagIds: number[] = [];
    const seen = new Set<number>();
    for (const target of row.targets) {
      const id = target.id ?? idByName.get(nameKey(target.name));
      // 自己参照（元タグ自身が引き継ぎ先）と重複はサーバーが 400 で弾く
      if (id === undefined || id === row.tag.id || seen.has(id)) continue;
      seen.add(id);
      toTagIds.push(id);
    }
    if (toTagIds.length === 0) continue;
    // 統合なら、旧名で検索しても辿れるよう元のタグ名を別名として残す。分割した先（`制服` など）には
    // 関係の無い名前になるので残さない（また届いたときは server/helpers/autoSplitTags.ts が分ける）。
    // 主たる引き継ぎ先は指定しない = サーバーが toTagIds[0]（= 括弧の外）を使う
    ops.push({ fromTagId: row.tag.id, toTagIds, keepAlias: toTagIds.length < 2 });
  }
  return ops;
}

/**
 * 影響件数の見積り。**行ごとに件数 API を撃たない** —
 * 数百行ぶんのクエリになるので、一覧が既に持っている `usageCount` を合計する。
 */
export function totalUsage(rows: readonly CleanupRow[]): number {
  let total = 0;
  for (const row of rows) total += row.tag.usageCount;
  return total;
}

/** `totalUsage` のうちゴミ箱の作品への付与（統合・分割はゴミ箱の付与も付け替えるので内数として添える） */
export function totalTrashed(rows: readonly CleanupRow[]): number {
  let total = 0;
  for (const row of rows) total += row.tag.trashedCount ?? 0;
  return total;
}
