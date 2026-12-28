import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

/**
 * 届いたプランのサムネイル（64×40）。画像が無い・読めない時はアイコンの箱にする。
 * 箱の寸法は画像の有無・縦横比に関係なく変えない（行の高さを一定に保つ）。
 */
export function PlanThumb({ src }: { src: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = src !== null && failedSrc !== src;
  return (
    <span className='flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-muted-foreground'>
      {showImage ? (
        <img
          src={src}
          alt=''
          loading='lazy'
          onError={() => setFailedSrc(src)}
          className='size-full object-contain'
        />
      ) : (
        <ImageIcon size={16} aria-hidden='true' />
      )}
    </span>
  );
}
