import { Archive, FileText, Image as ImageIcon, Music } from 'lucide-react';
import { SquareThumb } from '../common/SquareThumb';
import { api } from '../../services/api';
import { pagePreviewUrl } from '../edit-content/ExistingEditSlotContent/variantPageThumbnail';
import { initialFrameMs } from './usePreviewVideoTransport';
import { useLocalVideoThumbnail } from './useLocalVideoThumbnail';
import { useObjectUrl } from './useObjectUrl';
import type { PickerRow } from './pickerTypes';

const THUMB = 'size-8 w-8 shrink-0 rounded-sm';

const Box = ({ src, fallback }: { src?: string | null; fallback?: React.ReactNode }) => (
  <SquareThumb src={src} alt='' fallback={fallback} className={THUMB} />
);

/** previewUrls に無い手元の画像は、行ごとに object URL を作って表示する（行が消えたら revoke） */
function LocalImageThumb({ file }: { file: File }) {
  const url = useObjectUrl(file);
  return <Box src={url} fallback={<ImageIcon className='size-4' />} />;
}

function LocalVideoThumb({ file, offsetMs }: { file: File; offsetMs: number }) {
  const { thumbUrl } = useLocalVideoThumbnail(file, offsetMs);
  return <Box src={thumbUrl} fallback={<FileText className='size-4' />} />;
}

interface Props {
  row: PickerRow;
  /** 手元の画像の既存プレビュー URL（usePreviewUrls 所有。ここでは revoke しない） */
  previewUrl?: string;
  /** 動画の最初の位置（useVideoThumbnailOffset） */
  videoOffsetMs: number;
}

/**
 * 行の 32px サムネ（正方形 + contain）。
 * 画像 = previewUrl か object URL / 動画 = フレーム / サーバーのページ = 軽量 URL / それ以外はアイコン。
 */
export function FileListRowThumb({ row, previewUrl, videoOffsetMs }: Props) {
  switch (row.kind) {
    case 'local-file':
      if (row.media === 'image') {
        return previewUrl ? (
          <Box src={previewUrl} />
        ) : (
          <LocalImageThumb key={row.key} file={row.file} />
        );
      }
      if (row.media === 'video')
        return <LocalVideoThumb file={row.file} offsetMs={videoOffsetMs} />;
      if (row.media === 'audio') return <Box fallback={<Music className='size-4' />} />;
      return <Box fallback={<FileText className='size-4' />} />;
    case 'server-video': {
      const ms = initialFrameMs(videoOffsetMs, (row.file.length ?? 0) / 1000);
      return <Box src={api.getVideoFrameUrl(row.contentId, row.fileIndex, ms)} />;
    }
    case 'server-page':
      return <Box src={pagePreviewUrl(row.contentId, row.page)} />;
    case 'local-entry':
      return <Box fallback={<ImageIcon className='size-4' />} />;
    case 'local-archive':
    case 'server-archive':
      return <Box fallback={<Archive className='size-4' />} />;
  }
}
