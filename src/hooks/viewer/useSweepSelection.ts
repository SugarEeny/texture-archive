import { useEffect, useRef } from 'react';
import {
  SWEEP_START_PX,
  pageFromElement,
  rangeOf,
  rangeDiff,
  type PageRange
} from './sweepSelection';
import { createSweepAutoScroll } from './sweepAutoScroll';

/**
 * 責務: ギャラリー「属性」タブのサムネ一覧上で「ポインタを押したまま複数のサムネを撫でる」
 *       ジェスチャ（スイープ選択）を検出し、通過したページ番号と適用すべき選択状態
 *       （開始ページが未選択なら選択へ、選択済みなら解除へ）を onSweep で通知する。範囲は
 *       アンカー（開始ページ）〜現在位置の連番（rangeOf）で、位置が動くたびに前回範囲との
 *       差分（rangeDiff）だけを通知する。
 * 利用元: ViewerAttributeGrid（サムネ一覧を包むラッパ div を containerRef に渡し、onSweep には
 *         usePageSelection.setMany を渡す）
 * 依存: ./sweepSelection（pageFromElement / rangeOf / rangeDiff / SWEEP_START_PX）/
 *       ./sweepAutoScroll（createSweepAutoScroll。端ゾーンでの自動スクロール）
 * 注意: グリッド上下端の「端ゾーン」にポインタが入ると rAF ループで自動スクロールする
 *       （createSweepAutoScroll）。スクローラは `[data-virtuoso-scroller]` を container 配下
 *       から探し、見つからなければ自動スクロールしないだけ（選択そのものには影響しない）。
 *       スクロールが動いたフレームでは直近のポインタ座標（lastX/lastY）で再ヒットテストし、
 *       指を止めていても送られて指の下に来たページを範囲へ入れ直す。ループは成立の瞬間に
 *       attach、pointermove の末尾で update、pointerup / pointercancel / container 自身の
 *       lostpointercapture / effect cleanup で必ず stop する。
 *       選択範囲はアンカー（開始ページ）から現在位置までの連番（iOS 写真アプリ方式）。戻れば
 *       範囲が縮んで外れ、アンカーの反対側へ越えれば向きが変わる。範囲から外れたページは
 *       pointerdown 時点のスナップショット（origSelected）を見て、ジェスチャ前の状態へ戻す
 *       （元から選択済みだったページは外れても選択のまま）。スナップショットは pointerdown で
 *       取る（ジェスチャ中に呼んだ onSweep の結果が呼び出し側 state を経て selected に反映
 *       されるまでラグがあり、途中で読み直すと不正確になるため）。`touchSweep` が true の
 *       ときだけ touch もマウスと同じ経路（4px 移動か別サムネ侵入で成立 → setPointerCapture
 *       → 範囲適用。タップは成立せず click がそのまま通る）。false（既定）は従来どおり touch
 *       を無視する（SP の縦スクロールを優先）。pointerdown 時点では setPointerCapture しない
 *       （ここで capture すると後続の click がラッパへリターゲットされ、素のクリックによる
 *       トグルが壊れる）。スイープ成立（移動量 >= SWEEP_START_PX、または別サムネへの侵入）の
 *       瞬間にだけ capture する。スイープ成立後の click は 1 回だけ capture フェーズで止める
 *       （suppressClick は次の pointerdown で自己修復するため、取りこぼしても致命的な固着には
 *       ならない）。`data-page` はサムネ要素（button）が持つ契約（sweepSelection.ts の
 *       pageFromElement 参照）。React state は持たず全て ref。スクロール抑止はこのフックの
 *       責務ではなく呼び出し側の `touch-action: none`（touch-action は touchstart 時点で
 *       評価されるため途中からは止められない）。touch は pointerdown 時点でサムネ button に
 *       暗黙の capture が張られており、スイープ成立時に container へ setPointerCapture すると
 *       button 側で lostpointercapture が発火し bubble してくる。button 由来
 *       （target !== container）は無視し、container 自身が capture を失ったときだけ
 *       ジェスチャを中断する。contextmenu はタッチのジェスチャ中（OS の長押しメニュー対策）
 *       だけ抑止し、マウスの右クリックは変えない。
 */

interface GestureState {
  pointerId: number;
  /** pointerdown 時点の e.pointerType（'mouse' | 'pen' | 'touch'） */
  pointerType: string;
  startX: number;
  startY: number;
  /** 直近のポインタ座標。自動スクロールでページが送られてきたときの再ヒットテストに使う */
  lastX: number;
  lastY: number;
  /** 範囲の固定端（= 開始ページ） */
  anchor: number;
  /** このジェスチャで適用する選択状態（アンカーが未選択なら true = 選択へ） */
  nextSelected: boolean;
  /** 移動量が閾値を超えてスイープとして成立したか */
  active: boolean;
  /** 現在の選択範囲。成立前（最初の applyRange 前）は null */
  range: PageRange | null;
  /** pointerdown 時点の選択スナップショット。範囲から外れたページをここへ戻す */
  origSelected: ReadonlySet<number>;
}

interface Args {
  /** 現在の選択（開始ページの状態を読むだけ。毎レンダー ref に写す） */
  selected: ReadonlySet<number>;
  /** ジェスチャで新しく通過したページと、それらに適用する状態 */
  onSweep: (pages: readonly number[], selected: boolean) => void;
  /** タッチでもスイープを始める（「なぞって選択」モード）。既定 false = touch は無視してネイティブの縦スクロールを優先 */
  touchSweep?: boolean;
}

function hitPage(container: HTMLElement, x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y);
  if (!el || !container.contains(el)) return null;
  return pageFromElement(el);
}

export function useSweepSelection(
  containerRef: React.RefObject<HTMLElement | null>,
  args: Args
): void {
  const argsRef = useRef(args);
  useEffect(() => {
    argsRef.current = args;
  });

  const gestureRef = useRef<GestureState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 現在位置までの範囲を再計算し、前回範囲との差分だけ通知する。新しく入った分は
    // nextSelected を適用、外れた分は pointerdown 時点の選択（origSelected）へ戻す。
    const applyRange = (gesture: GestureState, current: number) => {
      const next = rangeOf(gesture.anchor, current);
      const { entering, leaving } = rangeDiff(gesture.range, next);
      gesture.range = next;
      const { onSweep } = argsRef.current;
      if (entering.length) onSweep(entering, gesture.nextSelected);
      if (leaving.length) {
        const back = leaving.filter((p) => gesture.origSelected.has(p));
        const off = leaving.filter((p) => !gesture.origSelected.has(p));
        if (back.length) onSweep(back, true);
        if (off.length) onSweep(off, false);
      }
    };

    // 端ゾーンでスクロールが動いたら、直近のポインタ座標で再ヒットテストして範囲へ入れ直す
    // （指を止めていても、送られて指の下に来たページを拾うため）
    const autoScroll = createSweepAutoScroll(() => {
      const gesture = gestureRef.current;
      if (!gesture?.active) return;
      const hit = hitPage(container, gesture.lastX, gesture.lastY);
      if (hit != null) applyRange(gesture, hit);
    });

    const onPointerDown = (e: PointerEvent) => {
      // 前ジェスチャの取りこぼしを自己修復
      suppressClickRef.current = false;
      if (gestureRef.current) return;
      if (e.pointerType === 'touch' && !argsRef.current.touchSweep) return;
      if (e.button !== 0) return;
      const page = hitPage(container, e.clientX, e.clientY);
      if (page == null) return;
      gestureRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        anchor: page,
        nextSelected: !argsRef.current.selected.has(page),
        active: false,
        range: null,
        origSelected: new Set(argsRef.current.selected)
      };
      // preventDefault しない（フォーカスを消さない）。ここでは capture もしない。
    };

    const onPointerMove = (e: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      gesture.lastX = e.clientX;
      gesture.lastY = e.clientY;
      const hit = hitPage(container, e.clientX, e.clientY);
      if (!gesture.active) {
        const dx = e.clientX - gesture.startX;
        const dy = e.clientY - gesture.startY;
        const movedToOther = hit != null && hit !== gesture.anchor;
        if (Math.hypot(dx, dy) < SWEEP_START_PX && !movedToOther) return;
        gesture.active = true;
        autoScroll.attach(container);
        try {
          container.setPointerCapture(gesture.pointerId);
        } catch {
          /* jsdom 等で未対応でも無視 */
        }
        applyRange(gesture, gesture.anchor);
      }
      if (hit != null) applyRange(gesture, hit); // 余白 / 外: 範囲は据え置き
      autoScroll.update(e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || e.pointerId !== gesture.pointerId) return;
      if (gesture.active) suppressClickRef.current = true;
      try {
        container.releasePointerCapture(gesture.pointerId);
      } catch {
        /* jsdom 等で未対応でも無視 */
      }
      gestureRef.current = null;
      autoScroll.stop();
    };

    const onPointerInterrupt = () => {
      if (gestureRef.current?.active) suppressClickRef.current = true;
      gestureRef.current = null;
      autoScroll.stop();
    };

    // touch は pointerdown で暗黙 capture が button に張られており、スイープ成立時に
    // container へ setPointerCapture すると button 側の lostpointercapture が bubble
    // してくる。container 自身が失った場合だけ本物の中断として扱う。
    const onLostPointerCapture = (e: Event) => {
      if (e.target !== container) return;
      onPointerInterrupt();
    };

    // モード中に指を止めると OS の長押しメニュー/コールアウトが出てジェスチャが切れるため
    // touch のジェスチャ中だけ抑止する。マウスの右クリックは変えない。
    const onContextMenu = (e: Event) => {
      if (gestureRef.current?.pointerType === 'touch') e.preventDefault();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (!suppressClickRef.current) return;
      suppressClickRef.current = false;
      e.stopPropagation();
      e.preventDefault();
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerInterrupt);
    container.addEventListener('lostpointercapture', onLostPointerCapture);
    container.addEventListener('contextmenu', onContextMenu);
    container.addEventListener('click', onClickCapture, true);
    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerInterrupt);
      container.removeEventListener('lostpointercapture', onLostPointerCapture);
      container.removeEventListener('contextmenu', onContextMenu);
      container.removeEventListener('click', onClickCapture, true);
      gestureRef.current = null;
      suppressClickRef.current = false;
      autoScroll.stop();
    };
  }, [containerRef]);
}
