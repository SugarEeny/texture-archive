/**
 * 責務: 確認モーダル「ブックマークの行方」の表示モデルを作る純粋関数（並び・要約文・理由の文言）。
 * 利用元: ConfirmBookmarkCarry
 * 依存: BookmarkCarryPreviewResponse（server の共通型を import type）/ bookmarkListEntry の位置・サムネ
 * 注意: 一覧に出すのは自分の分のうち「消える → 絵で照合」だけ。「残る」は件数と 1 文だけ。
 */
import type {
  BookmarkCarryCounts,
  BookmarkCarryItem,
  BookmarkCarryPreviewResponse,
  BookmarkCarryReason
} from '../../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import {
  positionOf,
  thumbUrlOf,
  type BookmarkListKind
} from '../../bookmarkList/bookmarkListEntry';

/** 理由の文言表。一覧の 2 行目にそのまま出す */
export const CARRY_REASON_LABEL: Record<BookmarkCarryReason, string> = {
  kept: '位置が変わらない',
  same_name: '同じ名前のものがある',
  single_file: '1 ファイル同士なので引き継ぐ',
  hash: '絵が一致',
  hash_candidate: 'アップロード後に絵で決まる',
  no_counterpart: '入れ直す先に該当なし',
  hash_unmatched: '絵が一致するものなし',
  no_hash: '絵の指紋がなく照合できない',
  no_anchor: '位置の手がかりがなく引き継げない'
};

export interface BookmarkCarryRowView {
  key: number;
  outcome: 'delete' | 'match';
  thumbUrl: string | null;
  /** p.23 / 12:34.56 / 本文の位置 / ファイル全体 */
  position: string;
  /** 無ければ null（表示側が「コメントなし」） */
  comment: string | null;
  reason: string;
}

export interface BookmarkCarryView {
  /** 自分の分が 1 件も無く、他のユーザーの分も無い */
  empty: boolean;
  summary: string;
  rows: BookmarkCarryRowView[];
  /** 一覧が長くスクロールになる時の「N 件を表示」。無ければ null */
  listNote: string | null;
  footnote: string | null;
  others: string | null;
}

/** 行の高さ 44px のうち、max-h 242px に収まる行数 */
const VISIBLE_ROWS = 5;
const OUTCOME_ORDER = { delete: 0, match: 1 } as const;

const total = (c: BookmarkCarryCounts) => c.keep + c.match + c.delete;
const breakdown = (c: BookmarkCarryCounts) =>
  `残る ${c.keep} ・ 絵で照合 ${c.match} ・ 消える ${c.delete}`;

export function bookmarkPositionLabel(item: BookmarkCarryItem, kind: BookmarkListKind): string {
  const pos = positionOf(item, kind);
  if (pos) return pos;
  if (item.kind === 'file') return 'ファイル全体';
  return kind === 'document' ? '本文の位置' : '';
}

function toRow(
  item: BookmarkCarryItem,
  kind: BookmarkListKind,
  workThumb: string | null
): BookmarkCarryRowView {
  return {
    key: item.bookmarkId,
    outcome: item.outcome === 'delete' ? 'delete' : 'match',
    thumbUrl: thumbUrlOf(item, kind, workThumb),
    position: bookmarkPositionLabel(item, kind),
    comment: item.comment?.trim() ? item.comment : null,
    reason: CARRY_REASON_LABEL[item.reason]
  };
}

/** 0 件の側の文は出さない。どちらも 0 件なら脚注ごと出さない（null） */
function footnoteOf(counts: BookmarkCarryCounts): string | null {
  const keep =
    counts.keep > 0
      ? `残る ${counts.keep} 件（同じ名前・1 ファイル同士）はそのまま引き継ぎます。`
      : '';
  const match =
    counts.match > 0
      ? '「絵で照合」はアップロード後に決まり、当たれば残り、外れれば消えます。'
      : '';
  return keep + match || null;
}

/** kind = 作品形式の種類 / workThumb = 作品のサムネ（呼び出し側が渡す） */
export function buildBookmarkCarryView(
  data: BookmarkCarryPreviewResponse,
  kind: BookmarkListKind,
  workThumb: string | null
): BookmarkCarryView {
  const rows = data.items
    .filter((i) => i.outcome !== 'keep')
    .map((i) => ({ i, o: OUTCOME_ORDER[i.outcome as 'delete' | 'match'] }))
    .sort((a, b) => a.o - b.o)
    .map(({ i }) => toRow(i, kind, workThumb));
  const mine = total(data.counts);
  const others = total(data.others);
  return {
    empty: mine === 0 && others === 0,
    summary: `${mine} 件 ・ ${breakdown(data.counts)}`,
    rows,
    listNote: rows.length > VISIBLE_ROWS ? `消える・絵で照合の ${rows.length} 件を表示。` : null,
    footnote: footnoteOf(data.counts),
    others:
      others > 0 ? `ほかのユーザーのブックマーク ${others} 件（${breakdown(data.others)}）` : null
  };
}
