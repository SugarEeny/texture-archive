import { useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { subscriptionPlanBannerUrl } from '@/utils/bannerImage';

interface Props {
  plan: { id: number; bannerPath: string | null };
}

/**
 * プラン一覧の行頭に置く 2:1 の固定枠（バナー画像 or 未設定のアイコン）。96×48（行が狭いとき）→ 128×64
 * （`@sm`）。本文（3 行・64px）の高さに合わせてあり、広い側では枠が本文と同じ高さになる。
 *
 * 大きさは**画面幅ではなく行自身の幅**で切り替える（`@sm` = 親の `@container` が 384px 以上）。
 * 2 列表示や絞り込みドロワーで行が狭くなるため。**未設定でも枠は出す**（行頭の位置と行の高さを揃える）。
 * 画像は `object-contain` で切らずに収める。
 */
export function PlanBannerThumb({ plan }: Props) {
  const src = subscriptionPlanBannerUrl(plan);
  // 読み込みに失敗した URL を覚える。src と比べるので、差し替えで URL が変われば effect なしで復帰する
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src !== null && src !== failedSrc;

  return (
    <div
      data-testid='plan-banner-thumb'
      className='flex h-12 w-24 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted @sm:h-16 @sm:w-32'
    >
      {showImage ? (
        <img
          src={src}
          alt=''
          loading='lazy'
          decoding='async'
          className='h-full w-full object-contain'
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <ImageIcon
          data-testid='plan-banner-placeholder'
          size={16}
          aria-hidden='true'
          className='text-muted-foreground/50'
        />
      )}
    </div>
  );
}
