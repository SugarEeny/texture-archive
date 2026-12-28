/**
 * 責務: 「なぞって選択」ジェスチャ中、ポインタがグリッド上下端の「端ゾーン」に入ったら
 *       Virtuoso スクローラを自動スクロールする rAF ループを作る（クロージャの工場）。
 *       端ゾーンでの位置から速度（px/秒）を決め、スクロールが動いたフレームだけ
 *       呼び出し側へ通知する（指を止めていても、送られて指の下に来たページを選択範囲へ
 *       入れ直すきっかけにする）。
 * 利用元: useSweepSelection（スイープ成立時に attach、pointermove で update、
 *         成立解除/中断/effect cleanup で stop）
 * 依存: なし
 * 注意: 速度は時間基準（px/秒）で持つため、rAF の呼び出し間隔（120Hz 等）が変わっても同じ
 *       速さで動く。スクローラは `[data-virtuoso-scroller]`（react-virtuoso が自動で付ける
 *       属性）を container 配下から探すだけで、見つからなければ何もしない（自動スクロールが
 *       効かないだけで、スイープ選択そのものは通常どおり動く）。VirtuosoGrid の
 *       `scrollerRef` prop で直接受け取る手も検討したが、既存コンポーネントの API を
 *       変えたくないため DOM 探索にした。
 */

/** 端ゾーンの幅（px） */
export const SWEEP_EDGE_PX = 48;
/** ゾーン境界での下限速度（px/秒）。これが無いと境界付近で這うように遅く見える */
export const SWEEP_MIN_SPEED_PX_PER_SEC = 180;
/** 端（および矩形外）での最大速度（px/秒） */
export const SWEEP_MAX_SPEED_PX_PER_SEC = 900;

const FRAME_MS = 16;
const MAX_FRAME_MS = 50;

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** container 配下の Virtuoso スクローラ（react-virtuoso が付ける data-virtuoso-scroller）。無ければ null */
export function findSweepScroller(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-virtuoso-scroller]');
}

/** 端ゾーンでの速度（px/秒）。負 = 上へ、正 = 下へ、ゾーン外は 0 */
export function edgeVelocity(clientY: number, rect: DOMRect): number {
  // 低い容器で全面が端ゾーンになるのを防ぐ
  const edge = Math.min(SWEEP_EDGE_PX, rect.height / 4);
  const topD = clientY - rect.top;
  const bottomD = rect.bottom - clientY;
  const topT = clamp01((edge - topD) / edge);
  const bottomT = clamp01((edge - bottomD) / edge);
  if (topT === 0 && bottomT === 0) return 0;
  const speed = (t: number) =>
    SWEEP_MIN_SPEED_PX_PER_SEC + (SWEEP_MAX_SPEED_PX_PER_SEC - SWEEP_MIN_SPEED_PX_PER_SEC) * t;
  // 上下両方のゾーンに入る（極端に低い容器）ときは近い方（t が大きい方）を採用
  return topT >= bottomT ? -speed(topT) : speed(bottomT);
}

export interface SweepAutoScroll {
  /** 成立時にスクローラを取り直す（effect 初回だと Virtuoso 未マウント／再マウントで古い要素を掴むため） */
  attach(container: HTMLElement): void;
  /** 端ゾーン判定 → 速度更新・ループ開始 / 停止 */
  update(clientY: number): void;
  /** ループ停止 + スクローラ解放（cleanup 必須） */
  stop(): void;
}

export function createSweepAutoScroll(onScrolled: () => void): SweepAutoScroll {
  let scroller: HTMLElement | null = null;
  let velocity = 0;
  let raf = 0;
  let last: number | null = null;

  const cancel = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = null;
  };

  const stop = () => {
    cancel();
    velocity = 0;
    scroller = null;
  };

  const tick = (ts: number) => {
    raf = 0;
    const dt = Math.min(last == null ? FRAME_MS : ts - last, MAX_FRAME_MS);
    last = ts;
    if (!scroller || !scroller.isConnected || velocity === 0) {
      stop();
      return;
    }
    const before = scroller.scrollTop;
    scroller.scrollTop = before + (velocity * dt) / 1000;
    if (scroller.scrollTop !== before) onScrolled();
    raf = requestAnimationFrame(tick); // 端に着いても回し続ける（離れたら update が止める）
  };

  const attach = (container: HTMLElement) => {
    scroller = findSweepScroller(container);
  };

  const update = (clientY: number) => {
    velocity = scroller ? edgeVelocity(clientY, scroller.getBoundingClientRect()) : 0;
    if (velocity === 0) {
      cancel();
      return;
    }
    if (!raf) {
      last = null;
      raf = requestAnimationFrame(tick);
    }
  };

  return { attach, update, stop };
}
