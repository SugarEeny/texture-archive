/**
 * 責務: 文章ビューアーの全状態を合成するメタフック（音声版 useAudioViewerOrchestrator に倣う）。
 *       source→settings→viewport→nav（ページ送り or 連続スクロール）→progress→bookmarks→
 *       annotations→modals→keyboard→tapNav→swipe→exitGuard を束ね、
 *       DocumentViewerBody へ描画に必要な値を渡す。
 * 利用元: DocumentViewerBody
 * 依存: useDocumentSource / useDocumentViewerSettings / useContainerSize /
 *       useDocumentNav（useDocumentPagination + useDocumentScroll）/ useDocumentProgress /
 *       useDocumentViewSession（統計の閲覧計測。単位は文字数）/
 *       useVideoBookmarks（流用）/ useVideoMomentAnnotations（流用, positionMs=文字オフセット）/
 *       useDocumentModals / useDocumentKeyboard / useDocumentTapNav / useDocumentWheel /
 *       useViewerExitGuard / useDocumentInfoBands（上下の情報帯）/
 *       useDocumentCompletion（末尾からさらに送ったときの読了画面）/
 *       useViewerDirectionOverlay（開いた直後の読み方向オーバーレイ。画像ビューアーと共通の汎用フック）/
 *       useVariantSwitchNavigation + variantDisplay（バリアント切替。画像・動画と共通）
 * 注意: viewport はコンテナ実測から余白（pageMargin×2）を引いた本文領域。コンテナは
 *       DocumentViewerBody 側で safe-area と情報帯の内側に inset 済み（padding は使えない:
 *       useContainerSize が content box を返すため pageMargin 差引と二重計上になる）。
 *       情報帯の有無で本文領域が変わるが、W×H は既に layoutKey に入っているため
 *       buildLayoutKey に情報帯の設定を足してはいけない（二重になる）。pageMode も同様に足さない。
 *       **flowViewport（フロー1枚が担当する領域）を viewport の代わりに下流へ流す**。見開きは
 *       半幅になるだけなので、実測・ページ格子・layoutKey・pageBlockSize が自動で正しくなる
 *       （layout を layoutKey に足す必要はない: 幅が変われば実測キャッシュは捨てられる）。
 *       **spreadActive は導出値で、保存値 layout は書き戻さない**。画面サイズはユーザーの選択では
 *       ないため、条件を外れても意図を壊さず単ページで描くだけにする（画像ビューアの
 *       applyDirectionChange が ttb で layout を single へ PUT するのとは意図的に流儀を分ける）。
 *       **読書位置を使う側は nav（モード共通の DocumentNavApi）だけを見る**こと。
 *       paged / scroll は描画（DocumentFlow / DocumentScrollFlow）専用。
 *       initialOffset は URL の ?pos=（カードのシーク由来）優先、無ければ該当 fileIndex の
 *       進捗（文字オフセット）。しおりは fileIndex で絞り込む。
 *       anyModalOpen 中と読了画面の表示中はキーボード/タップ/ホイール送りを無効化する。
 *       バリアント切替は buildViewerUrl(id) への replace 遷移なので ?pos= は落ちる
 *       （画像・動画と同じ。切替先は自身の進捗から再開する）。
 */
import { useCallback, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ContentDetail } from '../../../types/ui';
import { useTouchSurface } from '../../useTouchSurface';
import { findDocumentFile } from '../../../utils/document/documentFile';
import { buildLayoutKey } from '../../../utils/document/viewerSettings';
import { resolveVariantMembers, resolveViewerTitle } from '../../../utils/variantDisplay';
import { useContainerSize } from '../useContainerSize';
import { useVariantSwitchNavigation } from '../useVariantSwitchNavigation';
import { useVideoBookmarks } from '../useVideoBookmarks';
import { useVideoMomentAnnotations } from '../useVideoMomentAnnotations';
import { useViewerExitGuard } from '../useViewerExitGuard';
import { useViewerDirectionOverlay } from '../useViewerDirectionOverlay';
import { useBookmarkListExcerptSync } from './useBookmarkListExcerptSync';
import { useDocumentCompletion } from './useDocumentCompletion';
import { useDocumentKeyboard } from './useDocumentKeyboard';
import { useDocumentModals } from './useDocumentModals';
import { useDocumentNav } from './useDocumentNav';
import { useDocumentProgress } from './useDocumentProgress';
import { useDocumentRestoreSettle } from './useDocumentRestoreSettle';
import { useDocumentSource } from './useDocumentSource';
import { useDocumentViewSession } from './useDocumentViewSession';
import { useDocumentSwipe } from './useDocumentSwipe';
import { useDocumentPageAnimationPref } from './useDocumentPageAnimationPref';
import { useDocumentTapNav } from './useDocumentTapNav';
import { useDocumentViewerSettings } from './useDocumentViewerSettings';
import { useDocumentWheel } from './useDocumentWheel';
import { useDocumentSelection } from './useDocumentSelection';
import { useDocumentHighlights } from './useDocumentHighlights';
import { useDocumentImageUrls } from './useDocumentImageUrls';
import { useDocumentSearch } from './useDocumentSearch';
import { useBarVisibility } from './useBarVisibility';
import { useDocumentInfoBands } from './useDocumentInfoBands';
import { canUseSpread, spreadFlowViewport, spreadGutter } from './spreadGeometry';

export function useDocumentViewerOrchestrator(content: ContentDetail) {
  const contentId = content.id;
  const file = useMemo(() => findDocumentFile(content.files), [content.files]);
  const fileIndex = file?.fileIndex ?? 0;

  const { settings, update: updateSettings } = useDocumentViewerSettings();
  // ページめくりアニメーション ON/OFF（端末ごと localStorage。サーバー設定とは別系統）
  const pageAnim = useDocumentPageAnimationPref();
  const { model, isLoading, error } = useDocumentSource(contentId, file);
  const imageUrls = useDocumentImageUrls(model);

  // containerRef は selection / highlights / useContainerSize（毎レンダー effect で追従）が使う。
  // swipe / wheel は要素を直接依存にするため state 化した containerEl を購読対象にする
  // （RefObject 依存だと本文ロード中の初回 null のまま二度と再購読されず、購読が張られない）
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const attachContainer = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el;
    setContainerEl(el);
  }, []);
  const size = useContainerSize(containerRef, settings.pageMargin);
  const viewport = useMemo(
    () =>
      size.w > 0 && size.h > 0
        ? {
            width: Math.max(0, size.w - settings.pageMargin * 2),
            height: Math.max(0, size.h - settings.pageMargin * 2)
          }
        : null,
    [size.w, size.h, settings.pageMargin]
  );

  // 見開きが成立するか（＝画面が大きな横長か）。設定 UI の disable 判定にも使う
  const spreadCapable = viewport !== null && canUseSpread(viewport);
  // 見開きは大きな横長画面のページ送りでのみ成立する。保存値 layout は書き戻さない（冒頭 JSDoc 参照）
  const spreadActive =
    settings.layout === 'spread' && settings.pageMode === 'paged' && spreadCapable;
  // フロー1枚が担当する領域。見開きは半幅（2枚 + ノド = viewport.width ちょうど）
  const flowViewport = useMemo(
    () => (viewport && spreadActive ? spreadFlowViewport(viewport, settings.pageMargin) : viewport),
    [viewport, spreadActive, settings.pageMargin]
  );

  // URL の ?pos=（カードのシークバー等から指定された文字オフセット）を進捗より優先する
  const [searchParams] = useSearchParams();
  const posParam = searchParams.get('pos');
  const initialOffset = useMemo(() => {
    const pos = posParam === null ? NaN : Number(posParam);
    if (Number.isFinite(pos) && pos >= 0) return Math.floor(pos);
    return content.progress.find((p) => p.fileIndex === fileIndex)?.position ?? 0;
  }, [posParam, content.progress, fileIndex]);

  const layoutKey = useMemo(() => buildLayoutKey(settings, flowViewport), [settings, flowViewport]);

  const { nav, paged, scroll, scrollMode } = useDocumentNav({
    model,
    viewport: flowViewport,
    writingMode: settings.writingMode,
    layoutKey,
    pageMode: settings.pageMode,
    step: spreadActive ? 2 : 1,
    initialOffset,
    // スクロールの可視読書サイズ（本文箱をスクロール軸で全幅化するため viewport ではなくコンテナ実測）
    containerWidth: size.w,
    containerHeight: size.h
  });

  useDocumentProgress(contentId, nav.anchorOffset, model?.totalLength ?? null, nav.atEnd);

  // 本文ロード後、レイアウト確定（フォント/挿絵デコード/見開き段組）まで待って復元位置へ一度だけ
  // 再ピンする。確定するまで本文は伏せる（restoreSettled）ため、段組確定前のズレた初期位置が一瞬
  // 見えるちらつき（挿絵つきで顕著）と、そのズレ位置の誤保存を防ぐ
  const { settled: restoreSettled } = useDocumentRestoreSettle({
    enabled: model !== null,
    initialOffset,
    gotoOffset: nav.gotoOffset,
    container: containerEl
  });

  // 閲覧計測（統計）。復元の再ピン・フォント確定が済むまでは測らない
  useDocumentViewSession({
    contentId,
    fileIndex,
    restoreSettled,
    scrollMode,
    anchorOffset: nav.anchorOffset,
    totalLength: model?.totalLength ?? null,
    totalPages: nav.totalPages,
    chunkIndex: paged.chunkIndex,
    localPage: paged.localPage,
    pagesPerTurn: spreadActive ? 2 : 1
  });

  // 開いた直後（本文が現れた瞬間）と、書字方向 / ページ送り方式の変更時に読み方向を短時間表示する。
  // 本文を伏せている確定待ち（restoreSettled=false）の間は出さない
  const directionOverlayKey = `${settings.writingMode}:${settings.pageMode}`;
  const { visible: directionVisible } = useViewerDirectionOverlay(
    directionOverlayKey,
    restoreSettled
  );

  const initialBookmarks = useMemo(
    () => content.bookmarks.filter((b) => b.fileIndex === fileIndex),
    [content.bookmarks, fileIndex]
  );
  useBookmarkListExcerptSync({ contentId, model, bookmarks: initialBookmarks });
  const bookmarks = useVideoBookmarks(contentId, initialBookmarks);
  const annotations = useVideoMomentAnnotations(contentId);

  const modals = useDocumentModals();
  const bar = useBarVisibility();

  // バリアント切替。上部バーのタイトルから開く導線は画像・動画と共通
  const selectVariant = useVariantSwitchNavigation(() => modals.setVariantOpen(false));
  const variantMembers = useMemo(
    () => resolveVariantMembers(content.variantGroup, content.id),
    [content.variantGroup, content.id]
  );
  const viewerTitle = useMemo(
    () =>
      resolveViewerTitle(content.title, content.variantGroup, content.id, content.parentContent),
    [content.title, content.variantGroup, content.id, content.parentContent]
  );

  // 選択を始めたらフロートメニューを閉じる（選択メニューがパネルの裏に隠れるため）
  const { selection, clear: clearSelection } = useDocumentSelection(containerRef, bar.hide);
  const search = useDocumentSearch(model);
  const bookmarkRanges = useMemo(
    () =>
      bookmarks.bookmarks
        .filter((b) => b.positionEnd !== null)
        .map((b) => ({ start: b.positionStart, end: b.positionEnd as number })),
    [bookmarks.bookmarks]
  );
  const activeHitRange = useMemo(
    () => (search.activeHit ? { start: search.activeHit.offset, end: search.activeHit.end } : null),
    [search.activeHit]
  );
  // ハイライトの Range は DOM ノードを直接指すため、本文が作り直されると潰れて空になる。
  // 描画中の本文が変わるタイミングを epoch で知らせて登録し直す（ページ送り / チャンク移動 /
  // 見開き2ページ目のマウント / スクロールのチャンク継ぎ足し）。スワイプ中は変化しない
  const highlightEpoch = scrollMode
    ? `s:${scroll.mount.start}:${scroll.mount.end}`
    : `p:${paged.chunkIndex}:${paged.localPage}:${spreadActive ? 'sp' : '1'}`;
  // 要素そのものを渡す（RefObject 依存だと本文ロード後のマウントで再実行されず登録が漏れる）
  useDocumentHighlights(containerEl, bookmarkRanges, activeHitRange, highlightEpoch);

  // スクロール方向の1画面サイズ（ホイールの deltaMode=page 換算に使う。ページ送りとは軸が逆）
  const scrollViewportExtent = viewport
    ? settings.writingMode === 'horizontal'
      ? viewport.height
      : viewport.width
    : 0;

  // 閉じるは exit guard に単一遷移を任せる（画像・動画ビューアーと同じ）。onLeave に
  // history.back() を渡すと guard 内の navigate と合わせて2つ戻り、詳細ではなくダッシュボードへ飛ぶ
  const requestClose = useViewerExitGuard(contentId, modals.anyModalOpen);

  const completion = useDocumentCompletion({
    el: containerEl,
    ready: restoreSettled,
    atEnd: nav.atEnd,
    scrollMode,
    writingMode: settings.writingMode,
    enabled: !modals.anyModalOpen,
    onExit: requestClose
  });

  const navEnabled = !modals.anyModalOpen && !completion.open;

  // スワイプ（スマホの指ドラッグ）はキーボード/タップ/ホイールより**先**に評価する。
  // その turn（プログラム的ページ送りアニメ）をキー/タップ/ホイールへ渡してアニメ化するため。
  // ドラッグ自体はスマホのページ送りモードのみ（PC のドラッグは誤操作になるため画像ビューアーと
  // 同方針）。両モードとも DocumentPageTrack の3スロットを横スライドさせる。隣スロットは隣接
  // チャンクも先読み描画するため、ラバーバンド（進めない演出）は**文書の先頭/末尾のみ**でよい。
  const isTouchSurface = useTouchSurface();
  const swipe = useDocumentSwipe({
    el: containerEl,
    enabled: !scrollMode && isTouchSurface && navEnabled,
    writingMode: settings.writingMode,
    // トラックはコンテナ全幅ページを1画面ぶんスライドさせるため、閾値・コミット距離の基準は画面幅
    extent: size.w,
    atNextEdge: paged.atEnd,
    atPrevEdge: paged.atStart,
    canNext: !paged.atEnd,
    canPrev: !paged.atStart,
    next: nav.next,
    prev: nav.prev,
    onOverscrollNext: completion.show
  });

  // ページめくりアニメーション ON かつページ送りモードのとき、キー/タップ/ホイールのページ送りを
  // swipe.turn 経由でスライド表示する（PC を含む全サーフェス。OFF・スクロールモードは即時の nav）
  const animateTurns = pageAnim.enabled && !scrollMode && navEnabled;
  const turnNext = animateTurns ? () => swipe.turn('next') : nav.next;
  // スクロール表示の末尾送りは useDocumentCompletion が直接見る（慣性や押しっぱなしを除くため）
  const goNext = scrollMode ? turnNext : completion.guardNext(turnNext);
  const goPrev = animateTurns ? () => swipe.turn('prev') : nav.prev;

  useDocumentKeyboard({
    writingMode: settings.writingMode,
    enabled: navEnabled,
    next: goNext,
    prev: goPrev,
    toggleBar: bar.toggle,
    close: () => window.history.back(),
    scrollMode,
    scrollByReading: scroll.scrollByReading
  });
  const tapNav = useDocumentTapNav({
    writingMode: settings.writingMode,
    next: goNext,
    prev: goPrev,
    toggleBar: bar.toggle,
    scrollMode
  });

  // スワイプ後の合成 click を握り潰す（本文面は onClick でページ送りするため二重送りになる）
  const onTapSurface = (event: MouseEvent<HTMLElement>) => {
    if (swipe.consumeSuppressedClick()) return;
    tapNav(event);
  };
  useDocumentWheel({
    el: containerEl,
    enabled: navEnabled,
    next: goNext,
    prev: goPrev,
    writingMode: settings.writingMode,
    scrollMode,
    scrollByReading: scroll.scrollByReading,
    viewportExtent: scrollViewportExtent
  });

  const addBookmarkHere = () =>
    bookmarks.handleAdd(nav.anchorOffset, undefined, undefined, fileIndex);
  const addRangeBookmark = () => {
    if (!selection) return;
    bookmarks.handleAdd(selection.start, undefined, selection.end, fileIndex);
    clearSelection();
  };
  const seekPercent = (percent: number) => {
    if (model) nav.gotoOffset(Math.round((percent / 100) * (model.totalLength - 1)));
  };
  const selectSearchHit = (index: number) => {
    search.select(index);
    const hit = search.hits[index];
    if (hit) nav.gotoOffset(hit.offset);
  };
  const progressPercent = model
    ? Math.round((nav.anchorOffset / Math.max(1, model.totalLength - 1)) * 100)
    : 0;

  // 進捗の見せ方はどちらのページ送り方式でも設定で切り替えられる
  const progressDisplay = settings.progressDisplay;

  // 見開きの2ページ目は常に「次のページ」（純カーソル方式）なので globalPage + 1。
  // 文書末尾では隣ページが無い（refAt(1) = null）ので単ページとして見せる
  const secondPage = spreadActive && paged.refAt(1) ? nav.globalPage + 1 : null;

  const infoBands = useDocumentInfoBands({
    settings,
    model,
    title: content.title,
    anchorOffset: nav.anchorOffset,
    globalPage: nav.globalPage,
    secondPage,
    totalPages: nav.totalPages,
    isTotalExact: nav.isTotalExact,
    progressPercent,
    progressDisplay
  });

  return {
    file,
    model,
    imageUrls,
    isLoading,
    error,
    settings,
    updateSettings,
    /** ページめくりアニメーション ON/OFF（端末ごと localStorage）。設定ダイアログのスイッチ用 */
    pageAnimation: pageAnim.enabled,
    setPageAnimation: pageAnim.setEnabled,
    /** 本文コンテナの callback ref（RefObject 更新 + state 化。DocumentSurface に渡す） */
    attachContainer,
    viewport,
    /** フロー1枚が担当する領域（見開きは半幅）。描画・実測はすべてこちらを見る */
    flowViewport,
    /** 復元位置の再ピンが完了しレイアウトが確定したか。false の間は本文を伏せてちらつきを防ぐ */
    restoreSettled,
    /** 読み方向オーバーレイを表示中か（開いた直後 / 書字方向・送り方式の変更時に1.5秒） */
    directionVisible,
    /** 見開きで描画中か（設定値ではなく導出値） */
    spreadActive,
    /** 現在の画面が見開きに耐えるか。設定 UI の disable 判定に使う */
    spreadCapable,
    /** 見開きのノド幅（px） */
    spreadGutterPx: spreadGutter(settings.pageMargin),
    /** 見開きの2ページ目のページ番号（情報帯・下部バーのラベル用）。単ページ / 文書末尾では null */
    secondPage,
    /** 読書位置を使う側はこれだけを見る（モード分岐を書かない） */
    nav,
    /** DocumentFlow の描画用（ページ送りモード） */
    paged,
    /** DocumentScrollFlow の描画用（スクロールモード） */
    scroll,
    scrollMode,
    swipe,
    bookmarks,
    annotations,
    fileIndex,
    modals,
    bar,
    /** バリアント一覧（displayLabel / isActive / isViewerSupported 付き） */
    variantMembers,
    /** 上部バーのタイトル情報（本体タイトル + バリアントラベル + 切替可否） */
    viewerTitle,
    /** バリアント選択時のハンドラ（モーダルクローズと履歴調整込み） */
    selectVariant,
    infoBands,
    navEnabled,
    completion,
    onTapSurface,
    requestClose,
    addBookmarkHere,
    addRangeBookmark,
    selection,
    search,
    selectSearchHit,
    progressPercent,
    progressDisplay,
    seekPercent
  };
}
