import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

/**
 * マスタ一覧の行頭に置く 28px 四方のアイコン枠（出版社・プラットフォーム・クリエイター）。`MasterItem` の `leading` に渡す。
 *
 * **ItemMedia で包まない**: image 型は `[&_img]:object-cover` を持ち、中の img の `object-contain` を負かして
 * 縦横比の違うアイコンを切り抜く。枠の寸法・地・overflow はここで持つ。
 *
 * 位置は従来の `MasterItem` の `media`（40px = size-10 のスロットに 28px を中央寄せ）と同じにしてある:
 * - `m-1.5` で 28px + 6px × 2 = 40px の場所を取る（行頭の位置・本文との間隔 22px が変わらない）
 * - 説明行がある行だけ `self-start` + `translate-y-0.5`（ItemMedia と同じ条件。2 行目以降が増えてもアイコンは先頭に寄る）
 */
export function MasterRowIcon({ children }: Props) {
  return (
    <div
      data-testid='master-row-icon'
      className='m-1.5 flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-muted group-has-[[data-slot=item-description]]/item:translate-y-0.5 group-has-[[data-slot=item-description]]/item:self-start'
    >
      {children}
    </div>
  );
}
