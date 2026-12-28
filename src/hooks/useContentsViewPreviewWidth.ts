/**
 * 責務: 作品一覧の表示設定の実効幅（実寸プレビュー用）を見積もる
 * 利用元: ContentsViewFields（表示設定ドロワー専用。/settings の「作品一覧」カテゴリは
 *       2026-08 の設計変更で廃止し、この端末のドロワーだけが編集入口になった）
 * 依存: #main-scroll-container（AppLayout が持つスクロール親）
 * 注意: 一覧のグリッドはサイドバー（250px）分だけビューポートより狭いため window.innerWidth では
 *       ずれる。スクロール親の実幅から一覧側の左右パディング合計を引いて近似する。パディングは
 *       表示形式によって異なる（card/list/compact は固定 1.25rem×2=40px 固定、tile はグリッド
 *       ルート自身が持つ外周余白 tile.gapPx×2）ため、呼び出し側（ContentsViewFields）が
 *       今の表示形式に応じた値を渡す。
 *       window の resize ではなく ResizeObserver で監視するのが要。サイドバーの開閉は
 *       ml-[250px] の付け外しでスクロール親の幅だけを変えるため resize イベントが発火せず、
 *       グリッド本体（ResizeObserver）だけ追従してプレビュー表示が取り残される。
 *       setState は RO コールバックに閉じる（react-hooks/set-state-in-effect。RO は observe 時に
 *       初回発火するため手動の初回計測は不要）。
 */
import { useEffect, useState } from 'react';

/** card/list/compact の contents-list-wrapper が持つ左右パディング（1.25rem × 2） */
export const CARD_HORIZONTAL_PADDING_PX = 40;

export function useContentsViewPreviewWidth(horizontalPaddingPx: number): number | null {
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    let raf = 0;
    let observer: ResizeObserver | null = null;
    const attach = () => {
      const el = document.getElementById('main-scroll-container');
      if (!el) {
        // まだ DOM に無いタイミング（HMR 再マウント等）は次フレームで再試行する。
        // documentElement で代替するとサイドバー幅が引かれず、以後ずっと過大な値を出し続ける
        raf = requestAnimationFrame(attach);
        return;
      }
      observer = new ResizeObserver(([entry]) => {
        const next = Math.max(0, entry.contentRect.width - horizontalPaddingPx);
        setWidth((prev) => (prev === next ? prev : next));
      });
      observer.observe(el);
    };
    attach();
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [horizontalPaddingPx]);

  return width;
}
