import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { Button } from '../ui/button';
import { formatSize } from '../../utils/fileUtils';
import { formatTimePrecise } from '../../utils/formatTime';
import type { CanPick } from './resolveThumbnailChoice';

interface Props {
  name: string | null;
  size: number | null;
  /** 動画のとき「12:34.56 のフレームを設定します」を足す */
  isVideo: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** 選択が変わったら <video> が作り直されるので、購読し直すための鍵 */
  subjectKey: string | null;
  /** null は何も選んでいない */
  pickability: CanPick | null;
  isCurrentSelected: boolean;
  onPick: () => void;
}

/** 再生位置の表示だけをここで購読する（時間が進んでも他の部品は再レンダーしない） */
function FrameHint({
  videoRef,
  subjectKey,
  sizeText
}: Pick<Props, 'videoRef' | 'subjectKey'> & { sizeText: string }) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => setSec(video.currentTime);
    const events = ['timeupdate', 'seeked', 'loadedmetadata'];
    events.forEach((e) => video.addEventListener(e, sync));
    return () => events.forEach((e) => video.removeEventListener(e, sync));
  }, [videoRef, subjectKey]);
  return (
    <>
      {sizeText && `${sizeText} · `}
      {formatTimePrecise(sec)} のフレームを設定します
    </>
  );
}

/** ファイル一覧モーダルのフッター（面なし・罫線のみ）。主ボタンは 1 つだけ */
export function FileListFooter({
  name,
  size,
  isVideo,
  videoRef,
  subjectKey,
  pickability,
  isCurrentSelected,
  onPick
}: Props) {
  const sizeText = size != null ? formatSize(size) : '';
  const canPickNow = pickability?.ok === true;
  return (
    <div className='flex shrink-0 items-center gap-3 border-t border-border px-4 py-3 max-sm:flex-col max-sm:items-stretch sm:h-16 sm:py-0'>
      <div className='min-w-0 grow'>
        {name && (
          <div className='truncate text-sm font-semibold max-sm:hidden' title={name}>
            {name}
          </div>
        )}
        <div className='truncate text-xs font-medium text-muted-foreground'>
          {isVideo ? (
            <FrameHint videoRef={videoRef} subjectKey={subjectKey} sizeText={sizeText} />
          ) : (
            sizeText
          )}
        </div>
        {pickability && !pickability.ok && (
          <div role='alert' className='truncate text-xs font-medium text-destructive'>
            {pickability.reason}
          </div>
        )}
      </div>
      <Button
        type='button'
        disabled={!canPickNow}
        onClick={onPick}
        className='rounded-lg max-sm:h-11 sm:h-10'
      >
        {isCurrentSelected ? '再設定して閉じる' : 'サムネイルに設定して閉じる'}
      </Button>
    </div>
  );
}
