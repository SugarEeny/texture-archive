import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { BannerDropHandlers } from './BannerEmptyBand';
import { BANNER_PICKER_PRESETS, type BannerPickerPreset } from './bannerPickerPresets';

interface Props {
  url: string;
  /** 新しく選んだ直後だけ実ファイル名。登録済みの画像は実名を保存していないので null */
  fileName: string | null;
  tone: string | undefined;
  drop: BannerDropHandlers;
  onOpen: () => void;
  onClear: () => void;
  preset?: BannerPickerPreset;
}

// クラスは静的な文字列で書く（JIT が拾えるように）。@lg は欄の列が持つ @container に対する幅
const LAYOUT_CLASS = {
  stacked: {
    wrap: 'flex flex-col gap-2',
    info: 'flex items-center justify-between gap-3'
  },
  beside: {
    wrap: 'flex flex-col gap-2 @lg:grid @lg:grid-cols-[240px_minmax(0,1fr)] @lg:items-center @lg:gap-6',
    info: 'flex items-center justify-between gap-3 @lg:flex-col @lg:items-start @lg:justify-start @lg:gap-2'
  }
} as const;

/**
 * 設定済みのプレビュー（比は preset による・切らずに object-contain）と、ファイル名・寸法・「差し替える」「クリア」。
 * stacked はプレビューの下に情報、beside は広い時にプレビュー（240px）の右に情報とヒント。
 * プレビューへのドロップでも差し替えられる。
 */
export function BannerImagePreview({
  url,
  fileName,
  tone,
  drop,
  onOpen,
  onClear,
  preset = 'planBanner'
}: Props) {
  const { previewAspect, previewAlt, hint, layout } = BANNER_PICKER_PRESETS[preset];
  // 寸法は onLoad で測る。src と一緒に持つので、差し替えた直後に古い寸法は出ない（effect 不要）
  const [dims, setDims] = useState<{ src: string; w: number; h: number } | null>(null);
  const sizeLabel = dims?.src === url ? `${dims.w} × ${dims.h} px` : '';

  return (
    <div className={LAYOUT_CLASS[layout].wrap}>
      <div
        {...drop}
        className={cn(
          'w-full overflow-hidden rounded-lg border border-border bg-muted transition-colors',
          previewAspect,
          tone
        )}
      >
        <img
          src={url}
          alt={previewAlt}
          className='pointer-events-none h-full w-full object-contain'
          onLoad={(e) =>
            setDims({ src: url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
          }
        />
      </div>
      <div className={LAYOUT_CLASS[layout].info}>
        <div className='min-w-0 text-xs'>
          <p className='truncate'>{fileName ?? '登録済みの画像'}</p>
          {/* 読み込み前も 1 行ぶんの高さを保つ（寸法が出た瞬間にガタつかない） */}
          <p className='min-h-4 text-muted-foreground'>{sizeLabel}</p>
        </div>
        <div className='flex shrink-0 gap-1'>
          <Button type='button' variant='outline' size='sm' onClick={onOpen}>
            差し替える
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-muted-foreground'
            onClick={onClear}
          >
            <X size={13} className='mr-1' />
            クリア
          </Button>
        </div>
        {layout === 'beside' && (
          <p className='hidden text-xs text-muted-foreground @lg:block'>{hint}</p>
        )}
      </div>
    </div>
  );
}
