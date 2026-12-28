/**
 * タグの統合・分割の「写像」を検証し、リクエスト内の連鎖を畳む純粋関数群（DB に触らない）。
 *
 * 統合と分割は同じ操作で、**1つの写像 = 元タグ 1つ → 引き継ぎ先タグ N 個**。
 * N=1 なら統合、N≥2 なら分割、分割先に既存タグを選べば統合を兼ねる。
 *
 * DB から引いた情報（実在するタグ id / title）は引数で受け取り、ここでは一切問い合わせない。
 * 実際の書き換えは `applyRemap.ts`、件数の下見は `previewRemap.ts` が担当する。
 */
import { HttpError } from '../HttpError';

/** API が受け取る写像1件 */
export interface RemapOp {
  fromTagId: number;
  toTagIds: number[];
  /** 階層・親子関係の引き継ぎ先。省略時は toTagIds の先頭 */
  primaryToTagId?: number;
  /** 元タグの名前を引き継ぎ先の別名として残すか */
  keepAlias: boolean;
  /** 追加で登録する別名（trim + NFC してから保存する） */
  extraAliases: string[];
}

/** 連鎖を畳んだ後の写像1件。各 op は独立に適用でき、**適用順に依存しない** */
export interface FoldedOp {
  fromTagId: number;
  fromTitle: string;
  toTagIds: number[];
  primaryToTagId: number;
  keepAlias: boolean;
  extraAliases: string[];
}

export interface RemapValidationContext {
  /** DB に実在するタグ id。404 判定に使う */
  existingTagIds: Set<number>;
  /**
   * タグ id → title。**全タグ分を渡すこと** —
   * 別名が「操作後も残るタグ」の title と衝突していないかをここで見るため。
   */
  titleOf: Map<number, string>;
}

/** 保存前の別名の正規形。表記ゆれ（NFD）で重複判定をすり抜けさせない */
export function normalizeAliasName(raw: string): string {
  return raw.trim().normalize('NFC');
}

/**
 * 「fromTagId → 畳んだ引き継ぎ先」を返す関数を作る。
 * 引き継ぎ先がさらに別の写像の元タグなら、その先まで再帰的に辿る。
 * 循環（A→B, B→A）は畳めないので HttpError(409) を投げる。
 */
function buildResolver(ops: RemapOp[]): (tagId: number) => number[] {
  const targetsOf = new Map<number, number[]>();
  for (const op of ops) targetsOf.set(op.fromTagId, op.toTagIds);

  const memo = new Map<number, number[]>();
  const inProgress = new Set<number>();

  const resolve = (tagId: number): number[] => {
    const cached = memo.get(tagId);
    if (cached) return cached;
    const next = targetsOf.get(tagId);
    if (!next) return [tagId];
    if (inProgress.has(tagId)) {
      throw new HttpError(409, '引き継ぎ先が循環しています（同じタグへ戻る写像は適用できません）');
    }
    inProgress.add(tagId);
    const seen = new Set<number>();
    const out: number[] = [];
    for (const target of next) {
      for (const resolved of resolve(target)) {
        if (seen.has(resolved)) continue;
        seen.add(resolved);
        out.push(resolved);
      }
    }
    inProgress.delete(tagId);
    memo.set(tagId, out);
    return out;
  };

  return resolve;
}

/**
 * リクエスト内の連鎖を畳む。A→B と B→C が同時に来たら A→[C] / B→[C] にする。
 * 1→N の連鎖（A→[B,C] かつ B→[D,E] なら A→[D,E,C]）も同様に展開する。
 *
 * 畳まないと「B が先に消えて A→B が 404」になるか「A の付与行が B 経由で2回動く」ため、
 * 適用順に結果が左右される。畳んだ後は各 op が独立に適用できる。
 *
 * 事前に `validateRemapOps` を通していることを前提とする（存在検証はここでは行わない）。
 */
export function foldRemapOps(ops: RemapOp[], titleOf: Map<number, string>): FoldedOp[] {
  const resolve = buildResolver(ops);
  return ops.map((op) => {
    const primarySeed = op.primaryToTagId ?? op.toTagIds[0];
    if (primarySeed === undefined) {
      throw new HttpError(400, '引き継ぎ先のタグを1つ以上指定してください');
    }
    const toTagIds = resolve(op.fromTagId);
    return {
      fromTagId: op.fromTagId,
      fromTitle: titleOf.get(op.fromTagId) ?? '',
      toTagIds,
      primaryToTagId: resolve(primarySeed)[0] ?? toTagIds[0],
      keepAlias: op.keepAlias,
      extraAliases: op.extraAliases
    };
  });
}

/**
 * `parentMap`（タグ id → 主たる親 id）を辿って `ancestorId` に到達するか。
 * 自分自身は子孫に含めない（真の祖先だけを見る）。
 *
 * 子の付け替え（applyRemap の Step 3a）で「引き継ぎ先が元タグの子孫」のときに使う。
 * そのまま付け替えると親子が輪になり、階層を辿る処理が止まらなくなる。
 */
export function isDescendantOf(
  tagId: number,
  ancestorId: number,
  parentMap: Map<number, number | null>
): boolean {
  const seen = new Set<number>([tagId]);
  let cur = parentMap.get(tagId) ?? null;
  while (cur !== null) {
    if (cur === ancestorId) return true;
    // DB 側が既に壊れて親子が循環していても、呼び出し側を巻き込んで固まらない
    if (seen.has(cur)) return false;
    seen.add(cur);
    cur = parentMap.get(cur) ?? null;
  }
  return false;
}

/** 書式・重複の検証（400）。存在検証より先に立てる */
function validateShape(ops: RemapOp[]): void {
  if (ops.length === 0) throw new HttpError(400, '写像が1件も指定されていません');
  const seenFrom = new Set<number>();
  for (const op of ops) {
    if (seenFrom.has(op.fromTagId)) {
      throw new HttpError(400, '同じ元タグを2回指定することはできません');
    }
    seenFrom.add(op.fromTagId);
    if (op.toTagIds.length === 0) {
      throw new HttpError(400, '引き継ぎ先のタグを1つ以上指定してください');
    }
    const seenTo = new Set<number>();
    for (const toTagId of op.toTagIds) {
      // 自己参照の redirect になり、フィルタ条件の解決が終わらなくなる
      if (toTagId === op.fromTagId) {
        throw new HttpError(400, '元タグ自身を引き継ぎ先にすることはできません');
      }
      if (seenTo.has(toTagId)) throw new HttpError(400, '引き継ぎ先のタグが重複しています');
      seenTo.add(toTagId);
    }
    if (op.primaryToTagId !== undefined && !seenTo.has(op.primaryToTagId)) {
      throw new HttpError(400, '主たる引き継ぎ先は引き継ぎ先のタグから選んでください');
    }
    const seenAlias = new Set<string>();
    for (const raw of op.extraAliases) {
      const name = normalizeAliasName(raw);
      if (!name) throw new HttpError(400, '別名に空の文字列は指定できません');
      if (seenAlias.has(name)) throw new HttpError(400, '別名が重複しています');
      seenAlias.add(name);
    }
  }
}

/** 別名と「操作後も残るタグ」の title の衝突（409） */
function validateAliasCollision(ops: RemapOp[], titleOf: Map<number, string>): void {
  const removed = new Set(ops.map((op) => op.fromTagId));
  const survivingTitles = new Set<string>();
  for (const [id, title] of titleOf) {
    if (!removed.has(id)) survivingTitles.add(title.normalize('NFC'));
  }
  for (const op of ops) {
    for (const raw of op.extraAliases) {
      const name = normalizeAliasName(raw);
      // 同じ文字列が Tag.title と TagAlias.name の両方にあると、どちらが正か決まらなくなる
      if (survivingTitles.has(name)) {
        throw new HttpError(409, `別名「${name}」は既存のタグ名と重複しています`);
      }
    }
  }
}

/**
 * 写像の検証。400（書式）→ 404（存在）→ 409（循環・別名衝突）の順に見る。
 * 問題があれば HttpError を投げ、無ければ何も返さない。
 */
export function validateRemapOps(ops: RemapOp[], ctx: RemapValidationContext): void {
  validateShape(ops);

  for (const op of ops) {
    if (!ctx.existingTagIds.has(op.fromTagId)) {
      throw new HttpError(404, `タグが見つかりません (id=${op.fromTagId})`);
    }
    for (const toTagId of op.toTagIds) {
      if (!ctx.existingTagIds.has(toTagId)) {
        throw new HttpError(404, `タグが見つかりません (id=${toTagId})`);
      }
    }
  }

  // 循環していれば resolve が 409 を投げる（畳み込みと同じ判定を使い、二重定義を作らない）
  const resolve = buildResolver(ops);
  for (const op of ops) resolve(op.fromTagId);

  validateAliasCollision(ops, ctx.titleOf);
}
