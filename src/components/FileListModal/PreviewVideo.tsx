import type { MutableRefObject, RefObject } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { formatTimePrecise } from '../../utils/formatTime';
import { VideoTransport } from './VideoTransport';
import { usePreviewVideoTransport } from './usePreviewVideoTransport';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

interface Props {
  subject: ThumbnailSubject;
  /** useFilePicker.videoRef。設定時にここの currentTime / 要素を読む */
  videoRef: RefObject<HTMLVideoElement | null>;
  /** 再生記述子の fps を書き込む先（useFilePicker.videoFpsRef） */
  videoFpsRef?: MutableRefObject<number | null>;
}

/**
 * 動画のプレビュー（絵の面 + 操作帯）。transport は <video> を描画するここでだけ呼ぶので、
 * 呼び出し側は subject ごとに key を付けて作り直すこと。
 */
export function PreviewVideo({ subject, videoRef, videoFpsRef }: Props) {
  const transport = usePreviewVideoTransport(subject, videoRef, videoFpsRef);
  const busy = transport.descriptor != null && (transport.seeking || transport.buffering);
  return (
    <div className='flex h-full min-h-0 flex-col gap-3'>
      <div className='relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-xl border border-border bg-muted'>
        <video
          ref={videoRef}
          data-testid='preview-video'
          playsInline
          preload='auto'
          className='max-h-full max-w-full'
        />
        <span className='absolute top-3 left-3 rounded-sm bg-on-art-scrim px-1.5 text-[11px] leading-[18px] font-medium text-on-art-fg tabular-nums'>
          {formatTimePrecise(transport.currentTime)}
        </span>
        {busy && (
          <div
            data-testid='preview-video-busy'
            className='absolute text-on-art-fg'
            role='status'
            aria-label='読み込み中'
          >
            <BrandSpinner size={24} />
          </div>
        )}
        {transport.error && (
          <p className='absolute text-sm text-muted-foreground'>この動画は読み込めませんでした</p>
        )}
      </div>
      <VideoTransport transport={transport} />
    </div>
  );
}
