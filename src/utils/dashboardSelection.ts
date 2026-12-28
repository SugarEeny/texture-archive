/**
 * 責務: キャンバス上のクリックを「どれを選んだことにするか」へ変換する規則（純粋関数）
 * 利用元: DashboardCanvas（クリックのキャプチャ）
 * 依存: なし。DOM も React も触らない
 * 注意: 重なりを許した盤では、上に乗っている箱が下の箱のクリックを全部奪ってしまう。
 *       同じ場所を続けて押したときだけ手前から奥へ1つずつ送ることで、下の箱も選べるようにする。
 */

/** 「同じ場所」とみなす許容距離(px)。指やトラックパッドの微妙なぶれで巡回が途切れないように少し広め */
export const CLICK_REPEAT_TOLERANCE_PX = 6;

/** ドラッグとみなす移動距離(px)。これを超えて動いたら巡回せず、掴んだものをそのまま選ぶ */
export const CLICK_DRAG_TOLERANCE_PX = 4;

export interface ClickSelectionInput {
  /** クリック地点にある選択可能な要素の ID。**手前から奥の順**（elementsFromPoint の順） */
  candidates: readonly string[];
  /** 現在の選択 */
  selectedId: string | null;
  /** 直前のクリックとほぼ同じ場所か */
  isSamePoint: boolean;
  /** 押してから離すまでに動いたか（＝ドラッグやリサイズの終わり） */
  didDrag: boolean;
}

/**
 * クリック地点から次の選択を決める。
 *
 * - 何も無い場所 → 選択解除
 * - 場所が変わった / ドラッグの直後 → 一番手前のもの
 * - 同じ場所を続けて押した → いま選んでいるものの**1つ奥**（末尾まで行ったら手前へ戻る）
 *
 * ドラッグ直後に巡回させないのは、掴んで動かした直後に別の箱へ選択が飛ぶと
 * 「今動かしたもの」を見失うため。
 */
export function resolveClickSelection(input: ClickSelectionInput): string | null {
  const { candidates, selectedId, isSamePoint, didDrag } = input;
  if (candidates.length === 0) return null;
  if (!isSamePoint || didDrag) return candidates[0];

  const current = selectedId === null ? -1 : candidates.indexOf(selectedId);
  if (current < 0) return candidates[0];
  return candidates[(current + 1) % candidates.length];
}

/** 2点がほぼ同じ場所か */
export function isWithin(
  a: { x: number; y: number } | null,
  b: { x: number; y: number },
  tolerance: number
): boolean {
  if (!a) return false;
  return Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;
}
