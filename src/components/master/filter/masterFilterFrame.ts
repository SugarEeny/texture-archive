/**
 * 絞り込みドロワーを持つマスタ一覧の枠。ドロワーは一覧の上に重ね、**一覧の幅は開閉で変えない**。
 * 左右に空きがある広い画面では、その空きの分だけ一覧を左へ寄せて隠れる所を減らす。
 *
 * 仕組み: 一覧（縮まない）の左右に伸び縮みする余白を疑似要素で置き、開いている間は右の余白に
 * ドロワー幅（MasterFilterDrawer の `lg:w-110` / `xl:w-130`）を求めさせる。空きが足りなければ
 * 右の余白だけが縮む。ドロワーの `right-4` と間隔 16px は、ページの右の余白（sm 以上 2rem）が受け持つ。
 */
const FRAME =
  'flex before:grow before:basis-0 after:grow after:shrink after:basis-0 after:transition-[flex-basis]';

/** ページのルート div に付ける。直下は MASTER_FILTER_CONTENT の 1 つだけにする（閉じたダイアログは可） */
export function masterFilterFrame(filterOpen: boolean): string {
  return filterOpen ? `${FRAME} lg:after:basis-110 xl:after:basis-130` : FRAME;
}

/** 一覧の列。`shrink-0` が「幅を変えない」の本体 */
export const MASTER_FILTER_CONTENT = 'flex h-full w-full max-w-5xl shrink-0 flex-col';
