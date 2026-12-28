/**
 * クリエイター・出版社（サークル）・シリーズの「統合」のうち、DB に一切触れず
 * 引数だけで決まる部分（入力検証・正の名前と別名の決定）を持つ純粋関数群。
 *
 * 件数の下見・実際の参照付け替え（applyMerge.ts、後続コミットで追加）は
 * ここでは扱わない。ここで決めた `finalName` / `newAliases` を、DB から読んだ
 * 件数などと組み合わせて `EntityMergePreview`（types.ts）を組み立てるのは呼び出し側の仕事。
 */
import { HttpError } from '../HttpError';
import type { EntityMergeInput, EntityMergeKeepName, EntityMergeSide } from './types';

/** 保存前の名前の正規形。表記ゆれ（NFD）で「同じ名前」判定をすり抜けさせない */
export function normalizeMergeName(raw: string): string {
  return raw.trim().normalize('NFC');
}

/**
 * 自分自身との統合（fromId === toId）を弾く。400 相当のエラー。
 * 未知キーの拒否や id の実在確認は zod / DB 読み込み側（後続コミット）の仕事で、ここではやらない。
 */
export function assertNotSelfMerge(input: Pick<EntityMergeInput, 'fromId' | 'toId'>): void {
  if (input.fromId === input.toId) {
    throw new HttpError(400, '同じ相手同士を統合することはできません');
  }
}

export interface EntityMergeNamingPlan {
  /** 統合後に残る名前 */
  finalName: string;
  /**
   * 消える側になった名前を to の別名として残すリスト。0 件または 1 件。
   * 両者の名前が同じ（同名別人の統合）なら常に空 — 別名として残す意味が無いため
   */
  newAliases: string[];
  /** 両者の名前が同じ（NFC 比較）だったか。true のとき keepName は無視されている */
  sameName: boolean;
}

/**
 * keepName の指定から、統合後の名前と「別名として残す消えた側の名前」を決める。
 *
 * - keepName='to'   → finalName = to.name,   newAliases = [from.name]
 * - keepName='from' → finalName = from.name, newAliases = [to.name]
 * - 両者が同じ名前なら（同名別人の統合）keepName に関わらず finalName はその名前のまま、
 *   newAliases は空（自分自身と同じ文字列を別名にしても意味が無い）
 */
export function resolveMergeNaming(input: {
  from: Pick<EntityMergeSide, 'name'>;
  to: Pick<EntityMergeSide, 'name'>;
  keepName: EntityMergeKeepName;
}): EntityMergeNamingPlan {
  const fromName = normalizeMergeName(input.from.name);
  const toName = normalizeMergeName(input.to.name);

  if (fromName === toName) {
    return { finalName: toName, newAliases: [], sameName: true };
  }

  if (input.keepName === 'from') {
    return { finalName: fromName, newAliases: [toName], sameName: false };
  }
  return { finalName: toName, newAliases: [fromName], sameName: false };
}

/**
 * 別名候補の名前リストから、正の名前と同じになった行と重複を除く。
 *
 * Creator だけが必要とする後始末（計画 D2 最終項・D5 ⑥）: Creator は「他人の本名・別名との
 * 重複」を許すため、統合で名前を入れ替えると from・to どちらかが持っていた別名が
 * 新しい正の名前と衝突しうる（自分の名前と同じ別名は持てない、という不変条件に反する）。
 * Publisher / Series は本名と別名が全体で一意なので、この衝突はそもそも起こらない
 * （事前に無矛盾であれば統合後も無矛盾 — 下見で 409 にする必要が無い理由）。
 *
 * 呼び出し側（後続コミット）は from の既存別名・to の既存別名・newAliases を合わせてここへ渡し、
 * 返ってきた名前だけを to の別名として残す（削除・追加する差分の計算はここではしない）。
 */
export function resolveKeptAliasNames(candidateNames: string[], finalName: string): string[] {
  const normalizedFinal = normalizeMergeName(finalName);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of candidateNames) {
    const name = normalizeMergeName(raw);
    if (!name || name === normalizedFinal || seen.has(name)) continue;
    seen.add(name);
    kept.push(name);
  }
  return kept;
}
