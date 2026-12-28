import { comparePageOrder, pageKeyString } from './pageOrder';
import type { DiffGroup, DiffGroupPage } from './types';

/**
 * 人が差分グループを直す操作。「まとめる」「外す」の 2 つに絞ってある。
 * 分割（1 グループを 2 つに分ける）や追加（既存グループへ未所属ページを足す）は
 * 別の操作ではなく merge の特殊形として表現する: 分割したい行き先の集合を
 * 指定すれば分割に、既存メンバー + 未所属ページを一緒に指定すれば追加になる。
 * 「グループの中身を全置換する」API にしないのは、クライアントが未所属ページまで
 * 正しく数え上げて送る責任を負うことになり、1 ページでも取りこぼすと黙って
 * ページが消える事故になるため。2 操作だけなら対象ページの列挙で済み、
 * クライアントは「今見えている行」を渡すだけでよい。
 */
export interface DiffGroupEdit {
  op: 'merge' | 'remove';
  /** 対象ページ。ルート側が `{contentId, page}` を家族の中で解決して DiffGroupPage にしてから渡す（家族外はここへ来ない） */
  pages: readonly DiffGroupPage[];
}

/** 対象ページの重複を pageKeyString で除いた Set と、キー→ページの Map */
function buildTargetIndex(pages: readonly DiffGroupPage[]): Map<string, DiffGroupPage> {
  const index = new Map<string, DiffGroupPage>();
  for (const page of pages) {
    const key = pageKeyString(page);
    if (!index.has(key)) index.set(key, page);
  }
  return index;
}

/**
 * 入力を変更せず、修正後のグループ一覧を返す。
 *
 * 最後に必ず再採番する: グループごとに pages を表示順に並べ替え、グループ自体も
 * 先頭ページの表示順で並べ替えて groupNo を 0 から振り直す。`buildDiffGroups`
 * （自動計算側）と同じ規則にすることで、GET のレスポンスが「自動計算直後」と
 * 「人が直した後」で同じ順序規則に従い、手直しのたびに一覧の並びが安定する。
 */
export function applyDiffGroupEdit(groups: readonly DiffGroup[], edit: DiffGroupEdit): DiffGroup[] {
  const targets = buildTargetIndex(edit.pages);

  // 各既存グループから対象ページを引き剥がす。1 ページ以下になったグループは解散（捨てる）
  const remaining: DiffGroupPage[][] = [];
  for (const group of groups) {
    const kept = group.pages.filter((page) => !targets.has(pageKeyString(page)));
    if (kept.length >= 2) remaining.push(kept);
    // kept.length <= 1 は解散（引き剥がされたページは targets 側に既にあるので破棄してよい）
  }

  if (edit.op === 'merge' && targets.size >= 2) {
    remaining.push([...targets.values()]);
  }

  const sortedGroups = remaining
    .map((pages) => [...pages].sort(comparePageOrder))
    .sort((a, b) => comparePageOrder(a[0], b[0]));

  return sortedGroups.map((pages, groupNo) => ({ groupNo, pages }));
}
