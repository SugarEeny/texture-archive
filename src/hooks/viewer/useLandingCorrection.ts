/**
 * 責務: 現在ページをグループ先頭へ寄せる補正。ヒント（ページメタ / cbz ComicInfo / DB 属性）が
 *       揃うまでは `?page=N`（開いた時の意図）を基準に補正し、揃った瞬間に意図の属する
 *       グループ先頭へ着地させる。以後は現在ページを基準に補正する
 * 利用元: useViewerOrchestrator
 * 依存: pageGrouping の findGroupByPage / groupHead
 * 注意:
 *   - 意図は ref で持ち、ready になった最初の補正で消費する。最後の入力が届くと ready と
 *     groups は同じレンダーで変わるため、消費前の意図を基準にしてから消す順序が要る
 *     （従来は暫定の組み方で寄せた後の「今のページ」を基準にしていたので、表紙 2 枚の作品を
 *     `?page=3` で開くと 2 に着いていた）
 *   - 作品が切り替わったら（contentId 変化）意図を「その時の現在ページ」で持ち直す。ビューアは
 *     バリアント / 読了後の遷移で画面を作り直さないため、新しい作品のヒントが揃うまでの暫定の
 *     組み方で現在ページが流されないようにする
 *   - 暫定の間も先頭補正はする（意図基準）。見開きの表示は常にグループ先頭が要るため
 *   - ready 後にグループが組み直された時（ページ属性の一括適用など）は現在ページ基準で先頭へ
 *     動く。動いた先が正しい先頭なので許容する（2026-09-15 ユーザー確認）
 */
import { useEffect, useRef } from 'react';
import { findGroupByPage, groupHead, type PageGroup } from './pageGrouping';

interface Params {
  contentId: number;
  groups: PageGroup[];
  /** ヒント 3 種の取得がすべて終わったら true */
  ready: boolean;
  /** 開いた時の `?page=N`（無ければ 1） */
  initialPage: number;
  pageNumber: number;
  goto: (page: number) => void;
}

export function useLandingCorrection({
  contentId,
  groups,
  ready,
  initialPage,
  pageNumber,
  goto
}: Params): void {
  const intentRef = useRef<number | null>(initialPage);
  const contentIdRef = useRef(contentId);
  if (contentIdRef.current !== contentId) {
    contentIdRef.current = contentId;
    intentRef.current = pageNumber;
  }

  const pageNumberRef = useRef(pageNumber);
  pageNumberRef.current = pageNumber;
  const gotoRef = useRef(goto);
  gotoRef.current = goto;

  useEffect(() => {
    const anchor = intentRef.current ?? pageNumberRef.current;
    if (ready) intentRef.current = null;
    const head = groupHead(findGroupByPage(groups, anchor).group);
    if (head !== pageNumberRef.current) gotoRef.current(head);
  }, [groups, ready]);
}
