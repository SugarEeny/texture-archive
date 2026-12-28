import { useCallback, useMemo } from 'react';
import { CheckCircle2, Image, Play, X } from 'lucide-react';
import { useHoverNone } from '../../../hooks/useHoverNone';
import { SwipeActionRow } from '../../common/SwipeActionRow';
import { buildFileRowSwipeActions } from './fileRowSwipeActions';
import { formatSize, isImageFile, isVideoFile } from '../../../utils/fileUtils';

interface FileRowProps {
  file: File;
  slotId: string;
  fileIndex: number;
  previewUrl?: string;
  isThumbnail: boolean;
  hasThumbnail: boolean;
  onSetThumbnail: (file: File, previewUrl: string, entryName?: string) => void;
  /** 無ければ再生ボタン（スワイプ）とダブルクリック / タップでのモーダル起動を出さない */
  onOpenFileModal?: (slotId: string, initialFile?: File) => void;
  onRemoveFile: (slotId: string, fileIndex: number) => void;
}

export function FileRow({
  file,
  slotId,
  fileIndex,
  previewUrl,
  isThumbnail,
  hasThumbnail,
  onSetThumbnail,
  onOpenFileModal,
  onRemoveFile
}: FileRowProps) {
  const isImage = isImageFile(file.name);
  const isVideo = isVideoFile(file.name);
  const hoverNone = useHoverNone();

  // usePreviewUrls 所有の previewUrl はスロット切替・ページ離脱時に revoke されるため、
  // 長寿命なスロット state に保存する thumbnailPreview には独立した URL を渡す
  // （useAutoThumbnail の画像経路と同じ所有権モデル）。previewUrl は設定可否の判定にのみ使う。
  const setThumbnail = useCallback(() => {
    if (!isImage || !previewUrl) return;
    onSetThumbnail(file, URL.createObjectURL(file));
  }, [isImage, previewUrl, file, onSetThumbnail]);

  // デスクトップは設定済みの場合はスキップ。タッチ端末は動画だけ開く（画像は左スワイプのボタンで設定）
  const handleClick = () => {
    if (hoverNone) {
      if (isVideo) onOpenFileModal?.(slotId, file);
      return;
    }
    if (hasThumbnail) return;
    setThumbnail();
  };

  // ダブルクリックは強制上書き（動画はフレーム選択モーダルを開く）。タッチ端末では何もしない
  const handleDoubleClick = () => {
    if (hoverNone) return;
    if (isVideo) onOpenFileModal?.(slotId, file);
    else setThumbnail();
  };

  const canSetThumbnail = isImage && !!previewUrl && !isThumbnail;
  const actions = useMemo(
    () =>
      buildFileRowSwipeActions({
        name: file.name,
        onThumbnail: canSetThumbnail ? setThumbnail : undefined,
        onPlay: isVideo && onOpenFileModal ? () => onOpenFileModal(slotId, file) : undefined,
        onDelete: () => onRemoveFile(slotId, fileIndex)
      }),
    [file, slotId, fileIndex, canSetThumbnail, setThumbnail, isVideo, onOpenFileModal, onRemoveFile]
  );

  return (
    <SwipeActionRow
      data-testid='file-row'
      actions={actions}
      stripClassName='-my-2 -mr-3 ml-3'
      className='group/row flex items-center gap-2 px-3 py-2 hover:bg-accent transition-colors cursor-default select-none'
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
    >
      <span className='flex-1 min-w-0 text-xs truncate flex items-center gap-1'>
        <span className='truncate'>{file.name}</span>
        {isThumbnail && (
          <CheckCircle2
            data-testid='thumbnail-inline-icon'
            className='shrink-0 w-3 h-3 text-primary'
          />
        )}
      </span>
      <div className='shrink-0 h-6 flex items-center justify-end'>
        <span className='text-xs text-muted-foreground group-hover/row:hidden'>
          {formatSize(file.size)}
        </span>
        {!hoverNone && (
          <div className='hidden group-hover/row:flex items-center gap-0.5'>
            {canSetThumbnail && (
              <button
                type='button'
                title='サムネイルに設定'
                className='text-muted-foreground hover:text-primary transition-colors p-0.5'
                onClick={(e) => {
                  e.stopPropagation();
                  setThumbnail();
                }}
              >
                <Image className='w-3.5 h-3.5' />
              </button>
            )}
            {isVideo && onOpenFileModal && (
              <button
                type='button'
                title='プレビュー'
                className='text-muted-foreground hover:text-primary transition-colors p-0.5'
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFileModal(slotId, file);
                }}
              >
                <Play className='w-3.5 h-3.5' />
              </button>
            )}
            <button
              type='button'
              title='削除'
              className='text-muted-foreground hover:text-destructive transition-colors p-0.5'
              onClick={(e) => {
                e.stopPropagation();
                onRemoveFile(slotId, fileIndex);
              }}
            >
              <X className='w-3.5 h-3.5' />
            </button>
          </div>
        )}
      </div>
    </SwipeActionRow>
  );
}
