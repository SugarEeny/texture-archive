/**
 * レイヤーサムネイルのスプライト（`api.getPsdLayerThumbsUrl`。ネイティブセル 48px 四方）から
 * 1 セルだけを切り出して表示する。表示寸法（`size`）はネイティブセルと異なってよく、
 * `background-size` を `columns * size` に指定し `auto` で高さを追従させることで、
 * 総行数を知らなくても正方形セルの縦横比を保ったまま拡縮できる
 * （スプライト全体の height は `columns:48 = 全体幅:全体高さ` の比のまま `auto` に委ねる）。
 * 背景は中立の面（`FLOATING_INSET` — 浮遊パネル既存の凹み面トークン）。
 * 透過チェッカー柄はこのデザインシステムに前例が無く、市松模様を新設するより既存トークンに
 * 寄せる（`.claude/rules/ui-design.md`: 色は index.css / design_system.md の値を使う）
 */
import { memo } from 'react';
import { cn } from '@/lib/utils';
import { api } from '../../../services/api';
import { FLOATING_INSET } from '../floatingMenuStyles';

interface Props {
  contentId: number;
  page: number;
  stamp: string;
  /** スプライト内のセル番号（0始まり） */
  thumb: number;
  /** スプライトの列数 */
  columns: number;
  /** 表示寸法（正方形、px） */
  size: number;
  alt: string;
  className?: string;
}

export const ViewerLayerThumb = memo(function ViewerLayerThumb({
  contentId,
  page,
  stamp,
  thumb,
  columns,
  size,
  alt,
  className
}: Props) {
  const cols = Math.max(1, columns);
  const col = thumb % cols;
  const row = Math.floor(thumb / cols);
  const url = api.getPsdLayerThumbsUrl(contentId, page, stamp);

  return (
    <div
      role='img'
      aria-label={alt}
      className={cn('rounded-sm', FLOATING_INSET, className)}
      style={{
        width: size,
        height: size,
        backgroundImage: `url(${url})`,
        backgroundSize: `${cols * size}px auto`,
        backgroundPosition: `-${col * size}px -${row * size}px`,
        backgroundRepeat: 'no-repeat'
      }}
    />
  );
});
