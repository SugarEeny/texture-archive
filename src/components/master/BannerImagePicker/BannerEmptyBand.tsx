import type { DragEventHandler } from 'react';
import { ImagePlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BANNER_PICKER_PRESETS, type BannerPickerPreset } from './bannerPickerPresets';

export interface BannerDropHandlers {
  onDragOver: DragEventHandler<HTMLElement>;
  onDragLeave: DragEventHandler<HTMLElement>;
  onDrop: DragEventHandler<HTMLElement>;
}

interface Props {
  /** 状態で変わる枠色（エラー / ドラッグ中 / 変更あり）。無ければ既定の破線色 */
  tone: string | undefined;
  drop: BannerDropHandlers;
  onOpen: () => void;
  preset?: BannerPickerPreset;
}

/**
 * バナー未設定の帯（高さ 40px の破線）と補足文。
 * button なのでキーボードでも選べる。ドラッグ中に子要素へ入って dragleave が
 * 発火し続けないよう、中身は pointer-events-none にする。
 */
export function BannerEmptyBand({ tone, drop, onOpen, preset = 'planBanner' }: Props) {
  const { hint, bandHeight } = BANNER_PICKER_PRESETS[preset];
  return (
    <div className='flex flex-col gap-1.5'>
      <button
        type='button'
        onClick={onOpen}
        {...drop}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong text-sm text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50',
          bandHeight,
          tone
        )}
      >
        <ImagePlus size={16} className='pointer-events-none' aria-hidden='true' />
        <span className='pointer-events-none'>画像を選択、またはドロップ</span>
      </button>
      <p className='text-xs text-muted-foreground'>{hint}</p>
    </div>
  );
}
