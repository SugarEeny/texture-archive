import type { ReactNode } from 'react';

interface Props {
  /** 要確認セクション（ImportReviewSection） */
  review: ReactNode;
  /** そのまま入るセクション（ImportReadySection） */
  ready: ReactNode;
  /** 採録との紐付けセクション（CollectedFooterSection）。採録由来でなければ null */
  collected: ReactNode | null;
}

/**
 * 取り込みダイアログの本文レイアウトだけを持つ部品（デザイン案 B・左右 2 列）。
 * 何を出すか（判断）は持たず、渡された 3 つの ReactNode を並べるだけ。
 *
 * 列に分けるかどうかは**ビューポートではなくモーダル自身の幅**で決める。外側
 * （MetadataImportContent）に `@container` を置き、ここは `@3xl:` で切り替える。
 * ビューポート 768px でもモーダルは `w-[min(56rem,90vw)]` により 691px にしかならず、
 * ビューポート基準の `md:` 等では右列が潰れてしまうため。
 *
 * @3xl 未満（コンテナ幅 48rem 未満・モーダルは 90vw の SP など）では縦積みにし、
 * DOM 順をそのまま「要確認 → 紐付け → そのまま入る」にする。`display: contents` や
 * `order` で見た目の順序だけ入れ替えることはしない — 縦積み時は本文全体を 1 本の
 * スクロール容器に畳みたく（列ごとに入れ子スクロールを作らない）、そのためには
 * DOM 順と表示順を一致させておく必要があるため。
 */
export function ImportDialogBody({ review, ready, collected }: Props) {
  return (
    <div
      data-testid='import-dialog-body'
      className='flex min-h-0 flex-1 flex-col overflow-y-auto @3xl:flex-row @3xl:overflow-hidden'
    >
      <div
        data-testid='import-dialog-left'
        className='flex shrink-0 flex-col gap-4 px-5 py-4 @3xl:w-96 @3xl:overflow-y-auto @3xl:border-r @3xl:border-border'
      >
        {review}
        {collected}
      </div>
      <div
        data-testid='import-dialog-right'
        className='px-5 pb-4 pt-0 @3xl:min-w-0 @3xl:flex-1 @3xl:overflow-y-auto @3xl:pt-4'
      >
        {ready}
      </div>
    </div>
  );
}
