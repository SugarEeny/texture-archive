/**
 * 責務: 文章ビューアー（epub / 青空 txt）の閲覧量を「読んだ文字数」として数え、useViewSession へ渡す。
 * 利用元: useDocumentViewerOrchestrator
 * 依存: useViewSession（セッションの開始 / ハートビート / 確定）
 * 注意:
 *   - **anchorOffset の差分をそのまま積んではいけない**。30万字の小説でシークバーを 80% へ動かすと
 *     24万字が直前ページの消費量に化ける。ページ送りでは「表示していたページの文字幅」を
 *     ページを離れた時点で積む。遷移先がシークでも検索ヒットでも目次でも消費量は
 *     「そのページ分」で固定されるので、ジャンプ判定そのものが不要になる
 *   - **1ページの文字幅は全体平均（totalLength / totalPages）で近似する**。正確な幅は
 *     firstOffsetOfPage(現ページ) と次ページ先頭の差だが、これは useDocumentPagination が
 *     内部に閉じている DOM probe（Range 実測）でしか出せない。totalPages も同じ実測から
 *     出ているので土俵は同じで、章末の半端ページや挿絵ページのばらつきだけが均される
 *   - **既読ページの重複排除はしない**（漫画版 usePageViewSession との意図的な差）。文章の
 *     ページ境界はフォント・画面サイズ（layoutKey）で変わるためページ番号は作品内で安定した
 *     識別子にならず、Set に入れると設定変更後の実際の読書が黙って捨てられる
 *   - 連続スクロールは1ティックの差分を1画面ぶん×2で頭打ちにし、負の差分（戻り読み）は積まない。
 *     さらに**1画面ぶん溜まるまで確定しない**。ティックごとに commitUnits すると滞在が常に
 *     16ms 前後になり、全ての文字が「1秒未満」バケットに落ちて集計の読了閾値で消える
 *   - 計測は restoreSettled が true になってから。復元の再ピン・フォント確定の前は位置が飛ぶ
 *   - **閉じる時の取りこぼしは `onBeforeClose` で確定する**。自前の cleanup で書くと、cleanup が
 *     登録順に走る都合で useViewSession 側が先にアキュムレータを捨ててしまい no-op になる
 *     （最後のページが黙って落ちる。docs/lessons.md「フックを合成すると cleanup の登録順で〜」）
 */
import { useEffect, useRef } from 'react';
import { useViewSession, type ViewSessionHandle } from '../useViewSession';

/** 連続スクロールで1ティックに積める上限（推定1画面文字数の何画面ぶんか） */
const SCROLL_TICK_CLIP_SCREENS = 2;

export interface UseDocumentViewSessionParams {
  contentId: number;
  fileIndex?: number;
  /** 復元の再ピンとレイアウト確定が済んだか。false の間は計測しない */
  restoreSettled: boolean;
  /** 連続スクロールモードか（ページ送りとは数え方が変わる） */
  scrollMode: boolean;
  /** 現在の読書位置（グローバル文字オフセット） */
  anchorOffset: number;
  /** 本文の総文字数。モデル未ロードは null */
  totalLength: number | null;
  /** 推定を含む総ページ数。未確定は 0 */
  totalPages: number;
  /** ページ送りモードの現在チャンク（ページの同定に使う） */
  chunkIndex: number;
  /** チャンク内のローカルページ（ページの同定に使う） */
  localPage: number;
  /** 1スロットに表示している枚数（単ページ=1 / 見開き=2、既定 1） */
  pagesPerTurn?: number;
  /** 設定で記録を切っている場合は false */
  enabled?: boolean;
  idleLimitMs?: number;
}

export function useDocumentViewSession(params: UseDocumentViewSessionParams): void {
  const {
    contentId,
    fileIndex = 0,
    restoreSettled,
    scrollMode,
    anchorOffset,
    totalLength,
    totalPages,
    chunkIndex,
    localPage,
    pagesPerTurn = 1,
    enabled = true,
    idleLimitMs
  } = params;

  /** 画面に出ているが、まだセッションへ確定していない文字数 */
  const pendingRef = useRef(0);
  const handleRef = useRef<ViewSessionHandle | null>(null);

  // 開いた時点の位置。useViewSession の effect 依存なので動かすと1回の閲覧が複数セッションに割れる
  const startPosRef = useRef(anchorOffset);
  const session = useViewSession({
    contentId,
    fileIndex,
    unitKind: 'char',
    enabled: enabled && restoreSettled,
    startPos: startPosRef.current,
    ...(idleLimitMs !== undefined ? { idleLimitMs } : {}),
    // 閉じる時の取りこぼし確定。自前の cleanup で書くと登録順に縛られる（冒頭 JSDoc 参照）
    onBeforeClose: () => {
      if (pendingRef.current > 0) handleRef.current?.commitUnits(pendingRef.current);
      pendingRef.current = 0;
    }
  });
  handleRef.current = session;
  const { commitUnits, setPos } = session;

  const charsPerPage =
    totalLength !== null && totalLength > 0 && totalPages > 0
      ? Math.max(1, Math.round(totalLength / totalPages))
      : null;
  const measuring = enabled && restoreSettled && charsPerPage !== null;

  const pageRef = useRef<string | null>(null);
  const offsetRef = useRef<number | null>(null);

  // 作品が変わったら積み残しを捨てて仕切り直す（別の作品のページ分を持ち越さない）
  useEffect(() => {
    pendingRef.current = 0;
    pageRef.current = null;
    offsetRef.current = null;
  }, [contentId, fileIndex]);

  // ページ送り: ページを離れた時点で「そのページ分」を積む
  const pageKey = `${contentId}:${chunkIndex}:${localPage}`;
  useEffect(() => {
    if (!measuring || scrollMode || charsPerPage === null) {
      pageRef.current = null;
      return;
    }
    const prev = pageRef.current;
    pageRef.current = pageKey;
    if (prev !== null && prev !== pageKey && pendingRef.current > 0) {
      commitUnits(pendingRef.current);
    }
    pendingRef.current = charsPerPage * pagesPerTurn;
    setPos(anchorOffset);
  }, [
    measuring,
    scrollMode,
    pageKey,
    anchorOffset,
    charsPerPage,
    pagesPerTurn,
    commitUnits,
    setPos
  ]);

  // 連続スクロール: ページが存在しないので、頭打ちした差分を1画面ぶん溜めてから積む
  useEffect(() => {
    if (!measuring || !scrollMode || charsPerPage === null) {
      offsetRef.current = null;
      return;
    }
    const prev = offsetRef.current;
    offsetRef.current = anchorOffset;
    setPos(anchorOffset);
    if (prev === null) return;
    const delta = anchorOffset - prev;
    if (delta <= 0) return;
    pendingRef.current += Math.min(delta, charsPerPage * SCROLL_TICK_CLIP_SCREENS);
    if (pendingRef.current < charsPerPage) return;
    commitUnits(pendingRef.current);
    pendingRef.current = 0;
  }, [measuring, scrollMode, anchorOffset, charsPerPage, commitUnits, setPos]);
}
