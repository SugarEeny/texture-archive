/**
 * 責務: ページを 1 枚描く部品。ViewerPageSourceContext から得た表示内容（画像 / psd
 *       プレースホルダー）に応じて、`<img>`・`ViewerPageError`（失敗）・
 *       `ViewerPsdPlaceholder`（未表示の psd）を出す。表示済みの psd ページが読み込み中の
 *       間は `ViewerPsdLoading` を重ね、その裏で img の取得・load 自体は走らせる
 * 利用元: ViewerSlide / ViewerVerticalScrollSlots
 * 依存: useViewerPageSource（表示内容 / ダウンロード URL の解決）/ ViewerPageError（失敗時の
 *       カード）/ psd/ViewerPsdPlaceholder・psd/ViewerPsdLoading
 * 注意:
 *   - src が変わったら `ViewerThumbImage` の trackedSrc と同じパターンで、描画フェーズ中に
 *     （effect ではなく）同期的に status を 'loading' へ戻す。前ページの status（特に
 *     'error'）を新しい src へ持ち込まない
 *   - imgRef（呼び出し側の callback ref。拡大時の補間 useImageRenderingRef 用）は
 *     React 19 のクリーンアップ戻り値付き callback ref。素通しでなく合成し、
 *     内部の imgElRef（img.complete 確認用）とは別に、呼び出し側の cleanup も必ず呼ぶこと
 *   - 呼び出し側（ViewerSlide / ViewerVerticalScrollSlots）が今 <img> に直接当てている
 *     className / style（getImgStyle 等）は img へそのまま渡す。エラー時・未表示 psd 時は
 *     同じ style（寸法）をラッパ／ViewerPsdPlaceholder に当てて箱の大きさを変えない
 *   - 表示済み psd ページ（view.psdName あり）かどうかは status（読み込み中/済み）に依らず
 *     安定した値なので、ラッパ div の有無をこれで決める（status で決めると読み込み完了時に
 *     ラッパが消えて img が remount され、暗転防止が崩れる）
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefCallback } from 'react';
import { useViewerPageSource } from '../../contexts/ViewerPageSourceContext';
import { ViewerPageError } from './ViewerPageError';
import { ViewerPsdPlaceholder } from './psd/ViewerPsdPlaceholder';
import { ViewerPsdLoading } from './psd/ViewerPsdLoading';
import type { PageQuality } from '../../types/pageQuality';

type Status = 'loading' | 'loaded' | 'error';

interface Props {
  contentId: number;
  page: number;
  quality?: PageQuality;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  draggable?: boolean;
  loading?: 'lazy' | 'eager';
  onLoad?: () => void;
  /** 呼び出し側の callback ref（拡大時の補間用）。省略可にしない（渡し忘れ防止、ViewerSlide と同方針） */
  imgRef: RefCallback<HTMLImageElement>;
}

export function ViewerPageImage({
  contentId,
  page,
  quality,
  alt,
  className,
  style,
  draggable = false,
  loading,
  onLoad,
  imgRef
}: Props) {
  const pageSource = useViewerPageSource(contentId);
  const view = pageSource.viewFor(page, quality);
  const src = view.kind === 'image' ? view.src : null;

  const [status, setStatus] = useState<Status>('loading');
  const [trackedSrc, setTrackedSrc] = useState(src);
  const imgElRef = useRef<HTMLImageElement>(null);

  // src 変更を描画フェーズで検知して同期的に loading へリセット（前ページの error 等を持ち込まない）
  if (src !== trackedSrc) {
    setTrackedSrc(src);
    setStatus('loading');
  }

  // キャッシュ済み画像は onLoad を取りこぼすことがあるため paint 前に complete を確認
  useLayoutEffect(() => {
    const img = imgElRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- paint 前に img.complete を確認する DOM 同期
    if (img?.complete && img.naturalWidth > 0) setStatus('loaded');
  }, [src]);

  // 呼び出し側の callback ref（クリーンアップ戻り値を持つ）を internal ref と合成する
  const setRefs = useCallback<RefCallback<HTMLImageElement>>(
    (el) => {
      imgElRef.current = el;
      const cleanup = imgRef(el);
      return () => cleanup?.();
    },
    [imgRef]
  );

  if (view.kind === 'psd-placeholder') {
    return (
      <ViewerPsdPlaceholder
        fileName={view.fileName}
        meta={view.meta}
        onReveal={() => pageSource.reveal(page)}
        className={className}
        style={style}
      />
    );
  }

  if (status === 'error') {
    return (
      <div className='flex items-center justify-center' style={style}>
        <ViewerPageError src={view.src} downloadUrl={pageSource.downloadUrlFor(page)} />
      </div>
    );
  }

  const isPsdPage = view.psdName !== null;
  const isPsdLoading = isPsdPage && status === 'loading';

  const img = (
    <img
      ref={setRefs}
      src={view.src}
      alt={alt}
      className={
        isPsdPage ? `h-full w-full object-contain${isPsdLoading ? ' invisible' : ''}` : className
      }
      style={isPsdPage ? undefined : style}
      draggable={draggable}
      loading={loading}
      onLoad={() => {
        setStatus('loaded');
        onLoad?.();
      }}
      onError={() => setStatus('error')}
    />
  );

  if (!isPsdPage) return img;

  return (
    <div className='relative' style={style}>
      {isPsdLoading && (
        <div className='absolute inset-0 flex items-center justify-center'>
          <ViewerPsdLoading name={view.psdName} />
        </div>
      )}
      {img}
    </div>
  );
}
