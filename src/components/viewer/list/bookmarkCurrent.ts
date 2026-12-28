import { orderPagesForDisplay } from '../../../hooks/viewer/pageGrouping';
import type { ViewerDirection } from '../../../types/viewer';
import type { BookmarkEntry } from './bookmarkEntry';

/** 動画の「今の時刻」判定の許容幅（ms）。再生位置とシーク位置の端数を吸収する */
const TOLERANCE_MS = 500;

/**
 * 画像: 表示中のページ（見開きなら 2 ページ）のどれかに当たる行のうち、一覧で最初の行の id。
 * entries は表示順（ページ昇順）で渡す。
 */
export function resolveCurrentPageBookmarkId(
  entries: readonly BookmarkEntry[],
  currentPages: readonly number[]
): number | null {
  if (currentPages.length === 0) return null;
  return entries.find((e) => currentPages.includes(e.position))?.id ?? null;
}

/**
 * 動画: (1) 今の時刻を含む範囲（複数なら開始が最も遅い）→ (2) 開始が今以前で最も遅い行（直前）
 * → (3) 最初より手前は null。比較には 500ms の許容幅を持たせる。entries は時刻昇順で渡す。
 */
export function resolveCurrentMomentBookmarkId(
  entries: readonly BookmarkEntry[],
  currentMs: number
): number | null {
  let inRange: BookmarkEntry | null = null;
  let before: BookmarkEntry | null = null;
  for (const e of entries) {
    if (e.position > currentMs + TOLERANCE_MS) break;
    before = e;
    if (e.positionEnd != null && currentMs <= e.positionEnd + TOLERANCE_MS) inRange = e;
  }
  return (inRange ?? before)?.id ?? null;
}

/**
 * 音声: 今のトラック（fileIndex）のしおりだけに絞る。曲単体を除いた点・範囲で動画と同じ判定をし、
 * 当たりが無ければその曲の曲単体の行、それも無ければ null。
 * fileIndex が null（再生中のトラックが無い）なら null。entries は一覧順で渡す。
 */
export function resolveCurrentTrackBookmarkId(
  entries: readonly BookmarkEntry[],
  fileIndex: number | null,
  currentMs: number
): number | null {
  if (fileIndex == null) return null;
  const ofTrack = entries.filter((e) => e.bookmark.fileIndex === fileIndex);
  const moment = resolveCurrentMomentBookmarkId(
    ofTrack.filter((e) => !e.isWholeTrack),
    currentMs
  );
  return moment ?? ofTrack.find((e) => e.isWholeTrack)?.id ?? null;
}

export interface BookmarkAddChoice {
  /** 追加するページ（「両方」は 2 ページ） */
  pages: number[];
  label: string;
}

/**
 * 0 件の空状態に出す追加ボタンの一覧（画像）。単ページは 1 件、見開きは画面の左から
 * 「p.N をブックマーク」2 件 + 「両方をブックマーク」。左右は orderPagesForDisplay に従う。
 */
export function bookmarkAddChoices(
  currentPages: readonly number[],
  direction: ViewerDirection
): BookmarkAddChoice[] {
  if (currentPages.length === 0) return [];
  if (currentPages.length === 1) {
    const page = currentPages[0];
    return [{ pages: [page], label: `今のページ（p.${page}）をブックマーク` }];
  }
  const singles = orderPagesForDisplay(currentPages, direction).map((p) => ({
    pages: [p],
    label: `p.${p} をブックマーク`
  }));
  return [...singles, { pages: [...currentPages], label: '両方をブックマーク' }];
}
