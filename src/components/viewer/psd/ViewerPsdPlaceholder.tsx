/**
 * 責務: 未表示の psd ページのプレースホルダー。画像の縦横比（不明なら既定の箱）の箱の中央に、
 *       PSD バッジ・ファイル名・「W × H · サイズ」・表示ボタンを出す。
 *       箱はレイアウト用で枠は描かない（大きな psd で画面を点線が囲むのを避けた、ユーザー判断）
 * 利用元: ViewerPageImage（`view.kind === 'psd-placeholder'` のとき）
 * 依存: なし（`onReveal` は呼び出し側が `pageSource.reveal(page)` を渡す）
 * 注意: 操作部品になるのは表示ボタンだけ（`VIEWER_INTERACTIVE_ATTR` + pointer-events-auto +
 *       click/dblclick の stopPropagation）。枠自体は素通しのままにし、タップでのページ送りや
 *       上部バーの開閉が効くようにする（ViewerSlide のルートが pointer-events-none のため、
 *       ここで何もしなければ既定で素通しになる）
 */
import type { CSSProperties } from 'react';
import { File, Eye } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/button';
import { VIEWER_INTERACTIVE_ATTR } from '../../../hooks/viewer/gestureCore';

/** 原寸・箱の寸法が不明なときの既定サイズ */
const DEFAULT_WIDTH = 360;
const DEFAULT_HEIGHT = 240;

interface Props {
  fileName: string | null;
  /** 「W × H · サイズ」（formatPageFileMeta 済み）。不明な項目があれば省略される */
  meta: string | null;
  onReveal: () => void;
  className?: string;
  style?: CSSProperties;
}

export function ViewerPsdPlaceholder({ fileName, meta, onReveal, className, style }: Props) {
  const hasSize = style?.width != null && style?.height != null;
  const boxStyle: CSSProperties = hasSize
    ? style
    : { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT, ...style };

  return (
    <div
      className={cn('@container relative flex max-w-full items-center justify-center', className)}
      style={boxStyle}
    >
      <div className='flex flex-col items-center gap-2 px-4 text-center'>
        <span className='rounded-sm bg-on-art-scrim px-1.5 py-0.5 text-[11px] leading-none font-bold text-on-art-fg'>
          PSD
        </span>
        <File className='size-6 text-on-art-fg/60' />
        <div className='flex flex-col items-center gap-0.5'>
          <span className='text-sm font-bold text-on-art-fg'>{fileName ?? 'PSD ファイル'}</span>
          {meta && <span className='text-xs text-on-art-fg/60'>{meta}</span>}
        </div>
        <Button
          type='button'
          {...{ [VIEWER_INTERACTIVE_ATTR]: '' }}
          onClick={(e) => {
            e.stopPropagation();
            onReveal();
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className='pointer-events-auto mt-1 h-9 gap-1.5 @max-xs:h-8'
        >
          <Eye className='size-3.5' />
          <span className='@max-xs:hidden'>この PSD を表示する</span>
          <span className='hidden @max-xs:inline'>PSD を表示する</span>
        </Button>
      </div>
    </div>
  );
}
