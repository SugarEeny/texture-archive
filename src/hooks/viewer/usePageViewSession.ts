/**
 * 責務: ページ系ビューアー（漫画 / CG集 / 画像）の閲覧量を数え、useViewSession へ渡す。
 * 利用元: useViewerOrchestrator
 * 依存: useViewSession / pageGrouping の getGroupPages・groupHead
 * 注意:
 *   - **位置の差分ではなく「表示したページ集合」で数える**。差分方式だと、ページメタの非同期到着で
 *     groups が作り直された時の GOTO や、しおり・目次からのジャンプが丸ごと消費量に化ける
 *   - セッション内の既読ページを Set で覚えて重複排除する。往復してめくった時に
 *     同じページを何度も積むと「読んだ枚数」が実際の倍以上になる
 *   - 最後に開いていたページには「離れた」イベントが来ないので `onBeforeClose` で確定する。
 *     自前の cleanup で書くと、cleanup が登録順に走る都合で useViewSession 側が先に
 *     アキュムレータを捨ててしまい no-op になる（最後のページが黙って落ちる）
 *   - **未表示の psd ページ（hidden）は数えない**（ユーザー決定）。ページを離れる／閉じる
 *     「確定」の瞬間に hidden を見るだけの最小実装 — 確定時点でまだ hidden なら seenRef にも
 *     積まず、次に確定するタイミング（表示後に離れた時）で改めて数えられるようにする
 */
import { useCallback, useEffect, useRef } from 'react';
import { useViewSession } from './useViewSession';
import { getGroupPages, groupHead, type PageGroup } from './pageGrouping';

export interface UsePageViewSessionParams {
  contentId: number;
  currentGroup: PageGroup | undefined;
  /** 設定で記録を切っている場合は false */
  enabled?: boolean;
  idleLimitMs?: number;
  /** まだ表示していない psd ページ。閲覧の消費に数えない */
  hidden?: ReadonlySet<number>;
}

export function usePageViewSession(params: UsePageViewSessionParams): void {
  const { contentId, currentGroup, enabled, idleLimitMs, hidden } = params;

  const seenRef = useRef<Set<number>>(new Set());
  const currentRef = useRef<PageGroup | null>(null);
  // commitFresh は依存無しの安定した参照にしたいので、最新の hidden は ref 経由で読む
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  /** まだ数えていない、かつ未表示の psd でもないページだけを積む */
  const commitFresh = useCallback((group: PageGroup, commit: (n: number) => void) => {
    const fresh = getGroupPages(group).filter(
      (p) => !seenRef.current.has(p) && !hiddenRef.current?.has(p)
    );
    for (const p of fresh) seenRef.current.add(p);
    if (fresh.length > 0) commit(fresh.length);
  }, []);

  const session = useViewSession({
    contentId,
    unitKind: 'page',
    ...(enabled !== undefined ? { enabled } : {}),
    ...(idleLimitMs !== undefined ? { idleLimitMs } : {}),
    // 閉じる直前まで開いていたページには「離れた」イベントが来ない。
    // 自前の cleanup で書くとアキュムレータが先に捨てられて no-op になるため、ここで確定する
    onBeforeClose: () => {
      const last = currentRef.current;
      if (last) commitFresh(last, (n) => sessionRef.current?.commitUnits(n));
    }
  });
  // onBeforeClose の中から使うため ref に逃がす（コールバック生成時点では session が未定義）
  const sessionRef = useRef(session);
  sessionRef.current = session;

  // 作品が変わったら既読の記憶を捨てる（別の作品の1ページ目を「既読」にしない）
  useEffect(() => {
    seenRef.current = new Set();
    currentRef.current = null;
  }, [contentId]);

  useEffect(() => {
    if (!currentGroup) return;
    const prev = currentRef.current;
    const head = groupHead(currentGroup);
    // 同じ位置のまま groups だけ作り直された場合は「消費していない」
    if (prev && groupHead(prev) === head) {
      currentRef.current = currentGroup;
      return;
    }
    if (prev) commitFresh(prev, session.commitUnits);
    currentRef.current = currentGroup;
    session.setPos(head);
  }, [currentGroup, session, commitFresh]);
}
