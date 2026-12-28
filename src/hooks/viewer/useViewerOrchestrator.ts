/* eslint-disable max-lines -- 恒久免除: 22 フックを束ねる意図的メタフック（docs/patterns.md 参照）。分割しない */
/**
 * Viewer 全体の状態を統合するメタフック。23 個のサブフックを束ね、ContentsReadPage に渡す。
 *
 * 利用元: ContentsReadPage (ViewerBody)
 * 依存: useViewerState / useViewerProgress / useViewerKeyboard / useViewerWheel /
 *        useViewerPointerGestures / useViewerZoomMode / useViewerZoomCoordinator /
 *        createViewerPageSource（ページ表示文脈 orch.pageSource の組み立て）/
 *        usePsdPageReveal（orch.psdReveal。未表示の psd ページの表示状態）/
 *        usePsdAlwaysShow（「PSD ファイルを常に表示する」設定。psdReveal へ alwaysShow を渡す）/
 *        usePsdLayerPanel（orch.psdLayers。対象ページのレイヤー帯・木・合成画像）他
 *
 * 注意:
 *   - フック呼出順序は ViewerBody の元コードと完全一致で維持すること（React Hooks ルール）
 *   - ズーム系は zm → coord → handler の順に依存する
 *   - 描画3経路へ渡すのは `modeScale` ではなく `resolveScale(group)`。fit の倍率は
 *     ページサイズごとに違い、前後スロットや遷移中の表示グループには別の値が要る
 *   - ComicInfo（cbz 同梱メタ）と DB のページ属性は補助情報。ページ単位で合成し
 *     （DB > cbz）、どちらも無ければ hints が null になり buildPageGroups は従来の自動判定だけで動く。
 *     psd ページ（findPsdPageNumbers）は表示済みかに関係なく withForcedSinglePages で常に
 *     forceSingle へ足す（見開きでも単独表示。psd 第2段の決定）
 *   - 現在ページをグループ先頭へ寄せる補正は useLandingCorrection。ページメタ / ComicInfo / DB 属性が
 *     揃う（hintsReady）までは `?page=N` を意図として保ち、揃った時点でその先頭へ着地する
 *   - 表示方向は作品を開くたび useDirectionOnOpen が優先ポリシーで決め直す（ユーザー設定へは
 *     書き戻さない）。帯の提案と「閉じるまで」の一時ポリシーもそのフックが持つ
 *   - 読了判定は**グループ index** で行う（ページ番号ではない）。見開きでは最終ページがペアの左に
 *     来るため pageNumber は totalPages に到達しない。useViewerProgress へは true / undefined のみ渡す
 *   - `psdReveal`（orch.psdReveal）は
 *     `usePsdPageReveal(content.id, psdPages, psdAlwaysShow.alwaysShow)` の戻り値そのもの
 *     （`psdAlwaysShow` = `usePsdAlwaysShow()`。「PSD ファイルを常に表示する」設定。
 *     ViewerSettingsPanel 側の別インスタンスと useSyncExternalStore で live 同期するため、
 *     設定を開き直さず切り替えてもこのフックへ即時反映される）。
 *     `psdTargetPage`（レイヤーパネル・合成画像差し替えの対象ページ）は「現在ページが psd かつ
 *     表示済み（psdReveal で未表示でない）」。psd ページは常に単独表示（forceSingle）なので
 *     `currentGroup.kind==='single'` のときのページで判定できる（見開きグループに psd が
 *     混じることは無い）。`psdLayers`（orch.psdLayers）は
 *     `usePsdLayerPanel(content.id, psdTargetPage)` の戻り値そのもの
 *   - `pageSource`（orch.pageSource、`ViewerPageSourceContext.Provider` に渡す値）は
 *     `createViewerPageSource` を useMemo で保持し、`reveal`/`hidden` は `psdReveal` から、
 *     `overridePage`/`overrideSrc` は `psdTargetPage`/`psdLayers.srcOverride` から渡す
 *     （寸法は usePageMetas 由来の `naturalSizes`）。`usePagePreload`・`usePageViewSession` にも
 *     同じ `psdReveal.hidden` を渡し、未表示の psd ページは先読みも閲覧統計に数えない
 */
import { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import type { ViewerAction } from './useViewerState';
import { FIT_TOLERANCE } from './viewerZoomConstants';
import { useViewerExitGuard } from './useViewerExitGuard';
import { useViewerState } from './useViewerState';
import { useViewerProgress } from './useViewerProgress';
import { usePageViewSession } from './usePageViewSession';
import { useViewerKeyboard } from './useViewerKeyboard';
import { useViewerWheel } from './useViewerWheel';
import { useViewerPointerGestures } from './useViewerPointerGestures';
import { useViewerZoomMode } from './useViewerZoomMode';
import { useViewerZoomCoordinator } from './useViewerZoomCoordinator';
import { useZoomModeOverlay } from './useZoomModeOverlay';
import { useViewerDirectionOverlay } from './useViewerDirectionOverlay';
import { useScrollPageNavCooldown } from './useScrollPageNavCooldown';
import { useContainerSize } from './useContainerSize';
import { usePagePreload } from './usePagePreload';
import { useViewerZoomAnchor } from './useViewerZoomAnchor';
import { useResetScrollOnFit } from './useResetScrollOnFit';
import { useInitialPage } from './useInitialPage';
import { canUseNativeFullscreen } from '../../utils/fullscreen';
import { useSyncPageQuery } from './useSyncPageQuery';
import { usePageMetas } from './usePageMetas';
import { useTouchSurface } from '../useTouchSurface';
import { buildPageGroups, findGroupByPage } from './pageGrouping';
import { useLandingCorrection } from './useLandingCorrection';
import type { PageGroup } from './pageGrouping';
import { useComicInfo } from './useComicInfo';
import { usePageAttributes } from './usePageAttributes';
import { useDiffGroups } from './useDiffGroups';
import { useDirectionOnOpen } from './useDirectionOnOpen';
import { buildPageGroupHints, withForcedSinglePages } from './comicInfoHints';
import { mergePageAttributes } from './mergePageAttributes';
import { findPsdPageNumbers } from '../../utils/psdLayerTree';
import { createViewerPageSource } from './viewerPageSource';
import { usePsdPageReveal } from './usePsdPageReveal';
import { usePsdAlwaysShow } from './usePsdAlwaysShow';
import { usePsdLayerPanel } from './usePsdLayerPanel';
import { computeContentSize, computePinchScrollTarget, resolveSlideScale } from './viewerZoomCalc';
import { usePageQualityMode } from './usePageQualityMode';
import { useDevicePixelRatio } from './useDevicePixelRatio';
import { useImageInterpolation } from './useImageInterpolation';
import { useFitUpscale } from './useFitUpscale';
import type { TapZoneVertical } from './viewerTapZone';
import type { ContentDetail } from '../../types/ui';
import type { ViewerSurfaceSettings, ViewerDirection } from '../../types/viewer';
import { resolveVerticalModeScale, computeVerticalEffectiveScale } from './useVerticalScrollLayout';
import { isPdfBackedDetail } from '../../utils/pdfContent';
import { useRotateFullscreen } from './useRotateFullscreen';

interface UseViewerOrchestratorParams {
  content: ContentDetail;
  settings: ViewerSurfaceSettings;
  updateSettings: (s: ViewerSurfaceSettings) => Promise<void>;
  /** モーダル・左右選択などが開いていてキー操作と離脱ガードを止める間 true */
  isModalOpen?: boolean;
  /** CSS 回転を解除する間 true。省略時は isModalOpen と同じ。左右選択のポップメニューは
   *  回転サーフェスの中に出るので、呼び出し側はモーダルだけを渡して選択中は解除しない */
  suspendRotation?: boolean;
}

export function useViewerOrchestrator({
  content,
  settings,
  updateSettings,
  isModalOpen = false,
  suspendRotation = isModalOpen
}: UseViewerOrchestratorParams) {
  const isTouchSurface = useTouchSurface();
  const rotate = useRotateFullscreen({ suspend: suspendRotation });
  const pq = usePageQualityMode();
  // PDF は pdftoppm で最大 2048px(light相当)しか配信できないため画質を light に固定する
  const isPdfBacked = useMemo(() => isPdfBackedDetail(content.files), [content.files]);
  const effectiveQuality = isPdfBacked ? ('light' as const) : pq.resolved;
  const effectiveMode = isPdfBacked ? ('light' as const) : pq.mode;
  // 拡大時の補間。既定値とタグルールは自分で取得する（GET は viewerSettingsCache で dedup される）
  const interpolation = useImageInterpolation({ contentId: content.id, tags: content.tags });
  const fitUpscale = useFitUpscale({ contentId: content.id });
  const initialPage = useInitialPage();
  const { metas, naturalSizes, pageNames, isLoading: metasLoading } = usePageMetas(content.id);
  const { comicInfo, isLoading: comicInfoLoading } = useComicInfo(content.id);
  const pageAttrs = usePageAttributes(content.id);
  const diffGroups = useDiffGroups(content.id);

  // DB のページ属性 > cbz の ComicInfo > 自動判定（ページ単位で合成してからヒントへ）
  const hintSource = useMemo(
    () => mergePageAttributes(comicInfo, pageAttrs.list),
    [comicInfo, pageAttrs.list]
  );
  const hints = useMemo(() => buildPageGroupHints(hintSource), [hintSource]);
  // psd ページは見開きレイアウトでも単独表示にする（表示済みかどうかは問わない）
  const psdPages = useMemo(
    () => findPsdPageNumbers(content.files, content.contentTypeId),
    [content.files, content.contentTypeId]
  );
  const hintsWithPsd = useMemo(() => withForcedSinglePages(hints, psdPages), [hints, psdPages]);
  // 「PSD ファイルを常に表示する」設定（端末ごと・設定画面と live 同期）
  const psdAlwaysShow = usePsdAlwaysShow();
  // 作品を開いている間だけ持つ「まだ表示していない psd ページ」の状態
  const psdReveal = usePsdPageReveal(content.id, psdPages, psdAlwaysShow.alwaysShow);
  const groups = useMemo(
    () => buildPageGroups(content.totalPages, metas, settings.layout, hintsWithPsd),
    [content.totalPages, metas, settings.layout, hintsWithPsd]
  );

  const { state, dispatch } = useViewerState(initialPage, content.totalPages, settings, groups);

  // 作品を開くたび（切り替わるたび）に表示方向を優先ポリシーで決め直す。ユーザー設定へは
  // 「常に作品を優先」を選んだときだけ書く
  const directionOnOpen = useDirectionOnOpen({
    contentId: content.id,
    dbDirection: content.readingDirection ?? null,
    cbzDirection: comicInfo?.direction ?? null,
    cbzLoaded: !comicInfoLoading,
    userDirection: settings.direction,
    savedPolicy: settings.directionSource ?? 'user',
    onApply: (direction) => dispatch({ type: 'SET_DIRECTION', direction }),
    persistPolicy: (directionSource) => void updateSettings({ ...settings, directionSource })
  });

  // 3 つの入力が揃うまでは `?page=N` を意図として保ち、揃った時点でその先頭へ着地する
  const hintsReady = !metasLoading && !comicInfoLoading && pageAttrs.loaded;
  const gotoPage = useCallback((page: number) => dispatch({ type: 'GOTO', page }), [dispatch]);
  useLandingCorrection({
    contentId: content.id,
    groups,
    ready: hintsReady,
    initialPage,
    pageNumber: state.pageNumber,
    goto: gotoPage
  });

  const { group: currentGroup, index: groupIndex } = useMemo(
    () => findGroupByPage(groups, state.pageNumber),
    [groups, state.pageNumber]
  );
  const prevGroup = useMemo(
    () => (groupIndex > 0 ? groups[groupIndex - 1] : null),
    [groups, groupIndex]
  );
  const nextGroup = useMemo(
    () => (groupIndex < groups.length - 1 ? groups[groupIndex + 1] : null),
    [groups, groupIndex]
  );

  // レイヤーパネルの対象ページ: 現在ページが psd かつ表示済み（psdReveal で未表示でない）。
  // psd ページは常に単独表示（withForcedSinglePages）なので currentGroup.kind==='single' の
  // ときのページで判定できる（見開きグループの中に psd ページが混じることはない）
  const psdTargetPage = useMemo(() => {
    if (currentGroup.kind !== 'single') return null;
    const page = currentGroup.page;
    if (!psdPages.has(page) || psdReveal.hidden.has(page)) return null;
    return page;
  }, [currentGroup, psdPages, psdReveal.hidden]);
  const psdLayers = usePsdLayerPanel(content.id, psdTargetPage);
  // ViewerPageSourceContext.Provider に渡す値。合成画像（psdLayers.srcOverride）は
  // 対象ページだけ・null でなければ差し替える
  const pageSource = useMemo(
    () =>
      createViewerPageSource({
        contentId: content.id,
        files: content.files,
        contentTypeId: content.contentTypeId,
        reveal: psdReveal.reveal,
        hidden: psdReveal.hidden,
        naturalSizes,
        overridePage: psdTargetPage,
        overrideSrc: psdLayers.srcOverride
      }),
    [
      content.id,
      content.files,
      content.contentTypeId,
      psdReveal.reveal,
      psdReveal.hidden,
      naturalSizes,
      psdTargetPage,
      psdLayers.srcOverride
    ]
  );

  // contentId を渡し、別バリアントへ遷移した直後に旧ビューアーが新 URL の ?page= を上書きしないようにする
  useSyncPageQuery(state.pageNumber, content.id);
  const canvasRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const nullRef = useRef<HTMLDivElement>(null);
  const snapToPageRef = useRef<((page: number, behavior?: ScrollBehavior) => void) | null>(null);
  const snapByRef = useRef<((delta: number, behavior?: ScrollBehavior) => void) | null>(null);
  const [barsVisible, setBarsVisible] = useState(false);
  const [firstReady, setFirstReady] = useState(false);
  const [pendingPinchScroll, setPendingPinchScroll] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const [nextUpOpen, setNextUpOpen] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  // rotate.rotated が変わったらコンテナ寸法を即再計測（回転後のトラック幅でページ送りアニメを正確に）
  const containerSize = useContainerSize(canvasRef, rotate.rotated);
  const viewportSize = useContainerSize(viewportRef);
  const dpr = useDevicePixelRatio();
  const zm = useViewerZoomMode(
    containerSize,
    currentGroup,
    naturalSizes,
    settings.imageGap ?? 0,
    dpr,
    fitUpscale.enabled
  );

  // 連続縦スクロール描画が有効な状態。描画分岐・表示分岐の両方をこのフラグで駆動し、
  // 条件の二重管理によるズレを防ぐ。
  // ttb + scroll のときのみ有効（custom ズームは paged Canvas にフォールバック）
  const isVerticalScrollActive =
    state.direction === 'ttb' && state.pageMode === 'scroll' && zm.mode !== 'custom';

  // ttb のときシークバーを常に ltr にする（Slider は ttb 非対応）
  const sliderDir: ViewerDirection = state.direction === 'ttb' ? 'ltr' : state.direction;

  const { overlayMode, visible: overlayVisible } = useZoomModeOverlay(zm.mode);

  // direction または pageMode が変わったときオーバーレイを表示。
  // Canvas 経路は初回ページロード完了（firstReady）後に表示する。
  // タッチ/縦スクロール経路はスピナー機構がないため即 ready とする。
  const handleCanvasReady = useCallback(() => setFirstReady(true), []);
  const directionOverlayKey = `${state.direction}:${state.pageMode}`;
  const directionReady = isVerticalScrollActive || isTouchSurface ? true : firstReady;
  const { visible: directionVisible } = useViewerDirectionOverlay(
    directionOverlayKey,
    directionReady
  );

  const scrollNavDisabled = useScrollPageNavCooldown(state.pageNumber);

  const handleClose = useViewerExitGuard(content.id, isModalOpen);

  const openNextUp = useCallback(() => {
    setNextUpOpen(true);
  }, []);

  const closeNextUp = useCallback(() => setNextUpOpen(false), []);

  const wrappedDispatch = useCallback(
    (action: ViewerAction) => {
      if (nextUpOpen) {
        if (action.type === 'PREV') {
          setNextUpOpen(false);
          return;
        }
        if (action.type === 'NEXT') return;
      }
      if (action.type === 'NEXT' && groupIndex >= groups.length - 1) {
        openNextUp();
        return;
      }
      dispatch(action);
    },
    [dispatch, groupIndex, groups.length, openNextUp, nextUpOpen]
  );

  /**
   * ページ送りモード（横方向 / ttb+paged）のタップハンドラ。
   * - center: バー切替
   * - top/bottom: ttb+paged の上下ページ送り
   * - left/right: rtl/ltr の横ページ送り
   */
  const handlePagedTap = useCallback(
    (zone: 'left' | 'center' | 'right' | 'top' | 'bottom') => {
      if (zone === 'center') {
        setBarsVisible((v) => !v);
        return;
      }
      if (state.direction === 'ttb') {
        if (zone === 'bottom') wrappedDispatch({ type: 'NEXT' });
        else if (zone === 'top') wrappedDispatch({ type: 'PREV' });
        return;
      }
      const isRtl = state.direction === 'rtl';
      if (zone === 'right') wrappedDispatch({ type: isRtl ? 'PREV' : 'NEXT' });
      else wrappedDispatch({ type: isRtl ? 'NEXT' : 'PREV' });
    },
    [state.direction, wrappedDispatch]
  );

  // 後方互換: 連続スクロール専用タップ（snapBy ベース）
  const handleVerticalTap = useCallback(
    (zone: TapZoneVertical) => {
      if (zone === 'center') {
        setBarsVisible((v) => !v);
        return;
      }
      if (nextUpOpen) {
        if (zone === 'top') setNextUpOpen(false);
        return;
      }
      if (zone === 'bottom') {
        if (state.pageNumber >= state.totalPages) {
          openNextUp();
          return;
        }
        snapByRef.current?.(1);
      } else {
        snapByRef.current?.(-1);
      }
    },
    [state.pageNumber, state.totalPages, nextUpOpen, openNextUp]
  );

  const handleSlidePageChange = useCallback(
    (dir: 'next' | 'prev') => wrappedDispatch({ type: dir === 'next' ? 'NEXT' : 'PREV' }),
    [wrappedDispatch]
  );

  const handleCommitZoom = useCallback(
    (ratio: number, center?: { x: number; y: number }) => {
      const target = zm.modeScale * ratio;
      if (target <= zm.fitScale * (1 + FIT_TOLERANCE)) {
        zm.setMode('fit');
        return;
      }
      // 黒帯を許容し任意拡大率をそのまま採用（cover フロアしない）
      const nextScale = target;
      const contentSz = computeContentSize(currentGroup, naturalSizes, settings.imageGap ?? 0);
      const prevModeScale = zm.modeScale;
      const prevMode = zm.mode;
      const el = canvasRef.current;
      zm.setMode('custom');
      zm.setCustomScale(nextScale);
      if (!contentSz) return;
      setPendingPinchScroll(
        computePinchScrollTarget({
          prevMode,
          prevModeScale,
          target: nextScale,
          contentSz,
          containerW: containerSize.w,
          containerH: containerSize.h,
          pinchX: center?.x ?? containerSize.w / 2,
          pinchY: center?.y ?? containerSize.h / 2,
          oldScrollLeft: el?.scrollLeft ?? 0,
          oldScrollTop: el?.scrollTop ?? 0
        })
      );
    },
    [zm, canvasRef, currentGroup, naturalSizes, settings.imageGap, containerSize.w, containerSize.h]
  );

  useLayoutEffect(() => {
    if (!pendingPinchScroll) return;
    const el = canvasRef.current;
    if (!el) return;
    el.scrollLeft = pendingPinchScroll.left;
    el.scrollTop = pendingPinchScroll.top;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- DOM へ書いた直後に一回限りの要求を消す（ピンチのスクロール復元）
    setPendingPinchScroll(null);
  }, [pendingPinchScroll]);

  // ttb のとき縦軸タップ、横方向のとき横軸タップ
  const pointerAxis = state.direction === 'ttb' ? 'vertical' : 'horizontal';
  const gestureRef = isTouchSurface ? nullRef : canvasRef;
  const { zoomLevel, panOffset, panBy, zoomSource, isDragging } = useViewerPointerGestures(
    gestureRef,
    contentRef,
    handlePagedTap,
    zm.mode,
    pointerAxis,
    isVerticalScrollActive
  );

  const coord = useViewerZoomCoordinator(zm, { zoomLevel, zoomSource });
  // 横スライドの3経路が共有する「グループごとの実効倍率」。
  // fit の倍率はページサイズごとに違うため、現在グループの modeScale を流用できない。
  const resolveScale = useCallback(
    (group: PageGroup | null) =>
      resolveSlideScale({
        zoomMode: zm.mode,
        group,
        naturalSizes,
        imageGap: settings.imageGap ?? 0,
        containerW: containerSize.w,
        containerH: containerSize.h,
        modeScale: zm.modeScale,
        fitUpscale: fitUpscale.enabled
      }),
    [
      zm.mode,
      zm.modeScale,
      naturalSizes,
      settings.imageGap,
      containerSize.w,
      containerSize.h,
      fitUpscale.enabled
    ]
  );
  const verticalEffectiveScale = computeVerticalEffectiveScale(
    state.pageNumber,
    zm.mode,
    viewportSize.w,
    viewportSize.h,
    naturalSizes,
    resolveVerticalModeScale(zm.mode, zm.modeScale),
    fitUpscale.enabled
  );
  const { captureAnchor } = useViewerZoomAnchor(canvasRef, zm.modeScale, zm.containerOverflow);
  useResetScrollOnFit(canvasRef, zm.mode);

  useEffect(() => {
    if (coord.shouldRevertToFit) zm.setMode('fit');
  }, [coord.shouldRevertToFit, zm]);

  const zoomInAt = useCallback(
    (anchor?: { x: number; y: number }) => {
      captureAnchor(anchor ?? { x: containerSize.w / 2, y: containerSize.h / 2 });
      coord.wrappedZoomIn();
    },
    [captureAnchor, containerSize.w, containerSize.h, coord]
  );

  const zoomOutAt = useCallback(
    (anchor?: { x: number; y: number }) => {
      captureAnchor(anchor ?? { x: containerSize.w / 2, y: containerSize.h / 2 });
      coord.wrappedZoomOut();
    },
    [captureAnchor, containerSize.w, containerSize.h, coord]
  );

  // 見開きでは最終ページがペアの左に来る（groupHead は右ページ）ため、pageNumber と totalPages の
  // 比較では最終到達を判定できない。グループ index で見る。groups.length のガードは findGroupByPage が
  // 空配列に index -1 を返すため必須。false は送らない（progress.ts は undefined 以外を書き込むので、
  // 完読済みの作品を読み返した瞬間にフラグが消える）
  const atEnd = groups.length > 0 && groupIndex >= groups.length - 1;
  useViewerProgress(content.id, state.pageNumber, atEnd ? true : undefined);
  // 閲覧統計（時間・枚数）。数え方は usePageViewSession 側に閉じてある。
  // 未表示の psd ページは数えない（ユーザー決定）
  usePageViewSession({ contentId: content.id, currentGroup, hidden: psdReveal.hidden });
  useViewerWheel(
    gestureRef,
    wrappedDispatch,
    zoomInAt,
    zoomOutAt,
    zoomLevel,
    panBy,
    zm.mode,
    scrollNavDisabled,
    isVerticalScrollActive
  );
  usePagePreload(
    content.id,
    state.pageNumber,
    content.totalPages,
    state.layout,
    effectiveQuality,
    psdReveal.hidden
  );

  const handleFullscreen = useCallback(() => {
    if (!canUseNativeFullscreen()) return;
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () =>
      dispatch({ type: 'SET_FULLSCREEN', value: !!document.fullscreenElement });
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [dispatch]);

  useViewerKeyboard(
    state,
    wrappedDispatch,
    handleClose,
    handleFullscreen,
    zm.mode,
    canvasRef,
    scrollNavDisabled,
    isModalOpen,
    snapToPageRef,
    openNextUp,
    snapByRef,
    nextUpOpen,
    closeNextUp
  );

  const handleUpdateSettings = useCallback(
    async (s: ViewerSurfaceSettings) => {
      dispatch({ type: 'SET_DIRECTION', direction: s.direction });
      dispatch({ type: 'SET_LAYOUT', layout: s.layout });
      dispatch({ type: 'SET_PAGE_MODE', pageMode: s.pageMode });
      await updateSettings(s);
    },
    [dispatch, updateSettings]
  );

  const [scrollFraction, setScrollFraction] = useState(1);

  const handleGoto = useCallback(
    (page: number) => {
      dispatch({ type: 'GOTO', page });
      // 縦スクロールは dispatch だけではスクロール位置が変わらないため明示的にスナップする。
      if (isVerticalScrollActive) {
        snapToPageRef.current?.(page, 'instant');
      }
    },
    [dispatch, isVerticalScrollActive]
  );

  return {
    canvasRef,
    viewportRef,
    isVerticalScrollActive,
    sliderDir,
    contentRef,
    state,
    dispatch,
    barsVisible,
    setBarsVisible,
    isTouchSurface,
    hintsReady,
    groups,
    currentGroup,
    prevGroup,
    nextGroup,
    naturalSizes,
    pageNames,
    comicInfo,
    pageAttrs,
    diffGroups,
    toc: hintSource?.toc ?? [],
    directionOnOpen,
    zm,
    coord,
    zoomLevel,
    panOffset,
    zoomSource,
    isDragging,
    containerSize,
    overlayMode,
    overlayVisible,
    directionVisible,
    handleCanvasReady,
    handleClose,
    handlePagedTap,
    handleSlidePageChange,
    handleCommitZoom,
    handleFullscreen,
    handleUpdateSettings,
    handleGoto,
    scrollFraction,
    setScrollFraction,
    zoomInAt,
    zoomOutAt,
    dpr,
    resolveScale,
    fitUpscale,
    verticalEffectiveScale,
    pageQualityMode: effectiveMode,
    pageQualityResolved: effectiveQuality,
    setPageQualityMode: pq.setMode,
    pageQualityLocked: isPdfBacked,
    interpolation,
    nextUpOpen,
    setNextUpOpen,
    snapToPageRef,
    snapByRef,
    handleVerticalTap,
    rotate,
    pageSource,
    psdReveal,
    psdTargetPage,
    psdLayers
  };
}
