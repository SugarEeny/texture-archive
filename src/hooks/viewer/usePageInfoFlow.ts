/**
 * 責務: 「ページ情報ボタン押下 → 見開きなら左右ゾーン選択モード / 単ページなら直接モーダル」の状態機械。
 *       加えて、ギャラリーモーダル（目次/ページ一覧/ブックマーク一覧タブ）の open 状態とアクティブタブを管理し、
 *       一覧→編集への遷移を結合ガードで扱う。開くモーダルの対象（しおり / ページ属性）も持つ。
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: useBrowserBackDismiss
 * 注意:
 *   - selecting=true の間だけ ←/→/Esc キーを購読し、フロートバーのキー操作と競合しないよう capture: true で優先取得
 *   - rtl 時は displayPages が逆順（[last, first]）になるため ArrowLeft→displayPages[0]=right page
 *   - begin()/openList() 時点の barsVisible を記憶し、cancel()/setOpen(false)/setListOpen(false) 時に復元する。
 *     左右選択（見開き時の begin()）は下部バーのポップメニュー（ViewerPageActionButtons）で出すので
 *     barsVisible は変更しない（記憶・復元の仕組み自体は単ページ/一覧経路と共通のため残置）
 *   - ブラウザ戻るボタンで selecting|open|listOpen が解除され barsVisible が復元される（useBrowserBackDismiss）
 *   - 一覧→編集（openPage）では anyActive が true→true のまま変化しないため
 *     ダミー履歴が乱れず、遷移後の戻るボタンはビューアーに戻る（動画 useVideoBookmarkModals と同方式）。
 *     編集→一覧（openList。ページ属性モーダルの「複数ページをまとめて設定…」）も同じ理屈で
 *     open / selecting を落としてから listOpen を立てる
 *   - ListTab の 'toc' は cbz 同梱 ComicInfo の章がある作品でだけ表示される（ViewerBodyModals 側で出し分け）。
 *     タブが無い作品へ切り替わっても listTab は 'toc' のまま残り得るため、
 *     ViewerListModal 側は該当タブが見つからないとき先頭へフォールバックする
 *   - ListTab の 'diffs'（差分グループ）は画像ビューアーでは常に出す。未計算・0 組はタブの中の空状態で受ける
 *   - target（開くモーダルの対象）は begin()/openPage() の引数でのみ決まる（省略時は 'bookmark'）。
 *     見開きの左右選択（selectPage / ←→キー操作）は begin 時に決まった target を引き継ぐだけで
 *     変更しない。endFlow/cancel/ブラウザ戻るは target を変えない（次の begin/openPage で必ず
 *     上書きされるため、閉じる経路すべてでリセットする必要はない）
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';

interface Props {
  currentPages: readonly number[];
  direction?: 'ltr' | 'rtl' | 'ttb';
  barsVisible: boolean;
  setBarsVisible: (v: boolean) => void;
}

export type ListTab = 'toc' | 'pages' | 'attributes' | 'bookmarks' | 'diffs';

/** ページ情報モーダルが編集する対象。しおり（コメント/評価/タグ）か、ページ属性（種別/単独表示/章題） */
export type PageInfoTarget = 'bookmark' | 'attribute';

interface PageInfoFlowState {
  selecting: boolean;
  selectedPage: number;
  open: boolean;
  listOpen: boolean;
  listTab: ListTab;
  target: PageInfoTarget;
}

export function usePageInfoFlow({ currentPages, direction, barsVisible, setBarsVisible }: Props) {
  const [state, setState] = useState<PageInfoFlowState>({
    selecting: false,
    selectedPage: currentPages[0] ?? 1,
    open: false,
    listOpen: false,
    listTab: 'pages',
    target: 'bookmark'
  });

  const currentPagesRef = useRef(currentPages);
  const directionRef = useRef(direction);
  const selectingRef = useRef(state.selecting);
  const barsVisibleAtBeginRef = useRef(barsVisible);
  currentPagesRef.current = currentPages;
  directionRef.current = direction;
  selectingRef.current = state.selecting;

  const endFlow = useCallback(() => {
    setState((s) => ({ ...s, selecting: false, open: false, listOpen: false }));
    setBarsVisible(barsVisibleAtBeginRef.current);
  }, [setBarsVisible]);

  // ブラウザ戻るボタンでフローを終了し barsVisible を復元
  useBrowserBackDismiss(state.selecting || state.open || state.listOpen, endFlow);

  const begin = (target: PageInfoTarget = 'bookmark') => {
    barsVisibleAtBeginRef.current = barsVisible;
    if (currentPagesRef.current.length > 1) {
      setState((s) => ({ ...s, selecting: true, open: false, target }));
    } else {
      setState((s) => ({
        ...s,
        selecting: false,
        selectedPage: currentPagesRef.current[0] ?? 1,
        open: true,
        target
      }));
    }
  };

  /** ギャラリーモーダルを開く。tab を指定しない場合はデフォルト（ページ一覧）。
   *  情報モーダル（open）/ 左右選択（selecting）が開いていれば閉じる（一覧と同時に開かない） */
  const openList = (tab: ListTab = 'pages') => {
    barsVisibleAtBeginRef.current = barsVisible;
    setState((s) => ({ ...s, selecting: false, open: false, listOpen: true, listTab: tab }));
  };

  /** ギャラリーのアクティブタブを変更（モーダルは開いたまま）。 */
  const setListTab = (tab: ListTab) => {
    setState((s) => ({ ...s, listTab: tab }));
  };

  /** 一覧から特定ページの情報モーダルを開く（一覧を閉じて情報を開く） */
  const openPage = (page: number, target: PageInfoTarget = 'bookmark') => {
    setState((s) => ({
      ...s,
      selecting: false,
      selectedPage: page,
      open: true,
      listOpen: false,
      target
    }));
  };

  const selectPage = (page: number) => {
    setState((s) => ({ ...s, selecting: false, selectedPage: page, open: true }));
  };

  const cancel = () => endFlow();

  const setOpen = (v: boolean) => {
    if (!v) {
      endFlow();
    } else {
      setState((s) => ({ ...s, open: v }));
    }
  };

  const setListOpen = (v: boolean) => {
    if (!v) {
      endFlow();
    } else {
      setState((s) => ({ ...s, listOpen: v }));
    }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!selectingRef.current) return;
      const pages = currentPagesRef.current;
      const displayPages = directionRef.current === 'rtl' ? [...pages].reverse() : [...pages];
      switch (e.key) {
        case 'ArrowLeft':
          e.stopPropagation();
          setState((s) => ({
            ...s,
            selecting: false,
            selectedPage: displayPages[0] ?? pages[0],
            open: true
          }));
          break;
        case 'ArrowRight':
          e.stopPropagation();
          setState((s) => ({
            ...s,
            selecting: false,
            selectedPage: displayPages[1] ?? pages[0],
            open: true
          }));
          break;
        case 'Escape':
          e.stopPropagation();
          endFlow();
          break;
      }
    };
    document.addEventListener('keydown', handler, { capture: true });
    return () => document.removeEventListener('keydown', handler, { capture: true });
  }, [endFlow]);

  return {
    ...state,
    begin,
    openList,
    setListTab,
    openPage,
    selectPage,
    cancel,
    setOpen,
    setListOpen
  };
}
