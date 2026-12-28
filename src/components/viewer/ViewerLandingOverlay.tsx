import { useEffect, useState } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';

/** ViewerCanvas の画像読み込みスピナーと同じ遅延。速ければ何も見せない */
const LANDING_SPINNER_DELAY_MS = 150;

interface Props {
  delayMs?: number;
}

/**
 * `?page=N` の着地が確定する（ページメタ / ComicInfo / DB 属性が揃う）までページの上に被せる面。
 * 面は即座に被せて暫定の組み方のページを見せず、スピナーだけ遅らせて出す
 * （先行フェッチで普段は数十 ms で確定するため、多くの場合は何も見えないまま消える）。
 * 地の色はビューアサーフェスと同じ黒（絵の上の文脈なので on-art の固定色）。
 */
export function ViewerLandingOverlay({ delayMs = LANDING_SPINNER_DELAY_MS }: Props) {
  const [showSpinner, setShowSpinner] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSpinner(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  return (
    <div
      data-testid='viewer-landing-overlay'
      aria-busy='true'
      className='absolute inset-0 z-30 flex items-center justify-center bg-black'
    >
      {showSpinner && (
        <div
          data-testid='viewer-landing-spinner'
          className='rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg'
        >
          <BrandSpinner size={32} />
        </div>
      )}
    </div>
  );
}
