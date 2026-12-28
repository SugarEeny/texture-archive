import { useCallback, useMemo } from 'react';
import { fileDisplayName } from '../../utils/fileDisplayName';
import { FileText, Music, Video, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buildTaImageMarkdown, pickerRef } from '../../utils/markdown/taRef';
import { formatMs } from '../../utils/progressLabel';
import type { ContentDetail, ContentDetailFile } from '../../types/ui';

/** 再生時間（length = ミリ秒）を持つ作品形式。これ以外の length はページ数等の別物なので出さない */
const TIMED_CONTENT_TYPES = new Set(['video', 'voice', 'audio']);

function iconFor(contentTypeId: string): LucideIcon {
  if (contentTypeId === 'video') return Video;
  if (contentTypeId === 'voice' || contentTypeId === 'audio') return Music;
  return FileText;
}

interface ArticleMediaPickerFilesProps {
  /** ファイルを選ぶ作品 */
  content: ContentDetail;
  /** 同じ家族の別の作品（差分）のファイルを挿すときだけ、その作品の id。自作品では渡さない（`ta:file/N`） */
  refContentId?: number;
  onPick: (snippet: string) => void;
}

interface FileRowProps {
  file: ContentDetailFile;
  Icon: LucideIcon;
  /** 再生時間の表示（M:SS）。length が無い作品では undefined */
  duration: string | undefined;
  onPick: (file: ContentDetailFile) => void;
}

function FileRow({ file, Icon, duration, onPick }: FileRowProps) {
  const handleClick = () => onPick(file);

  return (
    <button
      type='button'
      onClick={handleClick}
      className='flex w-full items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:bg-accent'
    >
      <Badge variant='secondary'>{file.fileIndex}</Badge>
      <Icon className='size-4 shrink-0 text-muted-foreground' aria-hidden='true' />
      <span className='min-w-0 flex-1 truncate text-sm'>
        {fileDisplayName(file) ?? `ファイル${file.fileIndex}`}
      </span>
      {duration !== undefined && (
        <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>{duration}</span>
      )}
    </button>
  );
}

/**
 * 記事へ挿入するファイルを選ぶ一覧。`ta:file/N` は 0 始まりの fileIndex で、
 * ページ参照（1 始まり）とは番号系が違う。ここで両者を混ぜないよう、
 * ページ側とはコンポーネントごと分けている。
 */
export function ArticleMediaPickerFiles({
  content,
  refContentId,
  onPick
}: ArticleMediaPickerFilesProps) {
  // 表示順は fileIndex 昇順に固定する。API の返却順に依存すると巻の並びが崩れて見える
  const files = useMemo(
    () => [...content.files].sort((a, b) => a.fileIndex - b.fileIndex),
    [content.files]
  );

  const Icon = iconFor(content.contentTypeId);
  const isTimed = TIMED_CONTENT_TYPES.has(content.contentTypeId);

  const handlePick = useCallback(
    (file: ContentDetailFile) => {
      const alt = fileDisplayName(file) ?? `ファイル${file.fileIndex}`;
      onPick(
        buildTaImageMarkdown(
          pickerRef({ kind: 'file', fileIndex: file.fileIndex }, refContentId),
          alt
        )
      );
    },
    [onPick, refContentId]
  );

  if (files.length === 0) {
    return <p className='py-8 text-center text-sm text-muted-foreground'>ファイルがありません</p>;
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto'>
      {files.map((file) => (
        <FileRow
          key={file.fileIndex}
          file={file}
          Icon={Icon}
          duration={isTimed && file.length !== null ? formatMs(file.length) : undefined}
          onPick={handlePick}
        />
      ))}
    </div>
  );
}
