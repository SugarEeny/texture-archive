import { useLayoutEffect, useRef, useState } from 'react';
import { FileExclamationPoint } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BrandSpinner } from '@/components/common/BrandSpinner';

type Status = 'loading' | 'loaded' | 'error';

interface Props {
  src: string;
  alt: string;
  /** ラッパ div に付与するクラス（サイズ・配置の基準） */
  className?: string;
  /** img 要素に付与するクラス（object-fit 等） */
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
  /** 読み込み中の表示の 1 辺の px。省略時は 24 */
  spinnerSize?: number;
  /** 読み込み中の表示の className（色の変更用）。省略時は `text-on-art-fg/60` */
  spinnerClassName?: string;
  /** img 要素の data-testid（テスト用）*/
  imgTestId?: string;
}

/**
 * サムネイル/ブックマーク一覧で使う画像。読み込み中はスピナー、
 * 失敗時はエラーアイコンを中央に重ねて表示する。
 * ビューア外（ファイル一覧モーダル等）でも汎用画像として再利用可。
 */
export function ViewerThumbImage({
  src,
  alt,
  className,
  imgClassName,
  loading,
  spinnerSize = 24,
  spinnerClassName = 'text-on-art-fg/60',
  imgTestId
}: Props) {
  const [status, setStatus] = useState<Status>('loading');
  const [trackedSrc, setTrackedSrc] = useState(src);
  const imgRef = useRef<HTMLImageElement>(null);

  // src 変更を描画フェーズで検知して同期的に loading へリセット（前画像の残留を防ぐ）
  if (src !== trackedSrc) {
    setTrackedSrc(src);
    setStatus('loading');
  }

  // キャッシュ済み画像は onLoad を取りこぼすことがあるため paint 前に complete を確認
  useLayoutEffect(() => {
    const img = imgRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- paint 前に img.complete を確認する DOM 同期
    if (img?.complete && img.naturalWidth > 0) setStatus('loaded');
  }, [src]);

  return (
    <div className={cn('relative', className)}>
      {status !== 'loaded' && (
        <div className='absolute inset-0 flex items-center justify-center'>
          {status === 'loading' ? (
            <BrandSpinner
              size={spinnerSize}
              data-testid='thumb-spinner'
              className={spinnerClassName}
            />
          ) : (
            <FileExclamationPoint
              data-testid='thumb-error'
              className='size-6 text-muted-foreground'
              aria-hidden
            />
          )}
        </div>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={loading}
        data-testid={imgTestId}
        draggable={false} // ドラッグ中の画像ゴースト抑止（スイープ選択と競合するため）
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
        className={cn(imgClassName, status !== 'loaded' && 'invisible')}
      />
    </div>
  );
}
