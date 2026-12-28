import type { DashboardBody, DashboardGroup, GridRect } from '../types/dashboard';
import { findFreeSlot, rectsOverlap } from './dashboardLayout';

/**
 * グリッドの分解能（列数）や行数上限を変えたときに、配置を作り直す純粋関数。
 *
 * 分解能を変えると座標の意味そのものが変わる（24列の w=12 は半分、48列の w=12 は 1/4）。
 * 何もしないと「列数を上げただけで全部が小さくなる」ため、見た目の大きさを保つよう座標を
 * 掛け直す。行数を減らしたときは、はみ出したものを空いている場所へ移す。
 */

/** 分解能の変更にあわせて矩形を掛け直す。見た目の大きさと位置を保つのが目的 */
function rescaleRect(rect: GridRect, fromCols: number, toCols: number): GridRect {
  const scale = toCols / fromCols;
  // 幅が 0 に潰れると掴めなくなるので下限 1。丸めで列をはみ出す分は x を戻して収める
  const w = Math.min(toCols, Math.max(1, Math.round(rect.w * scale)));
  const x = Math.max(0, Math.min(toCols - w, Math.round(rect.x * scale)));
  return { ...rect, x, w };
}

/** キャンバスの列数変更。高さ（y / h）は行の意味が変わらないのでそのまま */
export function rescaleBodyForCols(
  body: DashboardBody,
  fromCols: number,
  toCols: number
): DashboardBody {
  if (fromCols === toCols || fromCols <= 0 || toCols <= 0) return body;
  return {
    ...body,
    groups: body.groups.map((group) => ({
      ...group,
      layout: rescaleRect(group.layout, fromCols, toCols)
    }))
  };
}

/** グループ内グリッドの列数変更。ウィジェットの横位置と幅を掛け直す */
export function rescaleGroupForInnerCols(
  group: DashboardGroup,
  fromCols: number,
  toCols: number
): DashboardGroup {
  if (fromCols === toCols || fromCols <= 0 || toCols <= 0) return group;
  return {
    ...group,
    widgets: group.widgets.map((widget) => ({
      ...widget,
      layout: rescaleRect(widget.layout, fromCols, toCols)
    }))
  };
}

/**
 * 上から読む順に詰め直して、すべてを `maxRows` 行の中へ収める。
 *
 * 1画面フィットで行数を減らすと、下にあったものが画面外へ出て触れなくなる。
 * 高さが上限を超えるものは上限まで縮め、それから空いている場所を探して置き直す。
 * 空きが無ければ重ねてでも中に入れる（画面外に置き去りにするよりは触れる方がよい）。
 */
function clampRects(
  items: readonly { id: string; layout: GridRect }[],
  cols: number,
  maxRows: number
): Map<string, GridRect> {
  const rows = Math.max(1, maxRows);
  const placed: GridRect[] = [];
  const result = new Map<string, GridRect>();

  const ordered = [...items].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);

  for (const item of ordered) {
    const h = Math.min(item.layout.h, rows);
    const w = Math.min(item.layout.w, cols);
    const current = { ...item.layout, w, h };

    // 元の位置のまま収まっていて、他とも重ならないなら動かさない（不要な移動は驚きになる）
    const fitsAsIs = current.y + h <= rows && !placed.some((rect) => rectsOverlap(current, rect));
    if (fitsAsIs) {
      placed.push(current);
      result.set(item.id, current);
      continue;
    }

    const slot = findFreeSlot(placed, { w, h }, cols);
    const next = slot.y + h <= rows ? { ...current, ...slot } : { ...current, x: 0, y: rows - h };
    placed.push(next);
    result.set(item.id, next);
  }
  return result;
}

/** キャンバスの行数上限にグループを収める（1画面フィットで行数を減らしたとき） */
export function clampBodyToRows(body: DashboardBody, cols: number, rows: number): DashboardBody {
  const next = clampRects(body.groups, cols, rows);
  return {
    ...body,
    groups: body.groups.map((group) => ({ ...group, layout: next.get(group.id) ?? group.layout }))
  };
}

/** グループの内側行数にウィジェットを収める（innerRows を減らしたとき） */
export function clampGroupToInnerRows(group: DashboardGroup): DashboardGroup {
  const next = clampRects(group.widgets, group.innerCols, group.innerRows);
  return {
    ...group,
    widgets: group.widgets.map((widget) => ({
      ...widget,
      layout: next.get(widget.id) ?? widget.layout
    }))
  };
}
