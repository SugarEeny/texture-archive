import { useEffect, useMemo } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import { FileText, Music } from 'lucide-react';
import { isAudioFile, isImageFile, isVideoFile } from '../../utils/fileUtils';
import { PreviewImage } from './PreviewImage';
import { PreviewVideo } from './PreviewVideo';
import { useAudioCover } from './useAudioCover';
import { useObjectUrl } from './useObjectUrl';
import type { ThumbnailSubject } from './resolveThumbnailChoice';
import type { SelectedItem } from './types';

interface Props {
  subject: ThumbnailSubject | null;
  /** subject が変わったら動画・音声のプレビューを作り直すための鍵（選択行の key） */
  subjectKey: string | null;
  /** 画像・エントリ・サーバーページの表示 URL（呼び出し側が解決。未生成なら undefined） */
  imageUrl?: string;
  /** エントリの展開待ち */
  isExtracting?: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** 動画の fps の置き場（useFilePicker.videoFpsRef） */
  videoFpsRef?: MutableRefObject<number | null>;
  /** 音声のジャケット画像を手放す関数の置き場（設定時に useFilePicker.pick が呼ぶ） */
  detachCoverRef: MutableRefObject<(() => string | null) | null>;
}

const FACE =
  'relative grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden rounded-xl border border-border bg-muted';

function PreviewAudio({
  file,
  detachCoverRef
}: {
  file: File;
  detachCoverRef: Props['detachCoverRef'];
}) {
  const item = useMemo<SelectedItem>(() => ({ type: 'file', file }), [file]);
  const { coverUrl, audioUrl, detachCover } = useAudioCover(item);
  useEffect(() => {
    detachCoverRef.current = detachCover;
    return () => {
      detachCoverRef.current = null;
    };
  }, [detachCover, detachCoverRef]);
  return (
    <div className={FACE}>
      <div className='flex w-full flex-col items-center gap-3 px-4'>
        {coverUrl ? (
          <img
            data-testid='preview-audio-cover'
            src={coverUrl}
            alt=''
            className='max-h-60 max-w-full rounded-sm object-contain'
          />
        ) : (
          <Music
            data-testid='preview-audio-icon'
            className='size-10 text-muted-foreground opacity-40'
          />
        )}
        <audio
          data-testid='preview-audio'
          src={audioUrl ?? undefined}
          controls
          className='w-full'
        />
      </div>
    </div>
  );
}

/** ファイル一覧モーダルの右面（沈んだ面 bg-muted）。画像 = PreviewImage / 動画 / 音声 = ジャケット + audio / 空状態 */
export function PreviewPane({
  subject,
  subjectKey,
  imageUrl,
  isExtracting,
  videoRef,
  videoFpsRef,
  detachCoverRef
}: Props) {
  // previewUrls に無い手元の画像（編集ページで足した直後など）は自分で object URL を作る
  const localImage =
    !imageUrl && subject?.kind === 'file' && isImageFile(subject.file.name) ? subject.file : null;
  const localImageUrl = useObjectUrl(localImage);
  if (!subject) {
    return (
      <div data-testid='preview-empty' className={FACE}>
        <div className='flex flex-col items-center gap-2 text-xs text-muted-foreground'>
          <FileText className='size-8 opacity-30' />
          <span>ファイルを選択</span>
        </div>
      </div>
    );
  }
  const isVideo =
    subject.kind === 'serverVideo' || (subject.kind === 'file' && isVideoFile(subject.file.name));
  if (isVideo) {
    return (
      <PreviewVideo
        key={subjectKey}
        subject={subject}
        videoRef={videoRef}
        videoFpsRef={videoFpsRef}
      />
    );
  }
  if (subject.kind === 'file' && isAudioFile(subject.file.name)) {
    return <PreviewAudio key={subjectKey} file={subject.file} detachCoverRef={detachCoverRef} />;
  }
  const name =
    subject.kind === 'file' ? subject.file.name : subject.kind === 'entry' ? subject.entryName : '';
  return (
    <div className={FACE}>
      <PreviewImage
        previewUrl={imageUrl ?? localImageUrl ?? undefined}
        isImage={subject.kind !== 'file' || isImageFile(name)}
        isExtracting={isExtracting}
        imgTestId='preview-image'
      />
    </div>
  );
}
