/**
 * 責務: Viewer gesture hook 間で共有する定数・ポインタイベント配線ユーティリティ。
 *       attachPointerHandlers は、操作部品（VIEWER_INTERACTIVE_ATTR）の内側で始まった
 *       ポインタを、この 3 フックが処理するジェスチャ（タップ・スワイプ・ピンチ・
 *       ロングプレスズーム）の対象から除外する
 * 利用元: useViewerSlideGestures（TAP_THRESHOLD / pointerDistance / attachPointerHandlers）
 *         useViewerPointerGestures（TAP_THRESHOLD / attachPointerHandlers）
 * 依存: なし
 * 注意:
 *   - VIEWER_INTERACTIVE_ATTR は部品側（プレースホルダーのボタン / エラーカード等、
 *     手順13-3・14-1 予定）が同じ属性名で marker として使う想定
 *   - 判定は pointerdown の時点で 1 回だけ行い、対象なら pointerId を覚える。
 *     同じ pointerId の move/up/cancel は target を再判定せず、覚えた pointerId で
 *     一貫して素通しする（ドラッグ中に操作部品の外へ出ても、その場でジェスチャに
 *     化けさせないため）
 *   - stopPropagation は使わない。「素通し」は attachPointerHandlers が自分の
 *     handlers（onDown/onMove/onUp）を呼ばないだけで、DOM イベント自体は通常どおり
 *     伝播する。操作部品自身の onClick 等（React 側の stopPropagation）はここでは
 *     触らない（13-3/14-1 の部品側の担当）
 */

export const TAP_THRESHOLD = 10;

/** 操作部品を示す data 属性名。部品側は同じ名前をそのまま使うこと（`[${VIEWER_INTERACTIVE_ATTR}]`） */
export const VIEWER_INTERACTIVE_ATTR = 'data-viewer-interactive';

export function pointerDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** pointerdown の target が操作部品（VIEWER_INTERACTIVE_ATTR）の内側かどうか */
function isInteractiveTarget(e: PointerEvent): boolean {
  return e.target instanceof Element && e.target.closest(`[${VIEWER_INTERACTIVE_ATTR}]`) !== null;
}

type PointerHandlers = {
  onDown: (e: PointerEvent) => void;
  onMove: (e: PointerEvent) => void;
  onUp: (e: PointerEvent) => void;
};

export function attachPointerHandlers(el: HTMLElement, handlers: PointerHandlers): () => void {
  // 操作部品の内側で down したポインタの id を覚え、以降の move/up/cancel も素通しする
  const interactivePointerIds = new Set<number>();

  const onDown = (e: PointerEvent) => {
    if (isInteractiveTarget(e)) {
      interactivePointerIds.add(e.pointerId);
      return;
    }
    handlers.onDown(e);
  };
  const onMove = (e: PointerEvent) => {
    if (interactivePointerIds.has(e.pointerId)) return;
    handlers.onMove(e);
  };
  const onUp = (e: PointerEvent) => {
    // Set.delete は要素があれば削除して true を返す。素通し対象なら後続の onUp を呼ばずに済ませる
    if (interactivePointerIds.delete(e.pointerId)) return;
    handlers.onUp(e);
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
  };
}
